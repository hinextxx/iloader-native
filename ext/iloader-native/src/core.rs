//! Native commands shared by the desktop bridge and headless tests.
use crate::{account, device, error::AppError, pairing, secure_storage, sideload};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;

fn argument<T: DeserializeOwned>(args: &mut Value, name: &str) -> Result<T, AppError> {
    // Never propagate raw JSON deserialization errors containing account data.
    let value = args.get_mut(name).map(Value::take).unwrap_or(Value::Null);
    serde_json::from_value(value)
        .map_err(|_| AppError::Misc(format!("Missing or invalid parameter: {name}")))
}

fn encode<T: Serialize>(value: T) -> Result<Value, AppError> {
    serde_json::to_value(value).map_err(|error| AppError::Misc(error.to_string()))
}

pub async fn dispatch(command: &str, mut args: Value) -> Result<Value, AppError> {
    match command {
        "login_new" => {
            account::login_new(
                argument(&mut args, "email")?,
                argument(&mut args, "password")?,
                argument(&mut args, "anisetteServer")?,
                argument(&mut args, "saveCredentials")?,
            )
            .await?
        }
        "login_stored" => {
            account::login_stored(
                argument(&mut args, "email")?,
                argument(&mut args, "anisetteServer")?,
            )
            .await?
        }
        "logged_in_as" => return encode(account::logged_in_as()?),
        "invalidate_account" => account::invalidate_account()?,
        "delete_account" => account::delete_account(argument(&mut args, "email")?)?,
        "reset_anisette_state" => return encode(account::reset_anisette_state()?),
        "2fa_response" => account::two_factor_response(argument(&mut args, "code")?)?,
        "max_certs_response" => account::max_certs_response(argument(&mut args, "certs")?)?,
        "get_certificates" => return encode(account::get_certificates().await?),
        "revoke_certificate" => {
            account::revoke_certificate(argument(&mut args, "serialNumber")?).await?
        }
        "list_app_ids" => return encode(account::list_app_ids().await?),
        "delete_app_id" => account::delete_app_id(argument(&mut args, "appIdId")?).await?,
        "list_devices" => return encode(device::list_devices().await?),
        "set_selected_device" => {
            device::set_selected_device(
                argument(&mut args, "device")?,
                argument(&mut args, "expectedUdid")?,
            )
            .await?
        }
        "cancel_pairing" => return encode(device::cancel_pairing()?),
        "download_cache_info" => return crate::download::cache_info(false),
        "clear_download_cache" => return crate::download::cache_info(true),
        "cancel_download" => {
            return encode(crate::download::cancel(argument(&mut args, "requestId")?));
        }
        "sideload_operation" => {
            sideload::sideload_operation(
                argument(&mut args, "appPath")?,
                argument(&mut args, "expectedUdid")?,
            )
            .await?
        }
        "install_sidestore_operation" => {
            sideload::install_sidestore_operation(
                argument(&mut args, "nightly")?,
                argument(&mut args, "liveContainer")?,
                argument(&mut args, "requestId")?,
                argument(&mut args, "expectedUdid")?,
            )
            .await?
        }
        "installed_pairing_apps" => {
            return encode(
                pairing::installed_pairing_apps(argument(&mut args, "expectedUdid")?).await?,
            );
        }
        "place_pairing_cmd" => {
            pairing::place_pairing_cmd(
                argument(&mut args, "bundleId")?,
                argument(&mut args, "path")?,
                argument(&mut args, "expectedUdid")?,
            )
            .await?
        }
        "export_pairing_cmd" => {
            pairing::export_pairing_cmd(
                argument(&mut args, "path")?,
                argument(&mut args, "expectedUdid")?,
            )
            .await?
        }
        "delete_stored_rppairing" => {
            pairing::delete_stored_rppairing(argument(&mut args, "expectedUdid")?).await?
        }
        "has_stored_rppairing" => {
            let device = argument(&mut args, "device")?;
            return encode(pairing::has_stored_rppairing(device).await?);
        }
        "keyring_available" => return encode(secure_storage::keyring_available()),
        "force_disable_keyring" => {
            secure_storage::force_disable_keyring(argument(&mut args, "force")?)
        }
        _ => return Err(AppError::Misc(format!("Unknown command: {command}"))),
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn reports_missing_device_without_accessing_hardware() {
        assert_eq!(
            dispatch("set_selected_device", json!({})).await.unwrap(),
            Value::Null
        );
        let error = dispatch("installed_pairing_apps", Value::Null)
            .await
            .unwrap_err();
        assert_eq!(
            json!(error),
            json!({"type":"no_device_selected", "message":"No device selected"})
        );
    }

    #[tokio::test]
    async fn legacy_device_can_be_selected_without_a_remote_pairing_record() {
        let args = json!({"device":{
            "name": "iPad", "id": 7, "udid": "test", "connectionType": "USB", "version": "17.3.1"
        }});
        assert_eq!(dispatch("has_stored_rppairing", args).await.unwrap(), true);
    }

    #[tokio::test]
    async fn invalid_input_does_not_expose_credentials() {
        let args = json!({"email": "test@example.invalid", "password":{"unsafe":"sensitive"}});
        let error = dispatch("login_new", args).await.unwrap_err().to_string();
        assert!(error.contains("password"));
        assert!(!error.contains("sensitive"));
    }
}
