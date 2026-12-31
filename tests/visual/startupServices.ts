import { installMock } from "../../src/testing";

let attempts = 0;
let ready = false;
let scans = 0;
installMock({
  initialize: () => {
    if (++attempts === 1) throw new Error("Unreadable preferences");
    if (attempts === 2) throw new Error("Keyring probe failed");
    ready = true;
    return { preferences: {overrideKeyring: true}, keyringAvailable: false };
  },
  stored_ids: () => [],
  list_devices: () => {
    const name = `${ready ? "Phone" : "Early scan"} ${++scans}`;
    return [{ Ok: { id: 1, udid: "test", name, version: "18.0", connectionType: "USB" } }];
  },
  has_stored_rppairing: () => true,
});
