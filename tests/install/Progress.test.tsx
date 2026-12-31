import { expect, open, test } from "nsh/test";

async function openWorkspace() {
  const app = await open("./Preview.tsx", { platform: "macos", width: 800, height: 600, clock: {} });
  await app.waitFor("Logged in as");
  await app.waitFor("iPhone · USB · Selected");
  return app;
}

async function preview(build: string) {
  const app = await openWorkspace();
  await app.press(build);
  await app.waitFor("Checking for a cached copy");
  return app;
}

test("a known length shows size, rate and ETA until verification", async () => {
  const app = await preview("SideStore (Stable)");
  await app.waitFor("Connecting");
  await app.waitFor("24 MB / 40 MB");
  expect(app.texts()).toContain("60%");
  expect(app.texts()).toContain("Waiting");
  expect(app.texts()).toContain("250 KB/s");
  expect(app.texts()).toContain("1:04 remaining");
  await app.setColorScheme("dark");
  await app.setViewport(400, 480);
  expect(app.shows("24 MB / 40 MB")).toBe(true);
  await app.waitFor("Verifying IPA");
  expect(app.shows("250 KB/s")).toBe(false);
  // The native download has already closed its cancellation window.
  await app.press("Cancel download");
  await app.waitFor("Preparing app");
  expect(app.shows("Download canceled")).toBe(false);
});

test("unknown lengths keep byte and rate readouts without estimating completion", async () => {
  const app = await preview("SideStore (Nightly)");
  await app.waitFor("8.7 MB");
  expect(app.texts()).toContain("480 KB/s");
  expect(app.texts().some(text => text.includes("%") || text.includes("remaining"))).toBe(false);
  await app.waitFor("Retrying download · 2/3");
  expect(app.shows("8.7 MB")).toBe(false);
  await app.setViewport(800, 850);
  await app.waitFor("Retrying download · 3/3");
  await app.waitFor("Connection lost");
  await app.press("Retry download");
  await app.waitFor("SideStore Installed!");
});

test("cache hits remain visible as installation phases show their own percentages", async () => {
  const app = await preview("LiveContainer + SideStore (Stable)");
  await app.waitFor("Preparing app");
  expect(app.texts()).toContain("Using cached copy · v1.2.3");
  expect(app.shows("Cancel download")).toBe(false);
  for (const [phase, value] of [
    ["Signing app", "38%"], ["Transferring to device", "57%"], ["Installing on device", "81%"],
  ]) {
    await app.waitFor(phase);
    expect(app.texts()).toContain(value);
  }
  await app.waitFor("LiveContainer+SideStore Installed!");
  expect(app.shows("81%")).toBe(false);
});

test("cancel waits for the original command and retry gets a new ID with the same build", async () => {
  const app = await preview("SideStore (Stable)");
  await app.waitFor("24 MB / 40 MB");
  await app.press("Cancel download");
  await app.waitFor("Canceling…");
  expect(app.shows("Retry download")).toBe(false);
  await app.waitFor("Download canceled");
  expect(app.texts()).toContain("Skipped");
  expect(app.shows("Copy error to clipboard")).toBe(false);
  await app.press("Retry download");
  await app.waitFor("Checking for a cached copy");
  await app.waitFor("SideStore Installed!");
});

test("a replacement device cannot receive a previous device's retry", async () => {
  const app = await preview("LiveContainer + SideStore (Nightly)");
  await app.setViewport(800, 850);
  await app.waitFor("Retry download");
  expect(app.enabled("Retry download")).toBe(false);
  expect(app.texts().some(text => text.includes("device or Apple ID changed"))).toBe(true);
});

test("a changed Apple ID invalidates the file picker's pending installation", async () => {
  const app = await openWorkspace();
  await app.press("Import IPA");
  await app.waitFor("another@example.test");
  await app.waitUntil(() => app.texts().some(text => text.includes("device or Apple ID changed")));
  expect(app.shows("Installing App")).toBe(false);
});
