import { expect, open, test } from "nsh/test";

async function show(page: string) {
  const app = await open("./Fixture.tsx", { width: 720, height: 920, platform: "macos", clock: {} });
  await app.press(page);
  return app;
}

test("App IDs show quota and gate deletion behind the preference", async () => {
  const app = await show("IDs");
  await app.waitFor("test.reader");
  expect(app.shows("9/10 IDs Available")).toBe(true);
  expect(app.shows("Never")).toBe(true);
  expect(app.shows("Delete")).toBe(false);
  await app.press("Enable deletion");
  await app.press("Refresh");
  await app.waitFor("test.reader");
  await app.press("Delete");
  await app.waitFor("No App IDs found.");
  expect(app.shows("10/10 IDs Available")).toBe(true);
});

test("revocation sends the selected serial number and refreshes the list", async () => {
  const app = await show("Certs");
  await app.waitFor("0203");
  expect(app.shows("Laptop")).toBe(true);
  await app.press("Refresh");
  await app.waitFor("Developer");
  await app.press("Revoke");
  await app.waitFor("No certificates found.");
});

test("pairing preserves bundle paths, rescan order and export confirmation", async () => {
  const app = await show("Pair");
  await app.waitFor("SideStore");
  await app.press("Place");
  await app.waitFor("Placed test.sidestore");
  await app.press("Rescan Installed Apps");
  await app.waitFor("StikDebug");
  await app.press("Place In All Apps");
  const placed = "Placed test.sidestore,test.sidestore,test.stik";
  await app.waitFor(placed);
  await app.press("Export (Not Recommended)");
  await app.waitFor("Advanced: Export Pairing File");
  await app.press("Cancel");
  await app.wait(350); // The dialog leaves its backdrop in place during exit.
  await app.waitFor(placed);
  await app.press("Export (Not Recommended)");
  await app.press("Confirm");
  await app.waitFor("/mock/pairingFile.plist");
});

test("pairing export stops when the device changes while the save picker is open", async () => {
  const app = await show("Pair");
  await app.waitFor("SideStore");
  await app.press("Switch while saving");
  await app.press("Export (Not Recommended)");
  await app.press("Confirm");
  await app.waitFor("Device switched");
  await app.wait(350);
  expect(app.shows("SideStore")).toBe(false);
  expect(app.shows("Device switched")).toBe(true);
});

test("closing the pairing pane keeps a batch running on the same device", async () => {
  const app = await show("Pair");
  await app.waitFor("SideStore");
  await app.press("Rescan Installed Apps");
  await app.waitFor("StikDebug");
  await app.press("Close during batch");
  await app.press("Place In All Apps");
  await app.waitFor("Placed test.sidestore,test.stik");
  expect(app.shows("Place In All Apps")).toBe(false);
});

test("a custom server survives toggling back to presets and keyring changes reach Rust", async () => {
  const app = await show("Preferences");
  await app.press("Use custom Anisette server");
  const field = "label:Custom Anisette Server";
  await app.keyboard.press("x");
  expect(app.value(field)).toContain("x");
  await app.clear(field);
  await app.type(field, "ani.test.invalid");
  await app.press("Back to preset servers");
  await app.waitFor("mac-ani.jkcoxson.com");
  expect(app.shows("Last used ani.test.invalid")).toBe(true);
  await app.press("Use custom Anisette server");
  expect(app.value(field)).toBe("ani.test.invalid");
  await app.press("Don't use keyring");
  await app.waitFor("keyring disabled");
  await app.press("Don't use keyring");
  await app.waitFor("keyring enabled");
});

test("a delayed, rejected preference write never switches native storage and retry still succeeds", async () => {
  const app = await show("Preferences");
  const unchanged = "switches 0 · disk false · preference false · unavailable false";
  await app.press("Fail next write");
  await app.press("Don't use keyring");
  expect(app.shows("waiting for preferences")).toBe(true);
  expect(app.shows(unchanged)).toBe(true);
  await app.wait(350);
  await app.waitFor("Settings write denied");
  await app.press("Dismiss");
  await app.wait(350);
  expect(app.shows(unchanged)).toBe(true);
  await app.press("Don't use keyring");
  await app.waitFor("switches 1 · disk true · preference true · unavailable true");
});

test("a keyring probe failure rolls back the saved flag and the native setting", async () => {
  const app = await show("Preferences");
  await app.press("Fail next probe");
  await app.press("Don't use keyring");
  await app.waitFor("Availability check failed");
  await app.press("Dismiss");
  await app.wait(350);
  await app.waitFor("switches 2 · disk false · preference false · unavailable false");
  expect(app.shows("keyring enabled")).toBe(true);
});

test("a rejected language write preserves the current locale", async () => {
  const app = await show("Preferences");
  await app.press("Fail next write");
  await app.press("English");
  await app.press("Español");
  await app.wait(350);
  await app.waitFor("Settings write denied");
  await app.press("Dismiss");
  await app.wait(350);
  expect(app.shows("English")).toBe(true);
  expect(app.shows("Use custom Anisette server")).toBe(true);
});

test("a delayed error never rolls a newer Anisette choice back to an older server", async () => {
  const app = await show("Preferences");
  await app.press("Fail next write");
  await app.press("Use custom Anisette server");
  const field = "label:Custom Anisette Server";
  await app.clear(field);
  await app.type(field, "custom.example.test");
  expect(app.value(field)).toBe("custom.example.test");
  await app.wait(350);
  await app.waitFor("preferences idle");
  expect(app.texts()).toContain("custom.example.test");
  expect(app.shows("Settings write denied")).toBe(false);
});

test("a preset stores its hostname and changing language updates the mounted form", async () => {
  const app = await show("Preferences");
  await app.press("Jkcoxson (Mac)");
  await app.press("SideStore (.io)");
  await app.waitFor("new.ani.sidestore.io");
  await app.press("You can help with translations here.");
  await app.waitFor("text:https://github.com/nab138/iloader?tab=readme-ov-file#translating");
  await app.press("English");
  await app.press("Español");
  await app.waitFor("Usar servidor Anisette personalizado");
  expect(app.shows("new.ani.sidestore.io")).toBe(true);
});

test("Windows settings switch between all six README languages without a restart", async () => {
  const app = await open("./Fixture.tsx", { width: 850, height: 1350, platform: "windows", clock: {} });
  await app.press("Preferences");
  await app.waitFor("Software update");
  let current = "English";
  for (const [language, cache, update] of [
    ["Español", "Caché de descargas", "Actualización de software"],
    ["Deutsch", "Download-Cache", "Softwareupdate"],
    ["Français", "Cache des téléchargements", "Mise à jour logicielle"],
    ["简体中文", "下载缓存", "软件更新"],
    ["日本語", "ダウンロードキャッシュ", "ソフトウェアアップデート"],
    ["English", "Download Cache", "Software update"],
  ]) {
    await app.press(current);
    await app.press(language);
    await app.wait(350);
    await app.waitFor(cache);
    expect(app.shows(update)).toBe(true);
    current = language;
  }
});

test("reset and deleting a pairing each require confirmation and deleting clears selection", async () => {
  const app = await show("Preferences");
  await app.press("Reset Anisette State");
  await app.press("Cancel");
  expect(app.shows("reset")).toBe(false);
  await app.press("Reset Anisette State");
  await app.press("Confirm");
  await app.waitFor("reset");
  await app.press("Delete Stored Pairing");
  await app.press("Cancel");
  await app.waitFor("Phone");
  await app.press("Delete Stored Pairing");
  await app.press("Confirm");
  await app.waitFor("cleared");
  expect(app.shows("No selection")).toBe(true);
});

test("log copy includes only the selected severity and Escape closes the viewer", async () => {
  const app = await show("Preferences");
  const viewLogs = app.texts().find((text) => text.startsWith("View Logs"));
  if (!viewLogs) throw new Error("Missing log viewer");
  await app.press(viewLogs);
  await app.press("Copy to clipboard");
  expect(app.clipboard()).toContain("Ready");
  expect(app.clipboard()).not.toContain("Details");
  await app.press("Info");
  await app.press("Error");
  await app.press("Copy to clipboard");
  expect(app.clipboard()).toBe("```\n[03] [Error] <app> Disconnected\n```");
  await app.keyboard.press("escape");
  await app.waitFor(viewLogs);
});

test("download cache reads on demand, lists each channel and only clears after confirmation", async () => {
  const app = await show("Preferences");
  expect(app.shows("cache reads 0 · clears 0")).toBe(true);
  await app.press("Download Cache");
  await app.waitFor("Total 65 MB");
  for (const text of [
    "SideStore (Stable)", "v1.2", "12.5 MB",
    "SideStore (Nightly)", "nightly", "11.5 MB",
    "LiveContainer + SideStore (Stable)", "v3.0", "20 MB",
    "LiveContainer + SideStore (Nightly)", "Unknown", "21 MB",
  ]) expect(app.shows(text)).toBe(true);
  await app.press("Clear Download Cache");
  await app.press("Cancel");
  await app.wait(350);
  expect(app.shows("Total 65 MB")).toBe(true);
  await app.press("Clear Download Cache");
  await app.press("Confirm");
  await app.waitFor("No cached downloads.");
  await app.wait(350);
  expect(app.shows("Clear Download Cache")).toBe(false);
  await app.press("Dismiss");
  await app.wait(350);
  expect(app.shows("cache reads 1 · clears 1")).toBe(true);
  await app.press("Download Cache");
  await app.waitFor("No cached downloads.");
  await app.keyboard.press("escape");
  await app.wait(350);
  expect(app.shows("cache reads 2 · clears 1")).toBe(true);
});

test("an unreadable download cache offers retry instead of an empty state", async () => {
  const app = await show("Preferences");
  await app.press("Fail cache read");
  await app.press("Download Cache");
  await app.waitFor("Cannot read cache directory");
  expect(app.shows("No cached downloads.")).toBe(false);
  await app.press("Retry");
  await app.waitFor("Total 65 MB");
});

test("partial cleanup errors refresh the size and the remaining build", async () => {
  const app = await show("Preferences");
  await app.press("Fail cache cleanup");
  await app.press("Download Cache");
  await app.waitFor("Total 65 MB");
  await app.press("Clear Download Cache");
  await app.press("Confirm");
  await app.waitFor("One cached file is in use");
  await app.wait(350);
  await app.keyboard.press("escape");
  await app.wait(350);
  await app.waitFor("Total 21 MB");
  expect(app.shows("LiveContainer + SideStore (Nightly)")).toBe(true);
  expect(app.shows("SideStore (Stable)")).toBe(false);
});
