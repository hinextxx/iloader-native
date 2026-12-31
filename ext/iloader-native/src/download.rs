//! Download only the public, unsigned source IPA. Each install signs a fresh
//! extraction for the selected account and device, even on a cache hit.
mod cache;
#[cfg(test)]
mod tests;

use crate::{error::AppError, operation::Operation};
use cache::{Cache, Entry};
use reqwest::{Client, StatusCode, header};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tokio::time::sleep;
use tokio_util::sync::CancellationToken;

const ATTEMPTS: u8 = 3;
const READ_TIMEOUT: Duration = Duration::from_secs(30);
static ACTIVE: Mutex<Option<(String, CancellationToken)>> = Mutex::new(None);
static CACHE_USE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub fn reserve_cache() -> Result<tokio::sync::MutexGuard<'static, ()>, AppError> {
    CACHE_USE
        .try_lock()
        .map_err(|_| AppError::Download("IPA cache is in use".into()))
}

pub fn cache_info(clear: bool) -> Result<serde_json::Value, AppError> {
    let _guard = if clear { Some(reserve_cache()?) } else { None };
    cache::inventory(&cache::root(), clear)
        .map_err(|e| AppError::Filesystem("Cannot access the download cache".into(), e.to_string()))
}

pub fn cancel(request_id: String) -> bool {
    let active = ACTIVE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((id, token)) = &*active
        && *id == request_id
    {
        token.cancel();
        return true;
    }
    false
}

pub enum Ipa {
    Cached(PathBuf),
    Temporary(tempfile::TempPath),
}

impl Ipa {
    pub fn path(&self) -> &Path {
        match self {
            Self::Cached(path) => path,
            Self::Temporary(path) => path,
        }
    }
}

struct ActiveDownload(CancellationToken);

impl ActiveDownload {
    fn register(id: String) -> Result<Self, AppError> {
        let mut active = ACTIVE.lock().unwrap_or_else(|e| e.into_inner());
        if active.is_some() {
            return Err(AppError::Download("Another download is active".into()));
        }
        let token = CancellationToken::new();
        *active = Some((id, token.clone()));
        Ok(Self(token))
    }

    async fn run(self, work: impl Future<Output = Result<Ipa, AppError>>) -> Result<Ipa, AppError> {
        let token = self.0.clone();
        let result = tokio::select! {
            biased;
            _ = token.cancelled() => Err(canceled()),
            result = work => result,
        };
        // Close the cancellation window before returning to the signing step.
        // A cancellation acknowledged during the last disk write still wins.
        drop(self);
        if token.is_cancelled() {
            Err(canceled())
        } else {
            result
        }
    }
}

fn canceled() -> AppError {
    AppError::Canceled("Download".into())
}

impl Drop for ActiveDownload {
    fn drop(&mut self) {
        ACTIVE.lock().unwrap_or_else(|e| e.into_inner()).take();
    }
}

struct Source {
    slot: String,
    name: &'static str,
    metadata: String,
    url: String,
}

impl Source {
    fn new(nightly: bool, live: bool) -> Self {
        let (repo, name, app) = if live {
            (
                "LiveContainer/LiveContainer",
                "LiveContainer+SideStore.ipa",
                "livecontainer",
            )
        } else {
            ("SideStore/SideStore", "SideStore.ipa", "sidestore")
        };
        let (channel, api, release) = if nightly {
            ("nightly", "tags/nightly", "download/nightly")
        } else {
            ("stable", "latest", "latest/download")
        };
        Self {
            slot: format!("{app}-{channel}"),
            name,
            metadata: format!("https://api.github.com/repos/{repo}/releases/{api}"),
            url: format!("https://github.com/{repo}/releases/{release}/{name}"),
        }
    }

    async fn lookup(&self, client: &Client) -> Option<Asset> {
        #[derive(Deserialize)]
        struct Release {
            tag_name: String,
            assets: Vec<Asset>,
        }
        let response = client
            .get(&self.metadata)
            .header(header::CACHE_CONTROL, "no-cache")
            .timeout(Duration::from_secs(8))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?;
        let release: Release = serde_json::from_slice(&response.bytes().await.ok()?).ok()?;
        let mut asset = release
            .assets
            .into_iter()
            .find(|a| a.name == self.name && a.size > 0)?;
        asset.tag = release.tag_name;
        Some(asset)
    }
}

#[derive(Deserialize)]
struct Asset {
    #[serde(skip)]
    tag: String,
    id: u64,
    name: String,
    size: u64,
    updated_at: String,
    digest: Option<String>,
}

impl Asset {
    fn sha256(&self) -> Option<&str> {
        self.digest.as_deref()?.strip_prefix("sha256:")
    }
}

pub async fn fetch(
    op: &Operation,
    nightly: bool,
    live: bool,
    id: Option<String>,
) -> Result<Ipa, AppError> {
    let active = ActiveDownload::register(id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()))?;
    op.step(
        "download",
        active.run(async {
            let source = Source::new(nightly, live);
            let cache = Cache::new(cache::root(), &source.slot);
            let client = Client::builder()
                .user_agent(concat!("iloader-native/", env!("CARGO_PKG_VERSION")))
                .https_only(true)
                .connect_timeout(Duration::from_secs(12))
                .read_timeout(READ_TIMEOUT)
                .build()
                .map_err(|e| AppError::Download(e.without_url().to_string()))?;
            download(op, &client, &source, &cache, Duration::from_secs(1)).await
        }),
    )
    .await
}

fn disk(error: std::io::Error) -> AppError {
    AppError::Filesystem("Cannot write IPA cache".into(), error.to_string())
}

struct Failure {
    error: AppError,
    retry: bool,
}

impl Failure {
    fn invalid(message: &str) -> Self {
        Self {
            error: AppError::Download(message.into()),
            retry: true,
        }
    }
}

impl From<reqwest::Error> for Failure {
    fn from(error: reqwest::Error) -> Self {
        let retry = error.status().map_or_else(
            || {
                error.is_timeout()
                    || error.is_connect()
                    || error.is_body()
                    || error.is_decode()
                    || error.is_request()
            },
            |code| code.is_server_error() || matches!(code.as_u16(), 408 | 429),
        );
        let message = if error.is_timeout() {
            "Download timed out while waiting for the server".into()
        } else {
            error.without_url().to_string()
        };
        Self {
            error: AppError::Download(message),
            retry,
        }
    }
}

impl From<std::io::Error> for Failure {
    fn from(error: std::io::Error) -> Self {
        Self {
            error: disk(error),
            retry: false,
        }
    }
}

async fn download(
    op: &Operation,
    client: &Client,
    source: &Source,
    cache: &Cache,
    backoff: Duration,
) -> Result<Ipa, AppError> {
    let mut latest = None;
    for attempt in 1..=ATTEMPTS {
        if attempt > 1 {
            op.progress("download", json!({"phase":"retrying","attempt":attempt}));
            sleep(backoff * u32::from(attempt - 1)).await;
        }
        op.progress("download", json!({"phase":"checking","attempt":attempt}));
        // A metadata timeout during a retry must never drop a previously
        // learned digest or make an outdated cached asset eligible.
        latest = source.lookup(client).await.or(latest);
        match try_download(op, client, source, cache, latest.as_ref()).await {
            Ok(ipa) => return Ok(ipa),
            Err(f) if !f.retry || attempt == ATTEMPTS => return Err(f.error),
            Err(f) => tracing::warn!("IPA download attempt {attempt} failed: {}", f.error),
        }
    }
    unreachable!()
}

fn hit(op: &Operation, entry: &Entry) {
    tracing::info!("Using verified cached IPA ({} bytes)", entry.size);
    op.progress(
        "download",
        json!({"phase":"cached","version":entry.tag,"bytes":entry.size,"total":entry.size}),
    );
}

async fn try_download(
    op: &Operation,
    client: &Client,
    source: &Source,
    cache: &Cache,
    asset: Option<&Asset>,
) -> Result<Ipa, Failure> {
    let version = asset.map(|a| &a.tag);
    let mut request = client
        .get(&source.url)
        .header(header::CACHE_CONTROL, "no-cache");
    // GitHub may rate limit release metadata. Keep the upstream URL working
    // and ask its final asset server to validate a strong ETag in that case.
    let candidate = cache.validated(asset, op).await;
    if let Some(entry) = &candidate {
        if asset.is_some() {
            hit(op, entry);
            return Ok(Ipa::Cached(cache.ipa.clone()));
        }
        if let Some(tag) = &entry.etag {
            request = request.header(header::IF_NONE_MATCH, tag);
        }
    }

    op.progress("download", json!({"phase":"connecting","version":version}));
    let mut response = request.send().await?.error_for_status()?;
    let etag = response
        .headers()
        .get(header::ETAG)
        .and_then(|h| h.to_str().ok())
        .filter(|s| cache::strong_etag(s))
        .map(str::to_owned);
    if let Some(entry) = &candidate
        && entry.etag.is_some()
        && (response.status() == StatusCode::NOT_MODIFIED || entry.etag == etag)
    {
        hit(op, entry);
        return Ok(Ipa::Cached(cache.ipa.clone()));
    }
    if response.status() != StatusCode::OK {
        return Err(Failure::invalid(
            "Unexpected response while downloading IPA",
        ));
    }
    if let (Some(remote), Some(size)) = (&asset, response.content_length())
        && remote.size != size
    {
        return Err(Failure::invalid("The release size changed during download"));
    }
    let total = response
        .content_length()
        .or_else(|| asset.as_ref().map(|a| a.size));
    let mut output = cache.temp().or_else(|error| {
        tracing::warn!("IPA cache unavailable, using a temporary download: {error}");
        tempfile::Builder::new().suffix(".ipa").tempfile()
    })?;
    let mut writer = std::io::BufWriter::with_capacity(256 * 1024, output.as_file_mut());
    let mut hash = Sha256::new();
    let mut meter = Meter::new(total);
    meter.emit(op, true);
    let mut pulse = tokio::time::interval(Duration::from_secs(1));
    pulse.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    pulse.tick().await;
    loop {
        // Don't restart a pending read (or its idle timeout) for a UI tick.
        let chunk = response.chunk();
        tokio::pin!(chunk);
        let next = loop {
            tokio::select! {
                result = &mut chunk => break result?,
                _ = pulse.tick() => meter.emit(op, false),
            }
        };
        let Some(data) = next else { break };
        writer.write_all(&data)?;
        hash.update(&data);
        meter.bytes += data.len() as u64;
        meter.emit(op, false);
    }
    writer.flush()?;
    drop(writer);
    if meter.bytes == 0 || total.is_some_and(|n| n != meter.bytes) {
        return Err(Failure::invalid("Incomplete IPA download"));
    }
    meter.emit(op, true);
    op.progress("download", json!({"phase":"verifying","version":version}));
    let sha256 = hex::encode(hash.finalize());
    if asset.and_then(Asset::sha256).is_some_and(|s| s != sha256) {
        return Err(Failure::invalid("IPA SHA-256 did not match the release"));
    }
    if !cache::is_ipa(output.path()) {
        return Err(Failure::invalid("The downloaded file is not an IPA"));
    }
    let ipa = cache.commit(output, Entry::new(asset, etag, meter.bytes, sha256));
    tracing::info!(
        "Downloaded and verified {} ({} bytes)",
        source.name,
        meter.bytes
    );
    Ok(ipa)
}

struct Meter {
    total: Option<u64>,
    bytes: u64,
    last: Instant,
    base: u64,
    speed: f64,
}

impl Meter {
    fn new(total: Option<u64>) -> Self {
        Self {
            total: total.filter(|n| *n > 0),
            bytes: 0,
            last: Instant::now(),
            base: 0,
            speed: 0.0,
        }
    }

    fn emit(&mut self, op: &Operation, force: bool) {
        let elapsed = self.last.elapsed();
        if !force && elapsed < Duration::from_millis(250) {
            return;
        }
        if elapsed.as_millis() > 0 {
            let sample = (self.bytes - self.base) as f64 / elapsed.as_secs_f64();
            self.speed = if self.speed == 0.0 || sample == 0.0 {
                sample
            } else {
                0.7 * self.speed + 0.3 * sample
            };
            self.base = self.bytes;
            self.last = Instant::now();
        }
        let eta = self
            .total
            .filter(|_| self.speed > 0.0)
            .map(|n| (n.saturating_sub(self.bytes) as f64 / self.speed).ceil() as u64);
        op.progress(
            "download",
            json!({"phase":"downloading", "bytes":self.bytes, "total":self.total,
            "speed":self.speed.round() as u64, "eta":eta}),
        );
    }
}
