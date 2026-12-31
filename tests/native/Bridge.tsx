import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { connectEvents, invoke, listen } from "../../src/bridge";

function Bridge() {
  const state = signal("Starting");
  const log = signal("");
  const stop = connectEvents();
  const unlisten = listen<{ message: string }>("log", event => {
    if (event.message.includes("forcefully disabled")) log.set("Log delivered");
  });
  async function run() {
    const startup = await invoke<{preferences: object; keyringAvailable: boolean}>("initialize");
    const [ids, prefs, account] = await Promise.all([
      invoke<string[]>("stored_ids"),
      invoke<Record<string, unknown>>("preferences"),
      invoke<string | null>("logged_in_as"),
    ]);
    if (!Array.isArray(ids) || typeof prefs !== "object" || account !== null) throw new Error("Unexpected data");
    if (startup.keyringAvailable || JSON.stringify(startup.preferences) !== JSON.stringify(prefs)) throw new Error("Unexpected initial storage");
    // Force the test session to avoid any Keychain or hardware access.
    await invoke("force_disable_keyring", { force: true });
    if (await invoke<boolean>("keyring_available")) throw new Error("Keyring unexpectedly enabled");
    await invoke("set_selected_device", { device: null });
    const result = await invoke("installed_pairing_apps").then(() => null, error => error);
    if (!result?.type || !result.message) throw new Error("Missing structured error");
    state.set("Bridge ready");
  }
  void run().catch(error => state.set("Bridge error " + JSON.stringify(error) + " " + String(error)))
    .finally(() => { stop(); unlisten(); });
  return <View><Text>{state()}</Text><Text>{log()}</Text></View>;
}
mount(() => <Window id="main">{Bridge}</Window>);
