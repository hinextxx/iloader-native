import { Clipboard, mount, platform, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Workspace } from "../../src/Workspace";
import { fire, installMock } from "../../src/testing";
import { Feedback } from "../../src/ui";

const phone = { id: 1, udid: "one", name: "Phone", version: "18.0", connectionType: "USB" };
const request = signal("No installation requested");
const revoked = signal("");
const requests = new Set<string>();
let account: string | null = "user@example.test";
let scans = 0;
let picks = 0;
let resume: (() => void) | undefined;

installMock({
  logged_in_as: () => account,
  stored_ids: () => [],
  invalidate_account: () => { account = null; },
  list_devices: () => {
    if (++scans === 1) return [{ Ok: phone }];
    if (platform.os === "windows" && scans === 3) {
      throw { type: "usbmuxd", message: "Failed to connect to usbmuxd" };
    }
    return [];
  },
  openUrl: ({url}) => request.set("open " + String(url)),
  has_stored_rppairing: () => true,
  copy: ({ text }) => Clipboard.writeText(String(text)),
  install_sidestore_operation: async ({ nightly, liveContainer, expectedUdid, requestId }) => {
    if (expectedUdid !== phone.udid || typeof requestId !== "string" || !requestId || requests.has(requestId)) {
      throw new Error("Missing installation target or unique request ID");
    }
    requests.add(requestId);
    request.set("build " + JSON.stringify([nightly, liveContainer]));
    for (const stepId of ["download", "install", "pairing"]) {
      fire("operation_install_sidestore", { stepId, updateType: "started" });
      if (stepId === "install" && nightly && liveContainer) {
        // Keep signing suspended until the user answers the certificate prompt.
        await new Promise<void>((resolve) => {
          resume = resolve;
          fire("max-certs-reached", [
            { name: "Work", machineName: "Mac", serialNumber: "first" },
            { name: "Home", machineName: "PC", serialNumber: "second" },
          ]);
        });
      }
      fire("operation_install_sidestore", { stepId, updateType: "finished" });
    }
  },
  max_certs_response: ({ certs }) => {
    revoked.set("revoke " + JSON.stringify(certs));
    fire("max-certs-closed", null);
    resume?.();
    resume = undefined;
  },
  chooseIPA: () => {
    request.set("Picker opened");
    if (++picks === 1) return null;
    return platform.os === "windows" ? "C:\\Apps\\My App 测试.ipa" : "/mock/My App 测试.ipa";
  },
  sideload_operation: ({ appPath, expectedUdid }) => {
    if (expectedUdid !== phone.udid) throw new Error("Missing installation target");
    request.set("sideload " + String(appPath));
    fire("operation_sideload", { stepId: "install", updateType: "started" });
    const error = { type: "max_apps", message: "● Signing failed\n● App limit reached" };
    fire("operation_sideload", { stepId: "install", updateType: "failed", extraDetails: error });
    throw error;
  },
});

function Fixture() {
  return (
    <View class="flex-1">
      <Workspace />
      <Text>{request()}</Text>
      <Text>{revoked()}</Text>
      <Feedback />
    </View>
  );
}

mount(() => <Window id="main">{Fixture}</Window>);
