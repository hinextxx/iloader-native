import { View } from "nsh";
import { invoke, savePairing } from "../bridge";
import { t } from "../i18n";
import { selectedDevice } from "../store";
import { Action } from "../ui";
import { management, RecordRow } from "./management";

type PairingApp = { name: string; bundleId: string; path: string };

/** Transfer the selected device's pairing file to one or all supported apps. */
export function Pairing() {
  const { data, busy, change, Status, refresh } = management<PairingApp[]>(() => selectedDevice()?.udid, {
    command: "installed_pairing_apps",
    args: (expectedUdid) => ({ expectedUdid }),
    loading: "pairing.loading_apps",
    loaded: "pairing.apps_loaded_success",
    failed: "pairing.failed_load_apps",
    empty: "pairing.no_supported_apps_found",
    missing: "app.must_select_device",
  });

  function place(apps: PairingApp[]) {
    const expectedUdid = selectedDevice()?.udid;
    if (!expectedUdid || !apps.length) return;
    void change({
      pending: "pairing.placing_pairing_file",
      success: "pairing.pairing_file_placed_success",
      failure: "pairing.failed_place_pairing",
    }, async (current, progress) => {
      for (const [index, app] of apps.entries()) {
        if (!current()) return false;
        if (apps.length > 1) progress(`${t("pairing.placing_pairing_file")} ${index + 1}/${apps.length} · ${app.name}`);
        await invoke("place_pairing_cmd", { expectedUdid, bundleId: app.bundleId, path: app.path });
      }
    });
  }

  function exportPairing() {
    const expectedUdid = selectedDevice()?.udid;
    if (!expectedUdid) return;
    void change({
      confirmation: { title: t("pairing.advanced_export_title"), message: t("pairing.advanced_export_message") },
      pending: "pairing.exporting_pairing_file",
      success: "pairing.pairing_file_exported_success",
      failure: "pairing.failed_export_pairing_file",
    }, async (current) => {
      const path = await savePairing("pairingFile.plist");
      if (!path || !current()) return false;
      await invoke("export_pairing_cmd", { path, expectedUdid });
    });
  }

  return (
    <View class="gap-3">
      <Status empty={!data()?.length} />
      <View>
        <Each of={data() ?? []} key={(app) => app.bundleId}>
          {(app) => (
            <RecordRow name={app().name} details={[{ label: "pairing.bundle_id", value: app().bundleId }]}>
              <Action size="sm" variant="outline" label={t("pairing.place")} onPress={() => place([app()])} disabled={busy()} />
            </RecordRow>
          )}
        </Each>
      </View>
      <View class="gap-2">
        <Action label={t("pairing.place_all")} onPress={() => place(data() ?? [])} disabled={busy() || !data()?.length} />
        <Action variant="outline" label={t("pairing.export_not_recommended")} onPress={exportPairing} disabled={busy()} />
        <Action variant="outline" label={t("pairing.refresh_installed_apps")} onPress={refresh} disabled={busy()} />
      </View>
    </View>
  );
}
