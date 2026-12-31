import { Clipboard, openUrl as openSystemUrl, signal } from "nsh";
import { FileDialog } from "nsh/desktop";
import { Loader } from "iloader-native";

export interface AppError { type: string; message: string }
type NativeEvent = { name: string; payload: unknown };
type Params = Record<string, unknown>;
type Handler = (payload: unknown) => void;
const listeners = new Map<string, Set<Handler>>();

export function listen<T>(name: string, handler: (payload: T) => void): () => void {
  const subscribers = listeners.get(name) ?? new Set<Handler>();
  listeners.set(name, subscribers);
  subscribers.add(handler as Handler);
  return () => { subscribers.delete(handler as Handler); };
}

export function dispatch({ name, payload }: NativeEvent) {
  for (const callback of listeners.get(name) ?? []) callback(payload);
}

function drain() {
  const events: NativeEvent[] = JSON.parse(Loader.takeEvents());
  for (const event of events) dispatch(event);
}

// Keep a single waiter for the window. An outstanding login may be waiting on
// another command (2FA), so the request path deliberately has no global lock.
export function connectEvents() {
  let active = true;
  async function receive() {
    while (active) {
      await Loader.waitForEvents();
      if (active) drain();
    }
  }
  if (!transport.override) void receive();
  return () => { active = false; };
}

export type UpdateClient = Pick<typeof import("nsh/updater"),
  "shellInfo" | "checkForUpdate" | "downloadUpdate" | "installAndRestart" | "installOnQuit">;
export const transport: { override?: (name: string, args: Params) => unknown; updater?: UpdateClient } = {};

// Include calls still waiting for sign-in, device trust or a native file picker,
// even before their progress dialog appears or after its view closes.
let pending = 0;
const busy = signal(false);
export function nativeBusy() {
  return busy() || pending > 0;
}
function publishActivity() {
  busy.set(pending > 0);
}
async function duringActivity<T>(work: () => Promise<T>): Promise<T> {
  if (++pending === 1) queueMicrotask(publishActivity);
  try { return await work(); }
  finally { if (--pending === 0) queueMicrotask(publishActivity); }
}

export function invoke<T = void>(name: string, args: Params = {}): Promise<T> {
  return duringActivity(async () => {
    if (transport.override) return await transport.override(name, args) as T;
    const reply: { value: T; error?: AppError } = JSON.parse(await Loader.invoke(name, JSON.stringify(args)));
    drain();
    if (reply.error) throw reply.error;
    return reply.value;
  });
}

export function savePairing(name: string) {
  if (transport.override) return invoke<string | null>("savePairing", { name });
  return duringActivity(() => FileDialog.saveFile({ fileName: name, filters: [
    { name: "Pairing File", extensions: ["plist", "mobiledevicepairing"] },
  ] }));
}

export function chooseIPA(label: string) {
  if (transport.override) return invoke<string | null>("chooseIPA");
  return duringActivity(() => FileDialog.openFile({ filters: [{ name: label, extensions: ["ipa"] }] }));
}

export async function openUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) throw new Error("Invalid URL");
  if (transport.override) return invoke("openUrl", { url });
  if (!(await openSystemUrl(url)).opened) throw new Error("Unable to open link");
}

export async function copy(text: string) {
  if (transport.override) { await transport.override("copy", { text }); return; }
  if (await Clipboard.writeText(text) === "failed") throw new Error("Clipboard unavailable");
}
