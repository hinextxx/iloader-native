import { expect, open, test } from "nsh/test";

const start = (platform: "macos" | "windows" = "macos") =>
  open("./Preview.tsx", { platform, width: 900, height: 1250, clock: {} });

async function review(platform: "macos" | "windows" = "macos") {
  const app = await start(platform);
  await app.waitFor("Update to 0.2.0");
  await app.wait(350); // Let the initial pairing dialog finish its exit transition.
  expect(app.shows("role:dialog[Software update]")).toBe(false);
  await app.press("Update to 0.2.0");
  await app.waitFor("Installed version 0.1.0");
  await app.waitFor("Latest version 0.2.0");
  await app.waitFor("Improved device detection and installation progress.");
  return app;
}

test("switching languages refreshes notes from the startup check when opened", async () => {
  const app = await start("windows");
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("English");
  await app.press("Français");
  await app.waitFor("Passer à la version 0.2.0");
  await app.wait(350);
  await app.press("Passer à la version 0.2.0");
  await app.waitFor("Détection des appareils améliorée.");
  expect(app.shows("Improved device detection and installation progress.")).toBe(false);
});

test("failed download can retry, stage on quit and still restart explicitly", async () => {
  const app = await review();
  await app.press("Download update");
  await app.waitFor("560 KB");
  expect(app.texts().some(text => text.includes("%"))).toBe(false);
  await app.waitFor("8 MB / 20 MB");
  expect(app.shows("40%")).toBe(true);
  await app.waitFor("Connection lost");
  await app.press("Retry");
  await app.waitFor("Downloaded 20 MB");
  await app.press("Install on quit");
  await app.waitFor("Disk full");
  await app.press("Retry");
  await app.waitFor("Version 0.2.0 will install when you quit.");
  await app.press("Install and restart");
  await app.waitFor("Restart denied");
  await app.press("Retry");
  await app.waitFor("Installing and restarting…");
});

test("cancel discards partial progress and a later transfer remains installable", async () => {
  const app = await review();
  await app.press("Download update");
  await app.waitFor("560 KB");
  await app.press("Cancel download");
  await app.waitFor("Download update");
  expect(app.shows("560 KB")).toBe(false);
  await app.press("Download update");
  await app.waitFor("Install and restart");
  await app.press("Dismiss");
  await app.wait(350);
  await app.press("View update");
  await app.waitFor("Install on quit");
});

test("manual checks handle network errors, current builds and manual installation", async () => {
  const app = await review();
  await app.press("Check for updates");
  await app.waitFor("Feed unavailable");
  await app.press("Retry");
  await app.waitFor("You’re up to date.");
  await app.press("Dismiss");
  await app.wait(350);
  await app.press("Check for updates");
  await app.waitFor("Download the .dmg for your Mac from the release page.");
  expect(app.shows("Download update")).toBe(false);
  await app.press("Open release page");
  await app.waitFor("Browser unavailable");
});

test("Windows describes EXE and portable ZIP updates when the runtime cannot self-install", async () => {
  const app = await review("windows");
  expect(app.shows("Download update")).toBe(true);
  expect(app.texts().some(text => text.includes("Windows x64 ZIP"))).toBe(false);
  await app.press("Check for updates");
  await app.waitFor("Open release page");
  expect(app.shows("Download update")).toBe(false);
  const instructions = app.texts().find(text => text.includes("Windows x64 ZIP")) ?? "";
  expect(instructions).toContain("Windows x64 EXE installer");
  expect(instructions).toContain("iloader-native.exe");
  expect(instructions).toContain("nsh folder");
  expect(app.texts().some(text => text.includes(".dmg"))).toBe(false);
  await app.press("Open release page");
  await app.waitFor("Browser unavailable");
});

test("Windows Installer always points to the matching MSI, even with a writable install", async () => {
  const app = await open("./Msi.tsx", { platform: "windows", width: 900, height: 1250, clock: {} });
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("Update to 0.2.0");
  for (const canInstall of [true, false]) {
    if (!canInstall) await app.press("Check for updates");
    await app.waitFor("Open release page");
    expect(app.shows("Download update")).toBe(false);
    const instructions = app.texts().find(text => text.includes("Windows Installer")) ?? "";
    expect(instructions).toContain("Windows x64 MSI");
    expect(app.texts().some(text => text.includes("Windows x64 ZIP") || text.includes("EXE installer"))).toBe(false);
    await app.press("Open release page");
    await app.waitFor("Browser unavailable");
  }
});

test("Windows fails closed when the installation cannot be inspected", async () => {
  const app = await open("./Unverified.tsx", { platform: "windows", width: 900, height: 1250, clock: {} });
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("Update to 0.2.0");
  await app.waitFor("Open release page");
  expect(app.texts().some(t => t.includes("could not be verified"))).toBe(true);
  expect(app.shows("Download update")).toBe(false);
  expect(app.shows("Install and restart")).toBe(false);
});

test("Windows checks for personal files before downloading and opens the manual release", async () => {
  const app = await open("./Mixed.tsx", { platform: "windows", width: 900, height: 1250, clock: {} });
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("Update to 0.2.0");
  await app.press("Download update");
  await app.waitFor("Open release page");
  expect(app.texts().some(t => t.includes("Automatic update stopped"))).toBe(true);
  expect(app.texts().some(t => t.includes("personal files"))).toBe(true);
  expect(app.texts().some(t => t.includes("new, empty folder"))).toBe(true);
  expect(app.shows("Download update")).toBe(false);
  expect(app.shows("Install and restart")).toBe(false);
  await app.press("Open release page");
  await app.waitFor("Browser unavailable");
  expect(app.texts().some(t => t.includes("Automatic update stopped"))).toBe(true);
  await app.press("Check for updates");
  await app.waitFor("Open release page");
  expect(app.texts().some(t => t.includes("Automatic update stopped"))).toBe(true);
});

test("Windows checks the folder again after download and before restarting", async () => {
  const app = await open("./Changed.tsx", { platform: "windows", width: 900, height: 1250, clock: {} });
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("Update to 0.2.0");
  await app.press("Download update");
  await app.waitFor("Install and restart");
  expect(app.shows("Install on quit")).toBe(false);
  await app.press("Install and restart");
  await app.waitFor("Open release page");
  expect(app.shows("Install and restart")).toBe(false);
  expect(app.shows("Install on quit")).toBe(false);
});

test("Windows with a dedicated folder can install and restart", async () => {
  const app = await review("windows");
  await app.press("Download update");
  await app.waitFor("Install and restart");
  await app.press("Install and restart");
  await app.waitFor("Restart denied");
  await app.press("Retry");
  await app.waitFor("Installing and restarting…");
});

test("startup check stays in the background during pairing, login and installation", async () => {
  const app = await start();
  await app.waitFor("Pairing with iPhone...");
  await app.wait(400);
  expect(app.shows("Update to 0.2.0")).toBe(false);
  await app.waitFor("Update to 0.2.0");
  await app.wait(350);
  await app.press("Sign in");
  await app.waitFor("Logging in...");
  expect(app.enabled("View update")).toBe(false);
  await app.waitFor("Logged in as");
  await app.press("SideStore (Stable)");
  await app.waitFor("Installing SideStore");
  expect(app.shows("Update to 0.2.0")).toBe(false);
  await app.waitFor("SideStore Installed!");
  await app.press("Dismiss");
  await app.wait(350);
  await app.press("Update to 0.2.0");
  await app.waitFor("Download update");
});
