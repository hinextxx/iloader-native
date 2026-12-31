import { Clipboard, mount, Scroll, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { AppIds } from "../../src/pages/AppIds";
import { Certificates } from "../../src/pages/Certificates";
import { Pairing } from "../../src/pages/Pairing";
import { Settings } from "../../src/pages/Settings";
import { collectLogs, loggedInAs, loginSettingsPending, noKeyringAvailable, pref, selectedDevice, setPref } from "../../src/store";
import { fire, installMock } from "../../src/testing";
import { Action, Feedback } from "../../src/ui";

const current = signal("");
const response = signal("");
let hasAppId = true;
let hasCertificate = true;
let keyringDisabled = false;
let failure = "";
const persisted = signal(false);
const switches = signal(0);
const cacheReads = signal(0);
const cacheClears = signal(0);
let downloads = [
  { nightly: false, liveContainer: false, version: "v1.2", bytes: 12_500_000 },
  { nightly: true, liveContainer: false, version: "nightly", bytes: 11_500_000 },
  { nightly: false, liveContainer: true, version: "v3.0", bytes: 20_000_000 },
  { nightly: true, liveContainer: true, version: null, bytes: 21_000_000 },
];
noKeyringAvailable.set(false);
let scans = 0;
let switchDuringSave = false;
let closeDuringBatch = false;
function checkTarget(expectedUdid: unknown) {
  if (!expectedUdid || expectedUdid !== selectedDevice()?.udid) throw new Error("Wrong device");
}
const placements: string[] = [];
const supported = [
  { name: "SideStore", bundleId: "test.sidestore", path: "PairingFile_Lockdown.plist" },
  { name: "StikDebug", bundleId: "test.stik", path: "pairingFile.plist" },
];

installMock({
  copy: ({ text }) => Clipboard.writeText(String(text)),
  openUrl: ({ url }) => response.set(String(url)),
  list_app_ids: () => ({
    appIds: hasAppId ? [{ name: "Reader", appIdId: "A12", identifier: "test.reader", expirationDate: null }] : [],
    availableQuantity: hasAppId ? 9 : 10, maxQuantity: 10,
  }),
  delete_app_id: ({ appIdId }) => { hasAppId = appIdId !== "A12"; },
  get_certificates: () => hasCertificate ? [
    { name: "Developer", certificateId: "C1", serialNumber: "0203", machineName: "Laptop", machineId: "M1" },
  ] : [],
  revoke_certificate: ({ serialNumber }) => { hasCertificate = serialNumber !== "0203"; },
  installed_pairing_apps: ({ expectedUdid }) => {
    checkTarget(expectedUdid);
    return expectedUdid === "123" ? supported.slice(0, ++scans) : [];
  },
  place_pairing_cmd: ({ expectedUdid, bundleId, path }) => {
    checkTarget(expectedUdid);
    if (!supported.some((app) => app.bundleId === bundleId && app.path === path)) throw new Error("Wrong target");
    placements.push(String(bundleId));
    response.set(`Placed ${placements.join(",")}`);
    if (closeDuringBatch) current.set("");
  },
  savePairing: ({ name }) => {
    if (switchDuringSave) {
      selectedDevice.set({ id: 2, udid: "456", connectionType: "USB", name: "Tablet", version: "18.0" });
      response.set("Device switched");
    }
    return `/mock/${name}`;
  },
  export_pairing_cmd: ({ path, expectedUdid }) => {
    if (switchDuringSave) response.set("Unexpected export");
    checkTarget(expectedUdid);
    response.set(String(path));
  },
  set_preference: async ({ key, value }) => {
    if (failure === "write") {
      failure = "";
      await new Promise<void>(resolve => setTimeout(resolve, 300));
      throw new Error("Settings write denied");
    }
    if (key === "overrideKeyring") persisted.set(value === true);
  },
  force_disable_keyring: ({ force }) => {
    switches.update(n => n + 1);
    keyringDisabled = force === true;
    response.set(keyringDisabled ? "keyring disabled" : "keyring enabled");
  },
  keyring_available: () => {
    if (failure === "probe") {
      failure = "";
      throw new Error("Availability check failed");
    }
    return !keyringDisabled;
  },
  download_cache_info: () => {
    cacheReads.update(n => n + 1);
    if (failure === "cache-read") {
      failure = "";
      throw new Error("Cannot read cache directory");
    }
    return downloads;
  },
  clear_download_cache: () => {
    cacheClears.update(n => n + 1);
    if (failure === "cache-clear") {
      failure = "";
      downloads = downloads.slice(3);
      throw new Error("One cached file is in use");
    }
    downloads = [];
    return downloads;
  },
  reset_anisette_state: () => {
    response.set("reset");
    return true;
  },
  delete_stored_rppairing: ({ expectedUdid }) => {
    checkTarget(expectedUdid);
    response.set("deleted");
  },
  set_selected_device: ({ device, expectedUdid }) => {
    checkTarget(expectedUdid);
    if (device === null && response() === "deleted") response.set("cleared");
  },
});

loggedInAs.set("test@example.invalid");
selectedDevice.set({ id: 1, udid: "123", connectionType: "USB", name: "Phone", version: "18.0" });
collectLogs();
for (const record of [
  { timestamp: "01", level: 2, target: "app", message: "Details" },
  { timestamp: "02", level: 3, target: "app", message: "Ready" },
  { timestamp: "03", level: 5, target: "app", message: "Disconnected" },
]) fire("log", record);

function Fixture() {
  return (
    <View class="flex-1">
      <Scroll class="flex-1" contentClass="p-4 gap-3">
        <View class="flex-row gap-2">
          <Each of={["IDs", "Certs", "Pair", "Preferences"]}>
            {(page) => <Action label={page()} onPress={() => current.set(page())} />}
          </Each>
        </View>
        <Text>{response()}</Text>
        <If when={current() === "IDs"}>
          <Action label="Enable deletion" onPress={() => setPref("allowAppIdDeletion", true)} />
          <AppIds />
        </If>
        <If when={current() === "Certs"}><Certificates /></If>
        <If when={current() === "Pair"}>
          <Pairing />
          <Action label="Switch while saving" onPress={() => { switchDuringSave = true; }} />
          <Action label="Close during batch" onPress={() => { closeDuringBatch = true; }} />
        </If>
        <If when={current() === "Preferences"}>
          <Text>{selectedDevice()?.name ?? "No selection"}</Text>
          <Text>{pref("anisetteServer3-1", "")}</Text>
          <Settings />
          <Action label="Fail next write" onPress={() => { failure = "write"; }} />
          <Action label="Fail next probe" onPress={() => { failure = "probe"; }} />
          <Text>{`switches ${switches()} · disk ${persisted()} · preference ${pref("overrideKeyring", false)} · unavailable ${noKeyringAvailable()}`}</Text>
          <Text>{loginSettingsPending() ? "waiting for preferences" : "preferences idle"}</Text>
          <View class="flex-row items-center gap-2">
            <Action label="Fail cache read" onPress={() => { failure = "cache-read"; }} />
            <Action label="Fail cache cleanup" onPress={() => { failure = "cache-clear"; }} />
            <Text>{`cache reads ${cacheReads()} · clears ${cacheClears()}`}</Text>
          </View>
        </If>
      </Scroll>
      <Feedback />
    </View>
  );
}

mount(() => <Window id="main">{Fixture}</Window>);
