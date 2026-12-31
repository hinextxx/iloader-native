import { expect, open, test } from "nsh/test";

const start = () => open("./Fixture.tsx", { platform: "macos", width: 680, height: 900, clock: {} });
const email = "label:Apple ID Email";
const password = "label:Apple ID Password";
const code = "label:Verification Code";

test("new sign-in validates the form and code, then supports the saved account lifecycle", async () => {
  const app = await start();
  await app.press("Login");
  await app.waitFor("Please enter both email and password.");
  await app.type(email, "user@example.test");
  await app.submit(email);
  await app.keyboard.press("k");
  expect(app.value(password)).toBe("k");
  await app.press("Save Credentials");
  await app.submit(password);
  await app.waitFor("Two-Factor Authentication");
  await app.type(code, "012");
  await app.press("Submit");
  await app.waitFor("Please enter a valid 6-digit code.");
  await app.clear(code);
  await app.type(code, "012345");
  await app.submit(code);
  await app.waitFor("Logged in as");
  await app.waitFor("Saved Logins");
  await app.press("Sign Out");
  await app.press("Add Account +");
  await app.waitFor("New Login");
  expect(app.value(password)).toBe("");
  await app.press("Cancel");
  await app.press("Sign in");
  await app.waitFor("Logged in as");
  await app.press("Sign Out");
  await app.press("Delete");
  await app.waitFor("Login");
  expect(app.texts()).not.toContain("user@example.test");
});

test("the keyring warning replaces credential saving and verification needs an explicit response", async () => {
  const app = await start();
  await app.press("Disable keyring");
  await app.waitFor("Unable to save credentials on this device.");
  expect(app.shows("Save Credentials")).toBe(false);
  await app.type(email, "user@example.test");
  await app.type(password, "example");
  await app.press("Login");
  await app.waitFor("Two-Factor Authentication");
  await app.keyboard.press("Escape");
  await app.type(code, "012345");
  await app.submit(code);
  await app.waitFor("Logged in as");
  expect(app.shows("Saved Logins")).toBe(false);
});

test("credential storage failure keeps the session and clears the password even if the index stays unreadable", async () => {
  const app = await start();
  await app.type(email, "first@example.test");
  await app.type(password, "example");
  await app.press("Save Credentials");
  await app.press("Login");
  await app.waitFor("Two-Factor Authentication");
  await app.type(code, "012345");
  await app.submit(code);
  await app.waitFor("Saved Logins");
  await app.press("Add Account +");
  await app.type(email, "readonly@example.test");
  await app.type(password, "example");
  await app.press("Save Credentials");
  await app.press("Login");
  await app.waitFor("Two-Factor Authentication");
  await app.type(code, "012345");
  await app.submit(code);
  await app.waitFor("Account index write denied");
  expect(app.texts().some(text => text.includes("Signed in, but couldn't save your credentials."))).toBe(true);
  expect(app.texts().some(text => text.includes("Login failed"))).toBe(false);
  await app.press("Dismiss");
  await app.wait(350);
  await app.waitFor("readonly@example.test");
  expect(app.shows("first@example.test")).toBe(true);
  await app.press("Add Account +");
  await app.waitFor("New Login");
  expect(app.value(password)).toBe("");
  expect(app.value(email)).toBe("");
});

test("the certificate quota prompt responds with the selected serials or null", async () => {
  const app = await start();
  await app.press("Certificate prompt");
  await app.press("Choose what to revoke");
  await app.press("Work - Mac");
  await app.press("Hide certificate list");
  await app.press("Continue");
  await app.waitFor('["second"]');
  await app.waitUntil(() => !app.shows("Maximum certificates reached"));
  await app.press("Certificate prompt");
  await app.press("Cancel");
  await app.waitFor("null");
});

test("stored pairing, cancellation, late replies and disconnected devices respect selection", async () => {
  const app = await start();
  await app.waitFor("Phone · USB · Selected");
  await app.press("Tablet · Network");
  await app.waitFor("Pairing with Tablet...");
  await app.press("Cancel");
  await app.waitFor("canceled");
  await app.wait(600);
  expect(app.texts()).toContain("Phone · USB · Selected");
  await app.press("Refresh");
  await app.waitFor("unselected");
  await app.press("Tablet · Network");
  await app.waitFor("Tablet · Network · Selected");
  await app.press("Refresh");
  await app.waitFor("No devices found.");
  expect(app.texts()).toContain("unselected");
});

test("cancellation reconciles an already committed selection before the next request", async () => {
  const app = await start();
  await app.waitFor("Phone · USB · Selected");
  await app.press("Commit before cancellation");
  await app.press("Tablet · Network");
  await app.waitFor("Pairing with Tablet...");
  await app.press("Cancel");
  await app.waitFor("canceled");
  await app.waitFor("Tablet · Network · Selected");
  await app.wait(350);
  await app.press("Phone · USB");
  await app.waitFor("Phone · USB · Selected");
  await app.wait(1000);
  expect(app.texts()).toContain("Phone · USB · Selected");
});
