import { platform, Text, View } from "nsh";
import { Progress } from "shadcn-nsh/progress";
import { nativeBusy } from "../bridge";
import { t } from "../i18n";
import {
  cancelUpdate, checking, checkUpdates, currentVersion, download, downloading, install, installing,
  releasePage, retryUpdate, showUpdates, update, updateOpen,
} from "../updates";
import { Action, Busy, ExternalLink, Hint, Modal } from "./index";
import { size } from "./Progress";

const release = () => update().release;
const ready = () => update().phase === "ready" || update().phase === "scheduled";
const summary = () => t(update().phase === "scheduled" ? "update.scheduled"
  : ready() ? "update.ready" : "update.available", { version: release()?.version });

// A background check never opens a window or takes focus from another task.
export function UpdateNotice() {
  return (
    <If when={release() && !nativeBusy() && !updateOpen()}>
      <View class="max-w-full shrink"><ExternalLink label={summary()} onPress={showUpdates} /></View>
    </If>
  );
}

function Transfer() {
  const total = () => update().progress?.total ?? 0;
  const received = () => update().progress?.received;
  const percent = () => total() > 0 ? Math.min(100, (received() ?? 0) / total() * 100) : undefined;
  const amount = () => size(received() ?? 0) + (total() > 0 ? " / " + size(total()) : "");
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 text-sm text-foreground">{t("update.downloading")}</Text>
        <If when={percent() != null}>
          <Text class="text-xs text-foreground tabular-nums">{Math.floor(percent() ?? 0) + "%"}</Text>
        </If>
      </View>
      <Progress value={percent()} indeterminate={percent() == null} accessibilityLabel={t("update.downloading")} />
      <If when={received() != null}><Hint text={amount()} /></If>
      <Action label={t("progress.cancel")} variant="outline" onPress={cancelUpdate} />
    </View>
  );
}

export function UpdateSettings() {
  const phase = () => update().phase;
  const close = () => updateOpen.set(false);
  const manualRelease = () => !release()?.canInstall && releasePage(release()?.url ?? "");
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap items-center justify-between gap-2">
        <Text class="text-sm font-medium text-foreground">{t("update.title")}</Text>
        <Hint text={t("version") + " " + currentVersion()} />
      </View>
      <Action label={t(release() ? "update.review" : checking() ? "update.checking" : "update.check")}
        variant="outline" disabled={nativeBusy() || checking()} onPress={showUpdates} />
      <Modal open={updateOpen()} title={t("update.title")} locked={installing() || downloading()} onClose={close}>
        <Hint text={t("update.installed", { version: currentVersion() })} />
        <If when={checking() || installing()}>
          <View class="flex-row items-center gap-2">
            <Busy />
            <Hint text={t("update." + phase())} />
          </View>
        </If>
        <If when={phase() === "current" || phase() === "unavailable"}>
          <Text class="text-sm text-foreground">{t("update." + phase())}</Text>
        </If>
        <If when={release()}>
          {item => (
            <View class="gap-2">
              <Text class="font-semibold text-foreground">{t("update.latest", { version: item().version })}</Text>
              <If when={item().notes?.trim()}>
                {notes => (
                  <View class="gap-1">
                    <Hint text={t("update.notes")} />
                    <View selectable><Text class="text-sm text-foreground">{notes()}</Text></View>
                  </View>
                )}
              </If>
            </View>
          )}
        </If>
        <If when={downloading()}><Transfer /></If>
        <If when={ready()}>
          <Text class="text-sm text-foreground">{summary()}</Text>
          <If when={update().progress?.received}>
            {bytes => <Hint text={t("update.received", { amount: size(bytes()) })} />}
          </If>
        </If>
        <If when={update().failure}>
          {failure => (
            <View class="gap-2">
              <Text class="text-sm font-medium text-destructive">{t("update.error_" + failure().task)}</Text>
              <View selectable><Hint text={failure().message} /></View>
              <Action label={t("common.retry")} disabled={nativeBusy()} onPress={retryUpdate} />
            </View>
          )}
        </If>
        <If when={phase() === "available"}>
          <If when={platform.os === "macos" && manualRelease()}>
            <Hint text={t("update.manual_dmg")} />
          </If>
          <If when={platform.os === "windows" && !release()?.canInstall}>
            <If when={update().windowsManual === "unsafe"}>
              <Text class="text-sm font-medium text-destructive">{t("update.unsafe_folder")}</Text>
            </If>
            <Hint text={t(update().windowsManual === "msi" ? "update.manual_msi"
              : update().windowsManual === "unknown" ? "update.unknown_install" : "update.manual_windows")} />
          </If>
          <If when={!update().failure}>
            <Action label={t(release()?.canInstall ? "update.download" : manualRelease() ? "update.release_page" : "update.browser")}
              disabled={nativeBusy()} onPress={download} />
          </If>
          <Action label={t("update.check")} variant="outline" disabled={nativeBusy()} onPress={checkUpdates} />
        </If>
        <If when={ready()}>
          <If when={nativeBusy()}><Hint text={t("update.busy")} /></If>
          <If when={update().failure?.task !== "restart"}>
            <Action label={t("update.restart")} disabled={nativeBusy()} onPress={() => install("restart")} />
          </If>
          <If when={platform.os !== "windows" && phase() === "ready" && update().failure?.task !== "schedule"}>
            <Action label={t("update.on_quit")} variant="outline" disabled={nativeBusy()}
              onPress={() => install("schedule")} />
          </If>
        </If>
      </Modal>
    </View>
  );
}
