import { platform } from "nsh";
import { installMock } from "../../src/testing";

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const account = "demo@example.test";
const phone = { id: 1, udid: "one", name: "iPhone", version: "18.5", connectionType: "USB" };
let signedIn = false;
let checks = 0;
let downloads = 0;
let schedules = 0;
let restarts = 0;
export const folder = {
  status: "ready" as "ready" | "msi" | "unsafe" | null,
  changeBeforeDownload: false,
  changeDuringDownload: false,
};

installMock({
  initialize: () => ({ preferences: { lang: "en" }, keyringAvailable: true }),
  set_preference: () => undefined,
  stored_ids: () => [account],
  logged_in_as: () => signedIn ? account : null,
  login_stored: async () => { await wait(1800); signedIn = true; },
  list_devices: () => [{ Ok: phone }],
  has_stored_rppairing: () => true,
  set_selected_device: () => wait(850),
  install_sidestore_operation: () => wait(1800),
  windows_update_status: () => {
    const current = folder.status;
    if (folder.changeBeforeDownload) folder.status = "unsafe";
    if (!current) throw new Error("Inspection failed");
    return current;
  },
  openUrl: ({ url }) => {
    if (url !== "https://github.com/hinextxx/iloader-native/releases/tag/v0.2.0") throw new Error("Unexpected release URL");
    throw new Error("Browser unavailable");
  },
}, {
  shellInfo: () => ({ version: "0.1.0", build: 1, nshVersion: "0.12.0", packages: false }),
  checkForUpdate: async options => {
    const french = options?.locale?.startsWith("fr");
    if (!french && !options?.locale?.startsWith("en")) throw new Error("Missing locale");
    const n = ++checks;
    await wait(400);
    const windows = platform.os === "windows";
    if (n === 2 && !windows) throw new Error("Feed unavailable");
    if (n === 3) return null;
    return {
      version: "0.2.0", shell: false, canInstall: n === 1,
      url: "https://github.com/hinextxx/iloader-native/releases/download/v0.2.0/" +
        (windows ? "iloader-native-0.2.0-windows-x86_64.zip" : "iloader-native.tar.gz"),
      notes: french ? "Détection des appareils améliorée." : "Improved device detection and installation progress.",
    };
  },
  downloadUpdate: async (progress, options) => {
    const attempt = ++downloads;
    const pause = (ms: number) => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      options?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new Error("Cancelled"));
      }, { once: true });
    });
    progress?.({ received: 560_000, total: null });
    await pause(900);
    progress?.({ received: 8_000_000, total: 20_000_000 });
    await pause(2200);
    if (attempt === 1 && platform.os !== "windows") throw new Error("Connection lost");
    if (folder.changeDuringDownload) folder.status = "unsafe";
    progress?.({ received: 20_000_000, total: 20_000_000 });
  },
  installOnQuit: async () => {
    await wait(300);
    if (++schedules === 1) throw new Error("Disk full");
  },
  installAndRestart: async () => {
    await wait(300);
    if (++restarts === 1) throw new Error("Restart denied");
    await new Promise<void>(() => {});
  },
});
