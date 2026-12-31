use std::sync::Mutex;

use idevice::{
    IdeviceService,
    lockdown::LockdownClient,
    provider::UsbmuxdProvider,
    usbmuxd::{Connection, UsbmuxdAddr, UsbmuxdConnection},
};
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use crate::{error::AppError, pairing::pairing_file};

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub name: String,
    pub id: u32,
    pub udid: String,
    pub connection_type: String,
    pub version: String,
}

#[derive(Clone)]
pub struct DeviceInfoWithPairing {
    pub info: DeviceInfo,
    pub pairing: Vec<u8>,
}

struct Selection {
    device: Option<DeviceInfoWithPairing>,
    pending: Option<CancellationToken>,
}

impl Selection {
    fn current(&self, expected_udid: Option<&str>) -> Result<&DeviceInfoWithPairing, AppError> {
        let selected = self.device.as_ref().ok_or(AppError::NoDeviceSelected)?;
        // A guarded request must not act on the old phone while the new one
        // is pairing. Older clients without a target keep their original behavior.
        if expected_udid.is_some_and(|id| self.pending.is_some() || selected.info.udid != id) {
            return Err(AppError::DeviceComs(
                "Device selection changed. Select the device and try again.".into(),
            ));
        }
        Ok(selected)
    }

    fn cancel_pending(&mut self) {
        if let Some(token) = self.pending.take() {
            token.cancel();
        }
    }

    fn cancel_pairing(&mut self) -> Option<DeviceInfo> {
        self.cancel_pending();
        // Pairing may already have committed before the UI received its reply.
        self.device.as_ref().map(|device| device.info.clone())
    }

    fn begin(
        &mut self,
        device: Option<DeviceInfo>,
        expected_udid: Option<&str>,
    ) -> Result<Option<(DeviceInfo, CancellationToken)>, AppError> {
        if expected_udid.is_some() {
            self.current(expected_udid)?;
        }
        self.cancel_pending();
        if let Some(info) = device {
            let token = CancellationToken::new();
            self.pending = Some(token.clone());
            Ok(Some((info, token)))
        } else {
            self.device = None;
            Ok(None)
        }
    }

    fn finish(
        &mut self,
        token: &CancellationToken,
        info: DeviceInfo,
        pairing: Result<Vec<u8>, AppError>,
    ) -> Result<(), AppError> {
        if token.is_cancelled() {
            return Err(AppError::Canceled("Pairing".into()));
        }
        self.pending = None;
        self.device = Some(DeviceInfoWithPairing {
            info,
            pairing: pairing?,
        });
        Ok(())
    }
}

static SELECTION: Mutex<Selection> = Mutex::new(Selection {
    device: None,
    pending: None,
});

fn selection() -> Result<std::sync::MutexGuard<'static, Selection>, AppError> {
    SELECTION
        .lock()
        .map_err(|_| AppError::Misc("Failed to access device selection".into()))
}

pub fn selected_device_for(expected_udid: Option<&str>) -> Result<DeviceInfoWithPairing, AppError> {
    // Validate and snapshot in one critical section. No device I/O under the lock.
    selection()?.current(expected_udid).cloned()
}

pub async fn list_devices() -> Result<Vec<Result<DeviceInfo, AppError>>, AppError> {
    let mut usbmuxd = get_usbmuxd().await?;

    let devs = usbmuxd.get_devices().await.map_err(|e| {
        AppError::Usbmuxd("Failed to list devices from usbmuxd".into(), e.to_string())
    })?;
    if devs.is_empty() {
        return Ok(vec![]);
    }

    let usbmuxd_addr = usbmuxd_address()?;

    let device_info_futures: Vec<_> = devs
        .iter()
        .map(|d| {
            let usbmuxd_addr = usbmuxd_addr.clone();
            async move {
                let provider = d.to_provider(usbmuxd_addr, "iloader");
                let device_uid = d.device_id;
                let connection_type = match d.connection_type {
                    Connection::Usb => "USB",
                    Connection::Network(_) => "Network",
                    Connection::Unknown(_) => "Unknown",
                }
                .to_string();

                let mut lockdown_client =
                    LockdownClient::connect(&provider).await.map_err(|e| {
                        AppError::DeviceComsWithMessage(
                            "Unable to connect to lockdown".into(),
                            e.to_string(),
                        )
                    })?;

                let device_name_value = lockdown_client
                    .get_value(Some("DeviceName"), None)
                    .await
                    .map_err(|e| {
                    AppError::DeviceComsWithMessage(
                        "Failed to fetch DeviceName".into(),
                        e.to_string(),
                    )
                })?;

                let device_name = device_name_value
                    .as_string()
                    .ok_or_else(|| AppError::DeviceComs("DeviceName was not a string".into()))?;

                let version_value = lockdown_client
                    .get_value(Some("ProductVersion"), None)
                    .await
                    .map_err(|e| {
                        AppError::DeviceComsWithMessage(
                            "Failed to fetch ProductVersion".into(),
                            e.to_string(),
                        )
                    })?;

                let version = version_value.as_string().ok_or_else(|| {
                    AppError::DeviceComs("Product version was not a string".into())
                })?;

                Ok::<DeviceInfo, AppError>(DeviceInfo {
                    name: device_name.to_string(),
                    id: device_uid,
                    udid: d.udid.clone(),
                    connection_type,
                    version: version.to_string(),
                })
            }
        })
        .collect();

    let device_infos = futures::future::join_all(device_info_futures).await;
    Ok(device_infos)
}

pub async fn set_selected_device(
    device: Option<DeviceInfo>,
    expected_udid: Option<String>,
) -> Result<(), AppError> {
    let Some((info, token)) = selection()?.begin(device, expected_udid.as_deref())? else {
        return Ok(());
    };

    // Keep cancellation live while connecting as well as while waiting for trust.
    let result = tokio::select! {
        _ = token.cancelled() => return Err(AppError::Canceled("Pairing".into())),
        result = async {
            let mut usbmuxd = get_usbmuxd().await?;
            pairing_file(&info, &mut usbmuxd, token.clone()).await
        } => result
    };
    selection()?.finish(&token, info, result)
}

pub fn cancel_pairing() -> Result<Option<DeviceInfo>, AppError> {
    Ok(selection()?.cancel_pairing())
}

// Enumeration, pairing records and device services must use the same
// endpoint. idevice defaults to the Apple service on loopback on Windows.
fn usbmuxd_address() -> Result<UsbmuxdAddr, AppError> {
    UsbmuxdAddr::from_env_var().map_err(|e| {
        AppError::Usbmuxd(
            "Invalid usbmuxd address from environment".into(),
            e.to_string(),
        )
    })
}

async fn get_usbmuxd() -> Result<UsbmuxdConnection, AppError> {
    usbmuxd_address()?
        .connect(0)
        .await
        .map_err(|e| AppError::Usbmuxd("Failed to connect to usbmuxd".into(), e.to_string()))
}

pub async fn get_provider(device_info: &DeviceInfo) -> Result<UsbmuxdProvider, AppError> {
    get_provider_from_connection(device_info, &mut (get_usbmuxd().await?)).await
}

pub async fn get_provider_from_connection(
    device_info: &DeviceInfo,
    connection: &mut UsbmuxdConnection,
) -> Result<UsbmuxdProvider, AppError> {
    let device = connection
        .get_device(&device_info.udid)
        .await
        .map_err(|e| {
            AppError::DeviceComsWithMessage("Failed to get device".into(), e.to_string())
        })?;

    Ok(device.to_provider(usbmuxd_address()?, "iloader"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn default_windows_device_service_is_local() {
        let UsbmuxdAddr::TcpSocket(addr) = UsbmuxdAddr::default();
        assert_eq!(addr, std::net::SocketAddr::from(([127, 0, 0, 1], 27015)));
    }

    fn device(id: u32) -> DeviceInfo {
        DeviceInfo {
            name: format!("Device {id}"),
            id,
            udid: id.to_string(),
            connection_type: "USB".into(),
            version: "18.0".into(),
        }
    }

    fn start(state: &mut Selection, id: u32) -> (DeviceInfo, CancellationToken) {
        state.begin(Some(device(id)), None).unwrap().unwrap()
    }

    #[test]
    fn stale_pairing_does_not_overwrite_a_newer_request() {
        let mut state = Selection {
            device: None,
            pending: None,
        };
        let (first, old) = start(&mut state, 1);
        let (second, current) = start(&mut state, 2);
        assert!(old.is_cancelled());
        assert!(matches!(
            state.finish(&old, first, Ok(vec![1])),
            Err(AppError::Canceled(_))
        ));
        assert!(state.pending.is_some());
        state.finish(&current, second, Ok(vec![2])).unwrap();
        assert_eq!(state.device.as_ref().unwrap().info.id, 2);
        let (third, canceled) = start(&mut state, 3);
        assert_eq!(state.cancel_pairing().unwrap().id, 2);
        assert!(state.finish(&canceled, third, Ok(vec![3])).is_err());
        assert_eq!(state.device.as_ref().unwrap().info.id, 2);
    }

    #[test]
    fn deselecting_cancels_in_flight_pairing() {
        let mut state = Selection {
            device: None,
            pending: None,
        };
        let (info, token) = start(&mut state, 1);
        assert!(state.begin(None, None).unwrap().is_none());
        assert!(state.finish(&token, info, Ok(vec![1])).is_err());
        assert!(state.cancel_pairing().is_none());
        assert!(state.pending.is_none());
    }

    #[test]
    fn late_cancel_reports_the_committed_device_and_stale_commands_cannot_use_it() {
        let mut state = Selection {
            device: None,
            pending: None,
        };
        let (first, token) = start(&mut state, 1);
        state.finish(&token, first, Ok(vec![1])).unwrap();
        let snapshot = state.current(Some("1")).unwrap().clone();
        let (second, token) = start(&mut state, 2);
        assert!(state.current(Some("1")).is_err());
        assert!(state.begin(None, Some("1")).is_err());
        assert!(!token.is_cancelled());

        state.finish(&token, second, Ok(vec![2])).unwrap();
        assert_eq!(state.cancel_pairing().unwrap().udid, "2");
        assert!(state.current(Some("1")).is_err());
        assert!(state.begin(None, Some("1")).is_err());
        assert_eq!(snapshot.pairing, vec![1]);
        assert_eq!(state.current(None).unwrap().pairing, vec![2]);
        assert_eq!(state.current(Some("2")).unwrap().pairing, vec![2]);
        assert!(state.begin(None, Some("2")).unwrap().is_none());
        assert!(matches!(
            state.current(None),
            Err(AppError::NoDeviceSelected)
        ));
    }
}
