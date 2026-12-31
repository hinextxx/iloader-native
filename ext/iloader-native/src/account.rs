use isideload::{
    anisette::{
        AnisetteClientInfo,
        remote_v3::{ANISETTE_STATE_KEY, RemoteV3AnisetteProvider},
    },
    auth::apple_account::{AppleAccount, TwoFactorCallbackParams, TwoFactorCallbackResponse},
    dev::{
        app_ids::{AppIdsApi, ListAppIdsResponse},
        certificates::{CertificatesApi, DevelopmentCertificate},
        developer_session::DeveloperSession,
    },
    sideload::{
        SideloaderBuilder,
        builder::{ExtensionsBehavior, ExtensionsBehaviorSelection, MaxCertsBehavior},
        sideloader::Sideloader,
    },
    util::callbacks::{ExtensionsBehaviorCallbackBox, MaxCertsCallbackBox},
};
use keyring::Entry;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::{MappedMutexGuard, Mutex as AsyncMutex, MutexGuard, oneshot};
use tracing::debug;

use crate::{error::AppError, secure_storage::create_sideloading_storage};

pub type Session = Sideloader<MaxCertsCallbackBox, ExtensionsBehaviorCallbackBox>;

// A single session owns all account operations. Responses to prompts bypass this
// lock so the UI can answer while login or installation holds the session.
static SESSION: AsyncMutex<Option<Session>> = AsyncMutex::const_new(None);

fn session() -> Result<MutexGuard<'static, Option<Session>>, AppError> {
    SESSION
        .try_lock()
        .map_err(|_| AppError::Misc("An account operation is already in progress".into()))
}

pub fn active_session() -> Result<MappedMutexGuard<'static, Session>, AppError> {
    MutexGuard::try_map(session()?, Option::as_mut).map_err(|_| AppError::NotLoggedIn)
}

struct Prompt<T> {
    name: &'static str,
    closed_event: &'static str,
    pending: Mutex<Option<Pending<T>>>,
}

// The slot stays occupied after a response until its consumer has finished.
// That prevents an older dialog's close event dismissing a newer one.
struct Pending<T> {
    reply: Option<oneshot::Sender<Option<T>>>,
}

struct OpenPrompt<'a, T>(&'a Prompt<T>);

impl<T> Drop for OpenPrompt<'_, T> {
    fn drop(&mut self) {
        if let Ok(mut pending) = self.0.pending.lock() {
            crate::emit(self.0.closed_event, Value::Null);
            *pending = None;
        }
    }
}

impl<T> Prompt<T> {
    const fn new(name: &'static str, closed_event: &'static str) -> Self {
        Self {
            name,
            closed_event,
            pending: Mutex::new(None),
        }
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Option<Pending<T>>>, AppError> {
        self.pending
            .lock()
            .map_err(|_| AppError::Misc("Failed to access pending response".into()))
    }

    async fn ask(&self, event: &str, payload: Value, timeout: Duration) -> Result<T, AppError> {
        let (tx, rx) = oneshot::channel();
        // Register before emitting so an immediate response cannot be lost.
        {
            let mut pending = self.lock()?;
            if pending.is_some() {
                return Err(AppError::Misc(format!("{} is already pending", self.name)));
            }
            *pending = Some(Pending { reply: Some(tx) });
        }
        let _open = OpenPrompt(self);
        crate::emit(event, payload);
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(Some(value))) => Ok(value),
            Ok(_) => Err(AppError::Canceled(self.name.into())),
            Err(_) => Err(AppError::Misc(format!("{} timed out", self.name))),
        }
    }

    fn respond(&self, value: Option<T>) -> Result<(), AppError> {
        let expired = || AppError::Misc(format!("No pending {} request", self.name));
        let reply = self
            .lock()?
            .as_mut()
            .and_then(|p| p.reply.take())
            .ok_or_else(expired)?;
        reply.send(value).map_err(|_| expired())
    }
}

static TWO_FACTOR: Prompt<String> = Prompt::new("Two-factor authentication", "2fa-closed");
static MAX_CERTS: Prompt<Vec<String>> = Prompt::new("Certificate selection", "max-certs-closed");

pub fn two_factor_response(code: Option<String>) -> Result<(), AppError> {
    TWO_FACTOR.respond(code)
}

pub fn max_certs_response(certs: Option<Vec<String>>) -> Result<(), AppError> {
    MAX_CERTS.respond(certs.filter(|items| !items.is_empty()))
}

fn password_entry(email: &str) -> Result<Entry, AppError> {
    Entry::new(crate::keyring_service(), email).map_err(|e| {
        AppError::KeyringWithMessage(
            "Failed to create entry for credentials".into(),
            e.to_string(),
        )
    })
}

// The existing client indexes credentials by the exact text the user entered.
// Keep alias casing and ordering, and never overwrite an unreadable account list.
static SAVED_LOGINS: Mutex<()> = Mutex::new(());

fn login_list_lock() -> Result<std::sync::MutexGuard<'static, ()>, AppError> {
    SAVED_LOGINS
        .lock()
        .map_err(|_| AppError::Misc("Unable to access saved logins".into()))
}

fn parse_ids(ids: Option<Value>) -> Result<Vec<String>, AppError> {
    match ids {
        None => Ok(Vec::new()),
        Some(value) => serde_json::from_value(value)
            .map_err(|_| AppError::Misc("Invalid saved account list in data.json".into())),
    }
}

pub fn stored_ids() -> Result<Vec<String>, AppError> {
    let _guard = login_list_lock()?;
    parse_ids(crate::store_get("ids")?)
}

enum LoginChange {
    Remember,
    Forget,
}

fn change_login(
    email: &str,
    change: LoginChange,
    update_keyring: impl FnOnce() -> Result<(), AppError>,
) -> Result<(), AppError> {
    // Readers must not observe a temporary change while the OS is asking for
    // permission to update the keychain. Never hold this lock across an await.
    let _guard = login_list_lock()?;
    let ids = parse_ids(crate::store_get("ids")?)?;
    update_login(
        ids,
        email,
        change,
        |list| crate::store_set("ids", serde_json::json!(list)),
        update_keyring,
    )
}

fn update_login(
    original: Vec<String>,
    email: &str,
    change: LoginChange,
    write: impl Fn(&[String]) -> Result<(), AppError>,
    update_keyring: impl FnOnce() -> Result<(), AppError>,
) -> Result<(), AppError> {
    let mut updated = original.clone();
    match change {
        LoginChange::Remember => {
            if !original.iter().any(|id| id == email) {
                updated.push(email.to_owned());
            }
        }
        LoginChange::Forget => {
            updated.retain(|id| id != email);
            // Other service entries store pairing data and the signing identity.
            // Never delete a key that is not in the account list.
            if original == updated {
                return Ok(());
            }
        }
    }
    if original == updated {
        return update_keyring();
    }
    // Avoid deleting a password when data.json is read-only. If the keychain
    // rejects the change, restore the list in its original order.
    write(&updated)?;
    if let Err(error) = update_keyring() {
        write(&original).map_err(|rollback| {
            AppError::Storage(
                "Failed to restore saved logins after a keyring error".into(),
                rollback.to_string(),
            )
        })?;
        return Err(error);
    }
    Ok(())
}

pub async fn login_new(
    email: String,
    password: String,
    anisette_server: String,
    save_credentials: bool,
) -> Result<(), AppError> {
    let mut state = session()?;
    // An error saving credentials must not discard a completed sign-in.
    *state = Some(login(&email, &password, anisette_server).await?);
    if !save_credentials {
        return Ok(());
    }
    remember_login(&email, &password)
}

fn remember_login(email: &str, password: &str) -> Result<(), AppError> {
    if !crate::secure_storage::keyring_available() {
        return Err(AppError::CredentialsNotSaved(
            "Unable to save credentials because the keyring is unavailable".into(),
        ));
    }
    change_login(email, LoginChange::Remember, || {
        let entry = password_entry(email)?;
        match entry.get_password() {
            Ok(previous) if previous == password => return Ok(()),
            Ok(_) | Err(keyring::Error::NoEntry) => {}
            Err(e) => {
                return Err(AppError::KeyringWithMessage(
                    "Failed to access saved credentials".into(),
                    e.to_string(),
                ));
            }
        }
        entry.set_password(password).map_err(|e| {
            AppError::KeyringWithMessage("Failed to save credentials".into(), e.to_string())
        })
    })
    .map_err(|e| AppError::CredentialsNotSaved(e.to_string()))
}

pub async fn login_stored(email: String, anisette_server: String) -> Result<(), AppError> {
    let mut state = session()?;
    let password = password_entry(&email)?.get_password().map_err(|e| {
        AppError::KeyringWithMessage("Failed to get credentials".into(), e.to_string())
    })?;
    *state = Some(login(&email, &password, anisette_server).await?);
    Ok(())
}

pub fn delete_account(email: String) -> Result<(), AppError> {
    let _guard = session()?;
    change_login(&email, LoginChange::Forget, || {
        match password_entry(&email)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::KeyringWithMessage(
                "Failed to delete credentials".into(),
                e.to_string(),
            )),
        }
    })
}

pub fn logged_in_as() -> Result<Option<String>, AppError> {
    Ok(session()?
        .as_ref()
        .map(|account| account.get_email().to_string()))
}

pub fn invalidate_account() -> Result<(), AppError> {
    *session()? = None;
    Ok(())
}

pub fn reset_anisette_state() -> Result<bool, AppError> {
    let _guard = session()?;
    let storage = create_sideloading_storage()?;
    Ok(storage.delete(ANISETTE_STATE_KEY)?)
}

async fn ask_two_factor(
    params: TwoFactorCallbackParams,
) -> Result<TwoFactorCallbackResponse, rootcause::Report> {
    let code = TWO_FACTOR
        .ask(
            "2fa-required",
            serde_json::json!(params),
            Duration::from_secs(120),
        )
        .await?;
    Ok(TwoFactorCallbackResponse::SubmitCode(code))
}

async fn ask_certificates(
    certs: Vec<CertificateInfo>,
) -> Result<Option<Vec<String>>, rootcause::Report> {
    let serials = MAX_CERTS
        .ask(
            "max-certs-reached",
            serde_json::json!(certs),
            Duration::from_secs(300),
        )
        .await?;
    let mut offered: std::collections::HashSet<_> = certs
        .into_iter()
        .filter_map(|cert| cert.serial_number)
        .collect();
    if !serials.iter().all(|serial| offered.remove(serial)) {
        return Err(AppError::Misc("Invalid certificate selection".into()).into());
    }
    Ok(Some(serials))
}

async fn login(email: &str, password: &str, anisette_server: String) -> Result<Session, AppError> {
    let anisette_url = if !anisette_server.starts_with("http") {
        format!("https://{}", anisette_server)
    } else {
        anisette_server
    };

    let mut account = AppleAccount::builder(&email.to_lowercase())
        .anisette_provider(
            RemoteV3AnisetteProvider::default_provider()?
                .set_serial_number("0".to_string())
                .set_storage(create_sideloading_storage()?)
                // just temporary while waiting for the anisette servers to start reporting this
                .set_client_info_override(Some(AnisetteClientInfo {
                    client_info:
                        "<MacBookPro17,1> <Mac OS X;27.2.1;26B131> <com.apple.AuthKit/1 (com.apple.akd/1.0)>"
                            .to_string(),
                    user_agent: "akd/1.0 CFNetwork/3896.200.61 Darwin/27.2.0".to_string(),
                }))
                .set_url(&anisette_url),
        )
        .login(password, ask_two_factor)
        .await?;

    debug!("Logged in");

    let dev_session = DeveloperSession::from_account(&mut account).await?;

    debug!("Created developer session");

    let max_certs_callback: MaxCertsCallbackBox = Box::new(|certs| {
        let infos = certs.into_iter().map(CertificateInfo::from).collect();
        Box::pin(ask_certificates(infos))
    });

    let sideloader = SideloaderBuilder::new(dev_session, email.to_lowercase())
        .machine_name("iloader".into())
        .storage(create_sideloading_storage()?)
        .extensions_behavior(ExtensionsBehaviorSelection::Fixed(
            ExtensionsBehavior::ReuseMain,
        ))
        .max_certs_behavior(MaxCertsBehavior::Prompt(max_certs_callback))
        .build();

    debug!("Built sideloader");

    Ok(sideloader)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CertificateInfo {
    pub name: Option<String>,
    pub certificate_id: Option<String>,
    pub serial_number: Option<String>,
    pub machine_name: Option<String>,
    pub machine_id: Option<String>,
}

impl From<DevelopmentCertificate> for CertificateInfo {
    fn from(cert: DevelopmentCertificate) -> Self {
        Self {
            name: cert.name,
            certificate_id: cert.certificate_id,
            serial_number: cert.serial_number,
            machine_name: cert.machine_name,
            machine_id: cert.machine_id,
        }
    }
}

pub async fn get_certificates() -> Result<Vec<CertificateInfo>, AppError> {
    let mut sideloader = active_session()?;
    let team = sideloader.get_team().await?;
    let dev_session = sideloader.get_dev_session();
    let certificates = dev_session.list_all_development_certs(&team, None).await?;
    Ok(certificates
        .into_iter()
        .map(CertificateInfo::from)
        .collect())
}

pub async fn revoke_certificate(serial_number: String) -> Result<(), AppError> {
    let mut sideloader = active_session()?;

    let team = sideloader.get_team().await?;
    let dev_session = sideloader.get_dev_session();

    dev_session
        .revoke_development_cert(&team, &serial_number, None)
        .await?;

    Ok(())
}

pub async fn list_app_ids() -> Result<ListAppIdsResponse, AppError> {
    let mut sideloader = active_session()?;

    let team = sideloader.get_team().await?;
    let dev_session = sideloader.get_dev_session();

    let response = dev_session.list_app_ids(&team, None).await?;

    Ok(response)
}

pub async fn delete_app_id(app_id_id: String) -> Result<(), AppError> {
    let mut sideloader = active_session()?;

    let team = sideloader.get_team().await?;
    let dev_session = sideloader.get_dev_session();

    dev_session.delete_app_id(&team, &app_id_id, None).await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn prompt_accepts_one_answer_and_rejects_overlapping_requests() {
        let prompt = Prompt::new("Verification", "test-closed");
        let ask = || prompt.ask("test-required", Value::Null, Duration::from_secs(1));
        let (result, ()) = tokio::join!(biased;
            ask(),
            async {
                assert!(ask().await.is_err());
                prompt.respond(Some("001234")).unwrap();
                assert!(prompt.respond(Some("009999")).is_err());
                assert!(ask().await.is_err());
            },
        );
        assert_eq!(result.unwrap(), "001234");
        assert!(prompt.respond(None).is_err());
    }

    #[tokio::test]
    async fn canceled_and_expired_prompts_reject_late_answers() {
        let prompt = Prompt::<Vec<String>>::new("Selection", "test-closed");
        let (result, sent) = tokio::join!(biased;
            prompt.ask("test-required", Value::Null, Duration::from_secs(1)),
            async { prompt.respond(None) },
        );
        sent.unwrap();
        assert!(matches!(result, Err(AppError::Canceled(_))));
        let error = prompt
            .ask("test-required", Value::Null, Duration::ZERO)
            .await
            .unwrap_err();
        assert!(error.to_string().contains("timed out"));
        assert!(prompt.respond(Some(vec!["expired".into()])).is_err());
        assert!(prompt.lock().unwrap().is_none());
    }

    #[tokio::test]
    async fn dropping_a_waiting_task_releases_its_prompt() {
        let prompt = Prompt::<String>::new("Verification", "test-closed");
        {
            let ask = prompt.ask("test-required", Value::Null, Duration::from_secs(60));
            tokio::pin!(ask);
            assert!(futures::poll!(&mut ask).is_pending());
            assert!(prompt.lock().unwrap().is_some());
        }
        assert!(prompt.lock().unwrap().is_none());
    }

    #[tokio::test]
    async fn callback_dispatch_works_while_the_session_is_busy() {
        use crate::core::dispatch;
        use serde_json::json;
        let _test = crate::tests::ACCOUNT_TEST.lock().await;
        let _session = session().unwrap();
        let params = TwoFactorCallbackParams {
            last_error: None,
            unknown: false,
            sms: false,
            numbers: Vec::new(),
            selected_number_id: None,
        };
        let (reply, sent) = tokio::join!(biased;
            ask_two_factor(params.clone()),
            dispatch("2fa_response", json!({"code": "001234"})),
        );
        sent.unwrap();
        assert!(
            matches!(reply, Ok(TwoFactorCallbackResponse::SubmitCode(code)) if code == "001234")
        );
        let (reply, sent) = tokio::join!(biased;
            ask_two_factor(params),
            dispatch("2fa_response", json!({"code": null})),
        );
        sent.unwrap();
        assert!(matches!(
            reply.map_err(AppError::from),
            Err(AppError::Canceled(_))
        ));
        let cert = CertificateInfo {
            name: None,
            certificate_id: None,
            machine_id: None,
            machine_name: None,
            serial_number: Some("issued".into()),
        };
        for serials in [
            json!(null),
            json!([]),
            json!(["missing"]),
            json!(["issued", "issued"]),
            json!(["issued"]),
        ] {
            let (reply, sent) = tokio::join!(biased;
                ask_certificates(vec![cert.clone()]),
                dispatch("max_certs_response", json!({"certs": serials})),
            );
            sent.unwrap();
            let reply = reply.map_err(AppError::from);
            match serials {
                Value::Null => assert!(matches!(reply, Err(AppError::Canceled(_)))),
                Value::Array(items) if items.is_empty() => {
                    assert!(matches!(reply, Err(AppError::Canceled(_))))
                }
                ref selected if *selected == json!(["issued"]) => {
                    assert_eq!(reply.unwrap(), Some(vec!["issued".to_owned()]))
                }
                _ => assert!(reply.is_err()),
            }
        }
    }

    #[test]
    fn unavailable_keyring_reports_unsaved_credentials_without_exposing_the_password() {
        // The test service never probes the system keyring.
        let error = remember_login("user@example.test", "test-password").unwrap_err();
        let reply = serde_json::to_value(error).unwrap();
        assert_eq!(reply["type"], "credentials_not_saved");
        assert!(!reply.to_string().contains("test-password"));
    }

    #[test]
    fn invalid_index_is_not_treated_as_an_empty_account_list() {
        use serde_json::json;
        assert!(parse_ids(None).unwrap().is_empty());
        assert!(parse_ids(Some(json!({"unexpected": true}))).is_err());
        assert!(parse_ids(Some(json!(["existing", null]))).is_err());
    }

    #[test]
    fn deletion_preserves_the_original_account_when_storage_is_unavailable() {
        let ids = vec!["Original@Example.org".to_owned()];
        let error = update_login(
            ids,
            "Original@Example.org",
            LoginChange::Forget,
            |_| Err(AppError::Misc("read-only".into())),
            || panic!("A read-only account list must prevent keychain deletion"),
        );
        assert!(error.is_err());
        update_login(
            vec![],
            "ani_state_3",
            LoginChange::Forget,
            |_| panic!("No index change expected"),
            || panic!("An unlisted identifier must not touch the keychain"),
        )
        .unwrap();
    }

    #[test]
    fn keychain_denial_restores_exact_account_names_and_order() {
        use std::cell::RefCell;
        let ids = vec![
            "First@Example.org".to_owned(),
            "next@example.org".to_owned(),
        ];
        for (change, id) in [
            (LoginChange::Forget, "First@Example.org"),
            (LoginChange::Remember, "new@example.org"),
        ] {
            let written = RefCell::new(Vec::new());
            let error = update_login(
                ids.clone(),
                id,
                change,
                |list| {
                    written.borrow_mut().push(list.to_vec());
                    Ok(())
                },
                || Err(AppError::Keyring("denied".into())),
            );
            assert!(matches!(error, Err(AppError::Keyring(_))));
            let writes = written.into_inner();
            assert_eq!(writes.len(), 2);
            assert_ne!(writes[0], ids);
            assert_eq!(writes[1], ids);
        }
    }
}
