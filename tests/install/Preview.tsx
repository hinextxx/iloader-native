// AppKit preview at 800 × 600. Stable shows a known size, Nightly an unknown
// size, and LiveContainer Stable uses a cached IPA. No external services.
import { mount, View } from "nsh";
import { Window } from "nsh/desktop";
import type { OperationProgressUpdate, OperationUpdate } from "../../src/operations";
import { loggedInAs, selectedDevice } from "../../src/store";
import { fire, installMock } from "../../src/testing";
import { Feedback } from "../../src/ui";
import { Workspace } from "../../src/Workspace";

const phone = { id: 1, udid: "one", name: "iPhone", version: "18.5", connectionType: "USB" };
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const send = (event: OperationUpdate) => fire("operation_install_sidestore", event);
const download = (data: Omit<OperationProgressUpdate, "updateType" | "stepId">) =>
  send({ updateType: "progress", stepId: "download", ...data });
let active: { id: string; stop: () => void } | undefined;
let previous: { id: string; build: string } | undefined;

function transfer(id: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 4000);
    active = { id, stop: () => {
      clearTimeout(timer);
      setTimeout(() => reject({ type: "canceled", message: "Stopped" }), 600);
    } };
  });
}

installMock({
  logged_in_as: () => "demo@example.test",
  stored_ids: () => [],
  list_devices: () => [{ Ok: phone }],
  has_stored_rppairing: () => true,
  chooseIPA: () => {
    loggedInAs.set("another@example.test");
    return "/mock/App.ipa";
  },
  cancel_download: ({ requestId }) => {
    if (!active || active.id !== requestId) return false;
    active.stop();
    return true;
  },
  install_sidestore_operation: async ({ nightly, liveContainer, requestId, expectedUdid }) => {
    const build = JSON.stringify([nightly, liveContainer]);
    if (!requestId || typeof requestId !== "string" || expectedUdid !== phone.udid ||
        (previous && (requestId === previous.id || previous.build !== build))) {
      throw new Error("Invalid retry target, build or request ID");
    }
    send({ stepId: "download", updateType: "started" });
    download({ phase: "checking" });
    await wait(600);
    if (previous || (liveContainer && !nightly)) {
      download({ phase: "cached", version: "v1.2.3" });
    } else {
      download({ phase: "connecting" });
      await wait(500);
      try {
        if (nightly) {
          download({ phase: "downloading", bytes: 8_700_000, speed: 480_000, total: null, eta: null });
          await wait(1200);
          for (const attempt of [2, 3]) {
            download({ phase: "retrying", attempt });
            await wait(700);
          }
          if (liveContainer) selectedDevice.set({ ...phone, udid: "two" });
          throw { type: "download", message: "Connection lost" };
        }
        download({ phase: "downloading", bytes: 24_000_000, total: 40_000_000, speed: 250_000, eta: 64 });
        await transfer(requestId);
      } catch (error) {
        previous = { id: requestId, build };
        send({ stepId: "download", updateType: "failed", extraDetails: error as { type: string; message: string } });
        throw error;
      } finally {
        active = undefined;
      }
      download({ phase: "verifying" });
      await wait(600);
    }
    send({ stepId: "download", updateType: "finished" });
    send({ stepId: "install", updateType: "started" });
    for (const [phase, percent] of [
      ["preparing", null], ["signing", 38], ["transferring", 57], ["installing", 81],
    ] as const) {
      send({ stepId: "install", updateType: "progress", phase, percent });
      await wait(800);
    }
    send({ stepId: "install", updateType: "finished" });
    send({ stepId: "pairing", updateType: "started" });
    send({ stepId: "pairing", updateType: "finished" });
    previous = undefined;
  },
});

function Preview() {
  return (
    <View class="flex-1">
      <Workspace />
      <Feedback />
    </View>
  );
}

mount(() => <Window id="main" title="iloader-native" defaultSize={{ width: 800, height: 600 }}>{Preview}</Window>);
