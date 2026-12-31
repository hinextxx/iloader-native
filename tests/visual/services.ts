import { installMock } from "../../src/testing";

const device = {id: 1, name: "iPhone", version: "18.5", connectionType: "USB", udid: "preview"};
let current: string | null = null;
installMock({
  initialize: () => ({ preferences: {lang: "zh_cn"}, keyringAvailable: true }),
  keyring_available: () => true,
  stored_ids: () => ["demo@example.test"],
  logged_in_as: () => current,
  login_stored: ({ email }) => { current = String(email); },
  invalidate_account: () => { current = null; },
  get_certificates: () => [{ name: "Development", serialNumber: "0102", machineName: "Mac", machineId: "M1" }],
  list_app_ids: () => ({
    appIds: [{ name: "Reader", appIdId: "A1", identifier: "example.Reader", expirationDate: null }],
    availableQuantity: 9, maxQuantity: 10,
  }),
  list_devices: () => [{ Ok: device }],
  has_stored_rppairing: () => true,
  installed_pairing_apps: () => [{name: "SideStore", bundleId: "example.SideStore", path: "/Documents"}],
});
