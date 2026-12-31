use std::path::PathBuf;

use crate::{
    account::active_session,
    device::{get_provider, selected_device_for},
    download,
    error::AppError,
    install::sideload,
    operation::Operation,
    pairing::{get_sidestore_info, place_file},
};

pub async fn sideload_operation(
    app_path: PathBuf,
    expected_udid: Option<String>,
) -> Result<(), AppError> {
    let op = Operation::new("sideload");
    op.step("install", async {
        let device = selected_device_for(expected_udid.as_deref())?;
        let mut session = active_session()?;
        sideload(&op, &mut session, &device, app_path).await
    })
    .await
}

pub async fn install_sidestore_operation(
    nightly: bool,
    live_container: bool,
    request_id: Option<String>,
    expected_udid: Option<String>,
) -> Result<(), AppError> {
    // Hold the same account and device snapshot through all three steps.
    let device = selected_device_for(expected_udid.as_deref())?;
    let mut session = active_session()?;
    let op = Operation::new("install_sidestore");
    let cache_guard = download::reserve_cache()?;
    let ipa = download::fetch(&op, nightly, live_container, request_id).await?;
    op.step(
        "install",
        sideload(&op, &mut session, &device, ipa.path().to_owned()),
    )
    .await?;
    drop(ipa);
    drop(cache_guard);
    op.step("pairing", async {
        // install_app has already selected and cached this developer team.
        let team = session.get_team().await?;
        let info = get_sidestore_info(&device.info, live_container, &team.team_id)
            .await?
            .ok_or_else(|| {
                AppError::HouseArrest(
                    "Installed app not found".into(),
                    "The device did not report the target app as installed".into(),
                )
            })?;
        let provider = get_provider(&device.info).await?;
        place_file(device.pairing, &provider, info.bundle_id, info.path).await
    })
    .await
}
