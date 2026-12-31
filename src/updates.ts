import { appInfo, locale, signal } from "nsh";
import * as updater from "nsh/updater";
import type { AppUpdate, UpdateProgress } from "nsh/updater";
import { nativeBusy, openUrl, transport } from "./bridge";
import { hasOpenModal, normalizeError } from "./ui";

type Phase = "idle" | "unavailable" | "checking" | "current" | "available" | "downloading"
  | "ready" | "scheduling" | "scheduled" | "restarting";
type Task = "check" | "download" | "restart" | "schedule" | "open";
type State = {
  phase: Phase;
  release?: AppUpdate;
  progress?: UpdateProgress;
  failure?: { task: Task; message: string };
};

// The runtime keeps one selected archive. Don't check again while a verified
// download is waiting for a decision, or replace an already scheduled update.
const client = () => transport.override ? transport.updater : updater;
export const currentVersion = () => client()?.shellInfo().version ?? appInfo().version;
export const update = signal<State>({ phase: "idle" });
export const updateOpen = signal(false);
export const installing = () => ["scheduling", "restarting"].includes(update().phase);
export const checking = () => update().phase === "checking";
export const downloading = () => update().phase === "downloading";
let transfer: AbortController | undefined;

function fail(previous: State, task: Task, error: unknown) {
  update.set({ ...previous, failure: { task, message: normalizeError(error).message } });
}

export async function checkUpdates() {
  if (!["idle", "unavailable", "current", "available"].includes(update().phase)) return;
  const api = client();
  update.set({ phase: "checking" });
  try {
    // checkForUpdate also returns null in a dev run or without an updater.
    if (!api?.shellInfo().version) {
      update.set({ phase: "unavailable" });
      return;
    }
    const release = await api.checkForUpdate({ locale: locale() });
    update.set(release ? { phase: "available", release } : { phase: "current" });
  } catch (error) {
    fail({ phase: "idle" }, "check", error);
  }
}

export function showUpdates() {
  if (nativeBusy() || hasOpenModal()) return;
  updateOpen.set(true);
  if (!update().release && !checking()) void checkUpdates();
}

export function cancelUpdate() {
  transfer?.abort();
}

// NSH's archive is intended for automatic installs. Manual installers such
// as a macOS disk image are published alongside it on the matching release.
export function releasePage(url: string) {
  const asset = /^(https:\/\/github\.com\/[^/?#]+\/[^/?#]+\/releases)\/download\/([^/?#]+)\//i.exec(url);
  if (asset) return asset[1] + "/tag/" + asset[2];
  return /^(https:\/\/github\.com\/[^/?#]+\/[^/?#]+\/releases\/latest)\/download\//i.exec(url)?.[1];
}

export async function download() {
  const api = client();
  const { phase, release } = update();
  if (!api || phase !== "available" || !release || nativeBusy()) return;
  if (!release.canInstall) {
    update.set({ phase, release });
    try { await openUrl(releasePage(release.url) ?? release.url); }
    catch (error) { fail({ phase, release }, "open", error); }
    return;
  }
  const controller = new AbortController();
  transfer = controller;
  update.set({ phase: "downloading", release });
  try {
    await api.downloadUpdate(progress => {
      // The runtime may start a full transfer after trying a patch. Use each
      // callback's own extent, including when the total is still unknown.
      if (transfer === controller && !controller.signal.aborted) {
        update.set({ phase: "downloading", release, progress });
      }
    }, { signal: controller.signal });
    update.set({ phase: "ready", release, progress: update().progress });
  } catch (error) {
    if (controller.signal.aborted) update.set({ phase, release });
    else fail({ phase, release }, "download", error);
  } finally {
    transfer = undefined;
  }
}

export async function install(task: "restart" | "schedule") {
  const api = client();
  const state = update();
  if (!api || !updateOpen() || nativeBusy() ||
      !(state.phase === "ready" || (state.phase === "scheduled" && task === "restart"))) return;
  update.set({ ...state, failure: undefined, phase: task === "restart" ? "restarting" : "scheduling" });
  try {
    if (task === "restart") {
      // Successful desktop restarts end this process without resolving.
      await api.installAndRestart();
    } else {
      await api.installOnQuit();
      update.set({ ...state, failure: undefined, phase: "scheduled" });
    }
  } catch (error) {
    if ((error as { code?: string })?.code === "ERR_NSH_UPDATE_NOT_DOWNLOADED") {
      fail({ phase: "available", release: state.release }, "download", error);
    } else {
      fail(state, task, error);
    }
  }
}

export function retryUpdate() {
  const task = update().failure?.task;
  if (task === "check") void checkUpdates();
  else if (task === "restart" || task === "schedule") void install(task);
  else if (task) void download();
}
