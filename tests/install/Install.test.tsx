import { expect, open, test } from "nsh/test";

async function start() {
  const app = await open("./Fixture.tsx", { platform: "macos", width: 1120, height: 1050, clock: {} });
  await app.waitFor("Logged in as");
  await app.waitFor("Phone · USB · Selected");
  return app;
}

test("each installer passes its build flags and signing can pause for certificate selection", async () => {
  const app = await start();
  for (const [label, nightly, liveContainer] of [
    ["SideStore (Stable)", false, false],
    ["SideStore (Nightly)", true, false],
    ["LiveContainer + SideStore (Stable)", false, true],
    ["LiveContainer + SideStore (Nightly)", true, true],
  ] as const) {
    await app.press(label);
    if (nightly && liveContainer) {
      await app.waitFor("Choose what to revoke");
      await app.press("Choose what to revoke");
      await app.press("Work - Mac");
      await app.press("Continue");
    }
    await app.waitFor(liveContainer ? "LiveContainer+SideStore Installed!" : "SideStore Installed!");
    await app.press("Dismiss");
    await app.wait(350); // Allow the backdrop to finish fading before the next build.
    await app.waitFor(`build [${nightly},${liveContainer}]`);
  }
  expect(app.texts()).toContain('revoke ["second"]');
});

test("canceling the picker does nothing, then IPA failure offers advice and copies the full error", async () => {
  const app = await start();
  await app.press("Import IPA");
  await app.waitFor("Picker opened");
  await app.waitUntil(() => app.enabled("Import IPA"));
  expect(app.shows("Installing App")).toBe(false);
  await app.press("Import IPA");
  await app.waitFor("Operation failed.");
  expect(app.shows("Retry download")).toBe(false);
  expect(app.shows("Cancel download")).toBe(false);
  await app.waitFor("App limit reached");
  await app.waitFor("Delete other sideloaded apps to free up space for this one.");
  await app.press("Copy error to clipboard");
  expect(app.clipboard()).toContain("● Signing failed\n● App limit reached");
  await app.press("Dismiss");
  await app.waitFor("sideload /mock/My App 测试.ipa");
});

test("signing out blocks the installer before it reaches the backend", async () => {
  const app = await start();
  await app.press("Sign Out");
  await app.waitFor("Login");
  await app.press("SideStore (Stable)");
  await app.waitFor("You must be logged in!");
  expect(app.texts()).toContain("No installation requested");
});

test("disconnecting the selected device blocks even the IPA picker", async () => {
  const app = await start();
  await app.press("Refresh");
  await app.waitFor("No devices found.");
  expect(app.shows("Get iTunes")).toBe(false);
  await app.press("Import IPA");
  await app.waitFor("You must select a device!");
  expect(app.texts()).toContain("No installation requested");
});

test("Windows forwards a Unicode IPA path without changing drive or separators", async () => {
  const app = await open("./Fixture.tsx", { platform: "windows", width: 900, height: 1050, clock: {} });
  await app.waitFor("Logged in as");
  await app.waitFor("Phone · USB · Selected");
  await app.press("Import IPA");
  await app.waitFor("Picker opened");
  await app.waitUntil(() => app.enabled("Import IPA"));
  await app.press("Import IPA");
  await app.waitFor("App limit reached");
  await app.press("Dismiss");
  await app.waitFor("sideload C:\\Apps\\My App 测试.ipa");
});
