import { fire, installMock } from "../../src/testing";

const language = "zh_cn";
const device = { id: 1, name: "iPhone", udid: "preview", version: "18.5", connectionType: "USB" };
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const step = (stepId: string, updateType: string, extra = {}) =>
  fire("operation_install_sidestore", {stepId, updateType, ...extra});

installMock({
  initialize: () => ({preferences: { lang: language }, keyringAvailable: true}),
  logged_in_as: () => "demo@example.test",
  stored_ids: () => ["demo@example.test"],
  list_devices: () => [{ Ok: device }],
  has_stored_rppairing: () => true,
  installed_pairing_apps: () => [
    {name: "SideStore", bundleId: "example.SideStore", path: "/Documents"},
    {name: "LiveContainer", bundleId: "example.LiveContainer", path: "/Documents"},
  ],
  get_certificates: () => [
    {name: "Apple Development", serialNumber: "010203", machineName: "MacBook Pro", machineId: "Demo Mac"},
  ],
  list_app_ids: () => ({
    appIds: [
      {name: "SideStore", appIdId: "demo-1", identifier: "example.SideStore", expirationDate: null},
      {name: "LiveContainer", appIdId: "demo-2", identifier: "example.LiveContainer", expirationDate: null},
    ], availableQuantity: 8, maxQuantity: 10,
  }),
  download_cache_info: () => [
    {nightly: false, liveContainer: true, version: "3.8.0", bytes: 35403538},
    {nightly: false, liveContainer: false, version: "0.7.0", bytes: 27770821},
  ],
  install_sidestore_operation: async () => {
    step("download", "started");
    step("download", "progress", {phase: "downloading", bytes: 21800000, total: 35403538, speed: 850000, eta: 16});
    await wait(2800);
    step("download", "finished");
    step("install", "started");
    step("install", "progress", {phase: "transferring", percent: 72});
    await wait(4000);
    step("install", "finished");
    step("pairing", "started");
    step("pairing", "finished");
  },
});
