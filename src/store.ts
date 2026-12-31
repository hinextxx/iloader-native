import { batch, signal } from "nsh";
import { setLocale } from "nsh/i18n";
import { invoke, listen } from "./bridge";
import { t } from "./i18n";
import { normalizeError, notify } from "./ui";

export interface DeviceInfo {
  id: number;
  name: string;
  udid: string;
  connectionType: string;
  version: string;
}

interface LogRecord { level: number; timestamp: string; target: string; message: string }
const history: LogRecord[] = [];
const logCount = signal(0);
export function logs(): readonly LogRecord[] {
  logCount();
  return history;
}
export const logsOpen = signal(false);
export const loggedInAs = signal<string | null>(null);
export const selectedDevice = signal<DeviceInfo | null>(null);
export const noKeyringAvailable = signal(true);
const preferences = signal<Record<string, unknown>>({});
const pendingLoginSettings = signal(0);
export const loginSettingsPending = () => pendingLoginSettings() > 0;
let save = Promise.resolve();

// The original preferences use underscore-separated IDs. Only convert them
// at the NSH boundary, so shadcn's built-in prompts follow the app language.
function applyLocale(language: string) {
  const aliases: Record<string, string> = {
    zh_tw: "zh-Hant-TW", zh_hk: "zh-Hant-HK", zh_cn: "zh-CN", ge: "ka", kh: "km",
    hye_am: "hy-AM", hyw_am: "hyw-AM",
  };
  const tag = aliases[language] ?? language.replaceAll("_", "-");
  setLocale(/^[a-z]{2,3}(-[A-Za-z]{2,4})*$/.test(tag) ? tag : "en");
}

export function pref<T>(key: string, fallback: T): T {
  const value = preferences()[key];
  return typeof value === typeof fallback ? value as T : fallback;
}

async function applyKeyring(force: boolean) {
  await invoke("force_disable_keyring", { force });
  return !await invoke<boolean>("keyring_available");
}

async function commitPreference(key: string, value: unknown) {
  // A read-only or malformed preferences file must leave the running session
  // untouched. Publish the change only once both disk and native state agree.
  await invoke("set_preference", { key, value });
  let unavailable: boolean | undefined;
  if (key === "overrideKeyring" && typeof value === "boolean") {
    const previous = pref("overrideKeyring", false);
    try {
      unavailable = await applyKeyring(value);
    } catch (error) {
      const rollback = await Promise.allSettled([
        invoke("set_preference", { key, value: previous }),
        invoke("force_disable_keyring", { force: previous }),
      ]);
      const failures = rollback.flatMap(r => r.status === "rejected" ? [normalizeError(r.reason).message] : []);
      if (failures.length) {
        noKeyringAvailable.set(true);
        throw new Error([normalizeError(error).message, t("settings.restore_failed"), ...failures].join("\n"));
      }
      throw error;
    }
  }
  batch(() => {
    preferences.update(current => ({ ...current, [key]: value }));
    if (key === "lang" && typeof value === "string") applyLocale(value);
    if (unavailable !== undefined) noKeyringAvailable.set(unavailable);
  });
}

export function setPref(key: string, value: unknown): Promise<void> {
  const affectsLogin = key === "overrideKeyring" || key === "anisetteServer3-1";
  if (affectsLogin) pendingLoginSettings.update(n => n + 1);
  const result = save.then(() => commitPreference(key, value)).finally(() => {
    if (affectsLogin) pendingLoginSettings.update(n => n - 1);
  });
  // Keep later writes running, but let this caller handle the actual failure.
  save = result.catch(() => {});
  return result;
}

export function ensureSelectedDevice() {
  if (selectedDevice()) return true;
  notify(t("app.must_select_device"), "error");
  return false;
}

export function ensureLoggedIn() {
  if (loggedInAs()) return true;
  notify(t("app.must_be_logged_in"), "error");
  return false;
}

export function collectLogs() {
  // Sessions can produce thousands of debug lines. Keep full copy/export
  // history, append in place, and only refresh an open list once per batch.
  let queued = false;
  const stop = listen<LogRecord>("log", record => {
    history.push(record);
    if (queued || !logsOpen()) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      logCount.set(history.length);
    });
  });
  return () => {
    stop();
    history.length = 0;
  };
}

export async function initialize() {
  const state = await invoke<{preferences: Record<string, unknown>; keyringAvailable: boolean}>("initialize");
  preferences.set(state.preferences);
  applyLocale(pref("lang", "en"));
  noKeyringAvailable.set(!state.keyringAvailable);
}
