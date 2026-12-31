import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { AppleID } from "../../src/AppleID";
import { Device } from "../../src/Device";
import { noKeyringAvailable, selectedDevice, type DeviceInfo } from "../../src/store";
import { fire, installMock } from "../../src/testing";
import { Action, Feedback } from "../../src/ui";

// Only this headless entry supplies a simulated device and sign-in backend.
const phone: DeviceInfo = { id: 1, name: "Phone", udid: "one", version: "17.0", connectionType: "USB" };
const tablet: DeviceInfo = { id: 2, name: "Tablet", udid: "two", version: "18.0", connectionType: "Network" };
let enumeration = 0;
let waiting = true;
let committed: DeviceInfo | null = null;
let commitBeforeCancel = false;
let current: string | null = null;
let ids: string[] = [];
let reply: ((code: unknown) => void) | undefined;
const response = signal("");
noKeyringAvailable.set(false);

installMock({
  stored_ids: () => {
    if (current === "readonly@example.test") throw new Error("Unreadable account index");
    return ids;
  },
  logged_in_as: () => current,
  login_new: async (args) => {
    if (args.anisetteServer !== "mac-ani.jkcoxson.com" || !args.password) throw new Error("Missing sign-in fields");
    const code = await new Promise<unknown>((resolve) => {
      reply = resolve;
      fire("2fa-required", {});
    });
    if (code === null) throw { type: "canceled", message: "Sign-in canceled" };
    if (code !== "012345") throw new Error("Unexpected code");
    current = String(args.email);
    if (args.saveCredentials && current === "readonly@example.test") {
      throw { type: "credentials_not_saved", message: "Account index write denied" };
    }
    if (args.saveCredentials) ids = [...ids, current];
  },
  "2fa_response": ({ code }) => {
    fire("2fa-closed", null);
    reply?.(code);
    reply = undefined;
  },
  login_stored: ({ email }) => { current = String(email); },
  invalidate_account: () => { current = null; },
  delete_account: ({ email }) => { ids = ids.filter((id) => id !== email); },
  max_certs_response: ({ certs }) => {
    response.set(JSON.stringify(certs));
    fire("max-certs-closed", null);
  },
  list_devices: () => {
    enumeration++;
    if (enumeration === 1) return [{ Ok: phone }, { Ok: tablet }];
    return enumeration === 2 ? [{ Ok: tablet }] : [];
  },
  has_stored_rppairing: ({ device }) => (device as DeviceInfo).udid === phone.udid,
  set_selected_device: async ({ device, expectedUdid }) => {
    const next = device as DeviceInfo | null;
    if (next === null && expectedUdid !== committed?.udid) throw new Error("Wrong device cleared");
    if (next?.udid === tablet.udid && waiting) {
      if (commitBeforeCancel) committed = next;
      await new Promise<void>((resolve) => setTimeout(resolve, commitBeforeCancel ? 1000 : 500));
      return;
    }
    committed = next;
  },
  cancel_pairing: async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    waiting = false;
    response.set("canceled");
    return committed;
  },
});

function Fixture() {
  return (
    <View class="flex-1 gap-3 p-4">
      <AppleID />
      <Device />
      <Text>{selectedDevice()?.name ?? "unselected"}</Text>
      <Action label="Commit before cancellation" onPress={() => { commitBeforeCancel = true; }} />
      <Action label="Disable keyring" onPress={() => noKeyringAvailable.set(true)} />
      <Action label="Certificate prompt" onPress={() => fire("max-certs-reached", [
        { name: "Work", machineName: "Mac", serialNumber: "first" },
        { name: "Home", machineName: "PC", serialNumber: "second" },
      ])} />
      <Text>{response()}</Text>
      <Feedback />
    </View>
  );
}

mount(() => <Window id="main">{Fixture}</Window>);
