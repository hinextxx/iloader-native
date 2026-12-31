use super::*;
use std::{
    fs,
    io::Cursor,
    sync::{Arc, Mutex},
};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

fn archive(content: &str) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file(
        "Payload/Test.app/Info.plist",
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored),
    )
    .unwrap();
    zip.write_all(content.as_bytes()).unwrap();
    zip.finish().unwrap().into_inner()
}

fn reply(status: &str, headers: &str, body: &[u8]) -> Vec<u8> {
    let mut data = format!("HTTP/1.1 {status}\r\nConnection: close\r\n{headers}\r\n").into_bytes();
    data.extend_from_slice(body);
    data
}

fn ok(body: &[u8]) -> Vec<u8> {
    reply(
        "200 OK",
        &format!("Content-Length: {}\r\nETag: \"abc\"\r\n", body.len()),
        body,
    )
}

fn metadata(id: u64, body: &[u8]) -> Vec<u8> {
    ok(json!({"tag_name":"nightly","assets":[
        {"id":99,"name":"unrelated.ipa","updated_at":"yesterday","size":1},
        {"id":id,"name":"SideStore.ipa","updated_at":"today","size":body.len(),
        "digest":format!("sha256:{}",hex::encode(Sha256::digest(body)))}
    ]})
    .to_string()
    .as_bytes())
}

fn limited() -> Vec<u8> {
    reply("403 Forbidden", "", &[])
}

struct Server {
    _dir: TempDir,
    cache: Cache,
    client: Client,
    op: Operation,
    source: Source,
    requests: Arc<Mutex<Vec<String>>>,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl Server {
    async fn new(replies: Vec<Vec<u8>>) -> Self {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let source = Source {
            metadata: format!("{base}/meta"),
            url: format!("{base}/file"),
            ..Source::new(true, false)
        };
        let requests = Arc::new(Mutex::new(Vec::new()));
        let output = requests.clone();
        let task = tokio::spawn(async move {
            for response in replies {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut data = vec![0; 4096];
                let read = socket.read(&mut data).await.unwrap();
                output
                    .lock()
                    .unwrap()
                    .push(String::from_utf8_lossy(&data[..read]).to_lowercase());
                socket.write_all(&response).await.unwrap();
                if response.ends_with(b"stall") {
                    tokio::spawn(async move {
                        sleep(Duration::from_secs(5)).await;
                        drop(socket);
                    });
                }
            }
        });
        let dir = tempfile::tempdir().unwrap();
        let cache = Cache::new(dir.path().to_owned(), &source.slot);
        let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
        let client = Client::builder()
            .no_proxy()
            .read_timeout(Duration::from_millis(200))
            .build()
            .unwrap();
        let op = Operation::new(&uuid::Uuid::new_v4().to_string());
        Self {
            _dir: dir,
            source,
            client,
            cache,
            op,
            task,
            requests,
        }
    }

    async fn fetch(&self) -> Result<Vec<u8>, AppError> {
        let path = download(
            &self.op,
            &self.client,
            &self.source,
            &self.cache,
            Duration::from_millis(1),
        )
        .await?;
        Ok(fs::read(path.path()).unwrap())
    }

    fn count(&self, path: &str) -> usize {
        self.requests
            .lock()
            .unwrap()
            .iter()
            .filter(|r| r.starts_with(&format!("get /{path} ")))
            .count()
    }

    fn files(&self) -> usize {
        fs::read_dir(self._dir.path()).unwrap().count()
    }
}

#[test]
fn independent_slots_for_both_apps_and_channels() {
    let mut slots = std::collections::HashSet::new();
    for live in [false, true] {
        for nightly in [false, true] {
            let source = Source::new(nightly, live);
            assert!(source.url.ends_with(source.name));
            assert_eq!(source.url.contains("nightly"), nightly);
            assert_eq!(source.metadata.contains("tags/nightly"), nightly);
            assert_eq!(source.name.contains("LiveContainer"), live);
            assert!(slots.insert(source.slot));
        }
    }
}

#[tokio::test]
async fn same_asset_skips_body_and_changed_nightly_replaces_only_its_slot() {
    let a = archive("aaa");
    let b = archive("bbb");
    let server = Server::new(vec![
        metadata(1, &a),
        ok(&a),
        metadata(1, &a),
        metadata(2, &b),
        ok(&b),
    ])
    .await;
    assert_eq!(server.fetch().await.unwrap(), a);
    assert_eq!(server.fetch().await.unwrap(), a);
    assert_eq!(server.count("meta"), 2);
    assert_eq!(server.count("file"), 1);
    assert_eq!(server.fetch().await.unwrap(), b);
    assert_eq!(server.count("file"), 2);
    assert_eq!(server.files(), 2);
}

#[tokio::test]
async fn equal_length_local_corruption_forces_redownload() {
    let a = archive("aaa");
    let server = Server::new(vec![metadata(1, &a), ok(&a), metadata(1, &a), ok(&a)]).await;
    server.fetch().await.unwrap();
    fs::write(&server.cache.ipa, vec![0; a.len()]).unwrap();
    assert_eq!(server.fetch().await.unwrap(), a);
    assert_eq!(server.count("file"), 2);
}

#[tokio::test]
async fn conditional_fallback_requires_a_verified_local_file_and_strong_etag() {
    let ipa = archive("ok");
    let server = Server::new(vec![
        limited(),
        ok(&ipa),
        limited(),
        reply("304 Not Modified", "", &[]),
    ])
    .await;
    assert_eq!(server.fetch().await.unwrap(), ipa);
    assert_eq!(server.fetch().await.unwrap(), ipa);
    assert!(server.requests.lock().unwrap()[3].contains("if-none-match: \"abc\""));
    assert!(!cache::strong_etag("W/\"weak\""));
}

#[tokio::test]
async fn truncated_and_stalled_bodies_retry_without_leaking_parts() {
    let ipa = archive("ok");
    let server = Server::new(vec![
        limited(),
        reply("200 OK", "Content-Length: 500\r\n", b"partial"),
        limited(),
        reply("200 OK", "Content-Length: 500\r\n", b"stall"),
        limited(),
        reply("200 OK", "", &ipa),
    ])
    .await;
    assert_eq!(server.fetch().await.unwrap(), ipa);
    assert_eq!(server.count("file"), 3);
    assert_eq!(server.files(), 2);
}

#[tokio::test]
async fn bad_digest_bad_archive_and_http_errors_preserve_last_good_download() {
    let old = archive("old");
    let new = archive("new");
    let server = Server::new(vec![
        metadata(1, &old),
        ok(&old),
        metadata(2, &new),
        ok(&old),
        limited(),
        reply("200 OK", "", b"html"),
        limited(),
        reply("503 Unavailable", "", &[]),
        limited(),
        reply("404 Not Found", "", &[]),
    ])
    .await;
    server.fetch().await.unwrap();
    assert!(server.fetch().await.is_err());
    assert_eq!(server.count("file"), 4);
    assert!(server.fetch().await.is_err());
    assert_eq!(server.count("file"), 5);
    assert_eq!(fs::read(&server.cache.ipa).unwrap(), old);
    assert_eq!(server.files(), 2);
}

#[tokio::test]
async fn only_active_request_can_cancel_and_no_partial_file_survives() {
    let server = Server::new(vec![
        limited(),
        reply("200 OK", "Content-Length: 500\r\n", b"stall"),
    ])
    .await;
    let active = ActiveDownload::register("current".into()).unwrap();
    let trigger = async {
        while server.files() == 0 {
            sleep(Duration::from_millis(2)).await;
        }
        assert!(!cancel("stale".into()));
        assert!(cancel("current".into()));
    };
    let work = active.run(download(
        &server.op,
        &server.client,
        &server.source,
        &server.cache,
        Duration::ZERO,
    ));
    let (result, _) = tokio::time::timeout(Duration::from_secs(2), async {
        tokio::join!(work, trigger)
    })
    .await
    .unwrap();
    assert!(matches!(result, Err(AppError::Canceled(_))));
    assert!(!cancel("current".into()));
    assert_eq!(server.files(), 0);
}

#[test]
fn progress_is_throttled_and_unknown_lengths_have_no_eta() {
    let id = uuid::Uuid::new_v4().to_string();
    let op = Operation::new(&id);
    for total in [Some(1000), None] {
        let mut meter = Meter::new(total);
        meter.last -= Duration::from_secs(1);
        meter.bytes = 200;
        meter.emit(&op, false);
        meter.emit(&op, false);
    }
    let events = crate::EVENTS.lock().unwrap();
    let progress: Vec<_> = events
        .iter()
        .filter(|e| e["name"] == format!("operation_{id}"))
        .map(|e| &e["payload"])
        .collect();
    assert_eq!(progress.len(), 2);
    assert_eq!(progress[0]["bytes"], 200);
    assert!(progress[0]["speed"].as_u64().unwrap() > 0);
    assert!(progress[0]["eta"].is_number());
    assert!(progress[1]["total"].is_null() && progress[1]["eta"].is_null());
}

#[tokio::test]
async fn retry_preserves_known_digest_even_if_lookup_becomes_unavailable() {
    let current = archive("new");
    let wrong = archive("old");
    let server = Server::new(vec![
        metadata(1, &current),
        ok(&wrong),
        limited(),
        ok(&wrong),
        limited(),
        ok(&current),
    ])
    .await;
    assert_eq!(server.fetch().await.unwrap(), current);
    assert_eq!(server.count("file"), 3);
}

#[tokio::test]
async fn unusable_cache_does_not_block_install_and_fallback_is_temporary() {
    let bytes = archive("ok");
    let mut server = Server::new(vec![metadata(1, &bytes), ok(&bytes)]).await;
    let file = server._dir.path().join("not-a-directory");
    fs::write(&file, b"unchanged").unwrap();
    server.cache = Cache::new(file.clone(), &server.source.slot);
    let ipa = download(
        &server.op,
        &server.client,
        &server.source,
        &server.cache,
        Duration::ZERO,
    )
    .await
    .unwrap();
    let path = ipa.path().to_owned();
    assert_eq!(fs::read(&path).unwrap(), bytes);
    drop(ipa);
    assert!(!path.exists());
    assert_eq!(fs::read(file).unwrap(), b"unchanged");
}

/// An opt-in end-to-end check with a real release. Never invokes signing,
/// account services, pairing or the device. The ordinary suite is offline.
#[tokio::test]
#[ignore = "downloads the public LiveContainer stable release from GitHub"]
async fn live_release_cache() {
    assert_eq!(std::env::var("ILOADER_ISOLATED").as_deref(), Ok("1"));
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    for round in 1..=2 {
        let op = Operation::new(&format!("live_{round}"));
        let start = Instant::now();
        let ipa = fetch(&op, false, true, None).await.unwrap();
        let queue = crate::EVENTS.lock().unwrap();
        let phases: Vec<_> = queue
            .iter()
            .filter(|e| e["name"] == format!("operation_live_{round}"))
            .filter_map(|e| e["payload"]["phase"].as_str())
            .collect();
        let hit = phases.contains(&"cached");
        let received = phases.iter().filter(|p| **p == "downloading").count();
        println!(
            "Round {round}: {} bytes, {received} download updates, cache hit {hit}, {:.2}s",
            fs::metadata(ipa.path()).unwrap().len(),
            start.elapsed().as_secs_f32()
        );
        assert!(matches!(ipa, Ipa::Cached(_)));
        if round == 2 {
            assert!(hit);
            assert_eq!(received, 0);
        }
    }
}

#[tokio::test]
async fn cache_controls_only_manage_known_entries_and_preserve_other_files() {
    let bytes = archive("ipa");
    let server = Server::new(vec![metadata(1, &bytes), ok(&bytes)]).await;
    server.fetch().await.unwrap();
    let root = server._dir.path();
    let unrelated = root.join("my-own.ipa");
    fs::write(&unrelated, b"keep").unwrap();
    let rows = cache::inventory(root, false).unwrap();
    assert_eq!(
        rows,
        json!([{"liveContainer":false,"nightly":true,"version":"today","bytes":bytes.len()}])
    );
    let _guard = reserve_cache().unwrap();
    assert!(reserve_cache().is_err());
    drop(_guard);
    assert_eq!(cache::inventory(root, true).unwrap(), json!([]));
    assert_eq!(server.files(), 1);
    assert_eq!(fs::read(unrelated).unwrap(), b"keep");
}
