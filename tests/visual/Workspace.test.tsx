import { expect, open, test } from "nsh/test";

test("startup waits for settings and storage before enumerating or selecting devices", async () => {
  const app = await open("./StartFailure.tsx", { platform: "macos", width: 800, height: 600, clock: {} });
  for (const reason of ["Unreadable preferences", "Keyring probe failed"]) {
    await app.waitFor(reason);
    expect(app.shows("Couldn't load settings")).toBe(true);
    expect(app.shows("Login")).toBe(false);
    await app.keyboard.press("mod+r");
    await app.press("Retry");
  }
  await app.waitFor("Phone 1 · USB · Selected");
  expect(app.shows("Save Credentials")).toBe(false);
  expect(app.shows("Unable to save credentials on this device.")).toBe(true);
});

test("the main window restores Chinese preferences and keeps management shortcuts available after resizing", async () => {
  const app = await open("./Preview.tsx", { platform: "macos", width: 800, height: 600, clock: {} });
  await app.waitFor("demo@example.test");
  await app.waitFor("iPhone · USB · 已选择");
  await app.press("登录");
  await app.waitFor("登出");
  await app.wait(5000);
  for (const [shortcut, title] of [
    ["mod+p", "管理配对文件"], ["mod+shift+c", "管理证书"],
    ["mod+shift+a", "管理 App ID"], ["mod+l", "日志"],
  ]) {
    const dialog = `role:dialog[${title}]`;
    await app.keyboard.press(shortcut);
    await app.waitFor(dialog);
    await app.wait(350);
    await app.keyboard.press("escape");
    await app.wait(350);
    expect(app.shows(dialog)).toBe(false);
  }
  await app.setViewport(400, 600);
  await app.setColorScheme("dark");
  await app.keyboard.press("mod+r");
  await app.waitFor("iPhone · USB · 已选择");
  expect(app.shows("导入 IPA")).toBe(true);
});

test("management shortcuts share a right edge and name their buttons for assistive technology", async () => {
  const app = await open("../install/Fixture.tsx", { platform: "macos", width: 800, height: 600, clock: {} });
  await app.waitFor("Phone · USB · Selected");
  for (const width of [800, 400]) {
    await app.setViewport(width, 600);
    let edge: number | undefined;
    for (const [label, shortcut] of [
      ["Manage Pairing File", "⌘P"], ["Refresh Devices", "⌘R"],
      ["Certificates", "⇧⌘C"], ["App IDs", "⇧⌘A"],
    ]) {
      const button = "role:button[" + label + "]";
      expect(app.accessibility(button)?.description).toBe(shortcut);
      const key = app.layout("text:" + shortcut);
      const row = app.layout(button);
      if (!key || !row) throw new Error("Missing shortcut for " + label);
      edge ??= key.x + key.width;
      expect(Math.abs(key.x + key.width - edge)).toBeLessThanOrEqual(1);
      expect(key.x + key.width).toBeGreaterThan(row.x + row.width - 24);
    }
    expect(app.texts("id:header-version")[0]?.startsWith("Version ")).toBe(true);
    for (const selector of ["text:iloader-native", "id:header-version", "text:Sideloading Companion", "text:Donate", "text:GitHub"]) {
      const frame = app.layout(selector);
      if (!frame) throw new Error("Missing header element " + selector);
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(width);
    }
  }
});

test("installation dialogs block background refresh until dismissal", async () => {
  const app = await open("../install/Fixture.tsx", { platform: "macos", width: 800, height: 600, clock: {} });
  await app.waitFor("Phone · USB · Selected");
  await app.press("LiveContainer + SideStore (Nightly)");
  await app.waitFor("Maximum certificates reached");
  await app.keyboard.press("mod+r");
  await app.press("Continue");
  await app.waitFor("LiveContainer+SideStore Installed!");
  await app.keyboard.press("mod+p");
  await app.keyboard.press("mod+r");
  expect(app.shows("Rescan Installed Apps")).toBe(false);
  await app.press("Dismiss");
  await app.wait(350);
  await app.waitFor("Phone · USB · Selected");
  await app.keyboard.press("mod+r");
  await app.waitFor("No devices found.");
});

test("Windows uses Ctrl shortcuts, protects dialogs and offers Apple setup links on disconnect", async () => {
  const app = await open("../install/Fixture.tsx", { platform: "windows", width: 800, height: 900, clock: {} });
  await app.waitFor("Phone · USB · Selected");
  expect(app.shows("Get iTunes")).toBe(false);
  for (const [label, key] of [
    ["Manage Pairing File", "Ctrl+P"], ["Refresh Devices", "Ctrl+R"],
    ["Certificates", "Ctrl+Shift+C"], ["App IDs", "Ctrl+Shift+A"],
  ]) {
    expect(app.accessibility("role:button[" + label + "]")?.description).toBe(key);
  }
  await app.wait(5000); // The device-found toast handles Escape while visible.
  await app.keyboard.press("ctrl+l");
  await app.waitFor("role:dialog[Logs]");
  await app.wait(350);
  await app.keyboard.press("ctrl+r");
  await app.keyboard.press("escape");
  await app.wait(350);
  expect(app.shows("role:dialog[Logs]")).toBe(false);
  expect(app.shows("Phone · USB · Selected")).toBe(true);
  await app.keyboard.press("ctrl+r");
  await app.waitFor("No devices found.");
  await app.press("Get iTunes");
  await app.waitFor("open https://apple.co/ms");
  await app.press("Get Apple Devices");
  await app.waitFor("open https://apps.microsoft.com/detail/9np83lwlpz9k");
  await app.keyboard.press("ctrl+r");
  await app.waitFor("Failed to connect to usbmuxd");
  expect(app.shows("Ensure your device is properly connected to your computer.")).toBe(true);
  expect(app.shows("Unplug and reconnect the device. If the issue persists, try a different USB port and cable.")).toBe(true);
  expect(app.shows("Unlock your device, go to the home screen, and accept any trust prompts that appear.")).toBe(true);
  expect(app.texts().some(text => text.includes("Uninstall iTunes"))).toBe(false);
  await app.press("How to restart Apple Mobile Device Service");
  await app.press("Dismiss");
  await app.waitFor("open https://support.apple.com/en-us/102347");
});
