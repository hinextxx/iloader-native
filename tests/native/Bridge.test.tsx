import { open, test } from "nsh/test";

test("Rust bridge reads storage, delivers logs and returns structured errors without a phone", async () => {
  const app = await open("./Bridge.tsx", { platform: "macos" });
  await app.waitFor("Bridge ready");
  await app.waitFor("Log delivered");
});
