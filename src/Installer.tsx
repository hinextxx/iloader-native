import { cleanup, signal, Text, View } from "nsh";
import { ProgressStepMark } from "shadcn-nsh/progress";
import { chooseIPA, invoke, listen } from "./bridge";
import { t } from "./i18n";
import {
  applyUpdate, installLiveContainerOperation, installSideStoreOperation, sideloadOperation,
  type Build, type InstallTarget, type Operation, type OperationState, type OperationUpdate,
} from "./operations";
import { ensureLoggedIn, ensureSelectedDevice, loggedInAs, selectedDevice } from "./store";
import { Action, Busy, ErrorDetails, Hint, Modal, normalizeError, notify, report } from "./ui";
import { LiveProgress, phaseName } from "./ui/Progress";

let requestSequence = 0;

function sameTarget(target: InstallTarget) {
  return loggedInAs() === target.account && selectedDevice()?.udid === target.expectedUdid;
}

export function Installer() {
  const progress = signal<OperationState | null>(null);
  const choosing = signal(false);
  const prompt = signal(false);
  const failure = () => progress()?.failed;
  const detail = (id: string) => progress()?.detail?.stepId === id ? progress()?.detail : undefined;
  const mark = (id: string) => progress()?.completed.includes(id) ? "done"
    : progress()?.active === id || failure()?.stepId === id ? "current" : "upcoming";
  const success = () => !!progress()?.done && !failure();
  const busy = () => !!progress() || choosing();
  const downloading = () => progress()?.active === "download" ? progress()?.download : undefined;
  const canceled = () => failure()?.stepId === "download" && failure()?.extraDetails.type === "canceled";
  const retryable = () => progress()?.done && failure()?.stepId === "download" ? progress()?.download : undefined;
  const canRetry = () => {
    const request = retryable();
    return !!request && sameTarget(request.target);
  };
  const title = () => {
    if (canceled()) return t("progress.canceled");
    const op = progress()?.current;
    return op ? t(success() && op.successTitleKey ? op.successTitleKey : op.titleKey) : "";
  };
  // Let the account dialog own focus until the certificate decision is resolved.
  cleanup(listen("max-certs-reached", () => prompt.set(true)));
  cleanup(listen("max-certs-closed", () => prompt.set(false)));

  function update(event: OperationUpdate) {
    progress.update(state => state && applyUpdate(state, event));
  }

  function captureTarget() {
    if (busy() || !ensureLoggedIn() || !ensureSelectedDevice()) return;
    const account = loggedInAs();
    const expectedUdid = selectedDevice()?.udid;
    if (account && expectedUdid) return { account, expectedUdid };
  }

  async function run(operation: Operation, args: Record<string, unknown>, download?: OperationState["download"]) {
    progress.set({current: operation, download, completed: [], done: false});
    const unsubscribe = listen<OperationUpdate>("operation_" + operation.id, update);
    try {
      await invoke(operation.id + "_operation", args);
    } catch (error) {
      // An error before the first step (e.g. device just disconnected) also ends the dialog.
      if (!failure()) update({updateType: "failed", stepId: progress()?.active ?? "",
        extraDetails: normalizeError(error)});
    } finally {
      unsubscribe();
      progress.update(state => state && {...state, active: undefined, detail: undefined, done: true});
    }
  }

  function startDownload({ target, nightly, liveContainer }: Build) {
    const requestId = `${Date.now()}-${++requestSequence}`;
    void run(liveContainer ? installLiveContainerOperation : installSideStoreOperation,
      { nightly, liveContainer, expectedUdid: target.expectedUdid, requestId },
      { nightly, liveContainer, target, requestId });
  }

  function install(nightly: boolean, liveContainer: boolean) {
    const target = captureTarget();
    if (target) startDownload({ target, nightly, liveContainer });
  }

  function retryDownload() {
    const previous = retryable();
    if (previous && sameTarget(previous.target)) startDownload(previous);
  }

  async function cancelDownload() {
    const requestId = downloading()?.requestId;
    if (!requestId || progress()?.canceling) return;
    progress.update(state => state && { ...state, canceling: true });
    try {
      // The install command owns the terminal state, even if cancellation loses a race.
      if (await invoke<boolean>("cancel_download", { requestId })) return;
      if (downloading()?.requestId !== requestId) return;
      notify(t("progress.cancel_unavailable"));
    } catch {
      if (downloading()?.requestId !== requestId) return;
      notify(t("progress.cancel_failed"), "error");
    }
    progress.update(state => state && { ...state, canceling: false });
  }

  async function importIPA() {
    const target = captureTarget();
    if (!target) return;
    choosing.set(true);
    try {
      const appPath = await chooseIPA(t("app.ipa_files"));
      if (!appPath) return;
      if (!sameTarget(target)) return notify(t("progress.target_changed"), "error");
      await run(sideloadOperation, { appPath, expectedUdid: target.expectedUdid });
    } catch (error) {
      report(t("app.import_ipa"), error);
    } finally {
      choosing.set(false);
    }
  }

  const close = () => { if (progress()?.done) progress.set(null); };
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap gap-2">
        <View class="flex-1 min-w-40">
          <Action label={t("app.sidestore_stable")} disabled={busy()} onPress={() => install(false, false)} />
        </View>
        <View class="flex-1 min-w-40">
          <Action label={t("app.sidestore_nightly")} variant="outline" disabled={busy()} onPress={() => install(true, false)} />
        </View>
      </View>
      <Action label={t("app.livecontainer_sidestore_stable")} variant="outline" disabled={busy()} onPress={() => install(false, true)} />
      <Action label={t("app.livecontainer_sidestore_nightly")} variant="outline" disabled={busy()} onPress={() => install(true, true)} />
      <Action label={t("app.import_ipa")} variant="secondary" disabled={busy()} onPress={importIPA} />
      <Modal open={!!progress() && !prompt()} title={title()} locked={!progress()?.done} hideDismiss onClose={close}>
        <If when={failure() && !failure()?.stepId}><Text class="text-sm text-destructive">{t("operation.failed")}</Text></If>
        <If when={success() && !progress()?.current.successTitleKey}><Hint text={t("operation.completed")} /></If>
        <Each of={progress()?.current.steps ?? []} key={step => step.id}>
          {step => (
            <View class="gap-1">
              <View class="flex-row items-center gap-2">
                <ProgressStepMark state={mark(step().id)} />
                <Text class="flex-1 text-sm"
                  accessibilityDescription={mark(step().id) === "done" ? t("operation.completed") : undefined}
                  classList={{
                    "text-foreground": mark(step().id) !== "upcoming",
                    "font-medium": mark(step().id) === "current",
                    "text-muted-foreground": mark(step().id) === "upcoming",
                  }}>{t(step().titleKey)}</Text>
                <If when={mark(step().id) === "upcoming"}>
                  <Hint text={t(failure() ? "progress.skipped" : "progress.waiting")} />
                </If>
                <If when={failure()?.stepId === step().id && !canceled()}>
                  <Text class="text-xs text-destructive">{t("operation.failed")}</Text>
                </If>
                <If when={progress()?.active === step().id && !detail(step().id)}><Busy /></If>
              </View>
              <If when={detail(step().id)}>{item => <LiveProgress event={item()} />}</If>
              <If when={step().id === "download" && mark("download") === "done" ? progress()?.cached : undefined}>
                {item => <View class="pl-6"><Hint text={phaseName(item())} /></View>}
              </If>
            </View>
          )}
        </Each>
        <If when={downloading()}>
          <View class="flex-row justify-end">
            <Action label={t(progress()?.canceling ? "progress.canceling" : "progress.cancel")}
              disabled={progress()?.canceling} variant="outline" onPress={cancelDownload} />
          </View>
        </If>
        <If when={canceled() ? undefined : failure()}>{item => <ErrorDetails operation error={item().extraDetails} />}</If>
        <If when={success() ? progress()?.current.successMessageKey : undefined}>
          {key => <Text class="text-sm text-foreground">{t(key())}</Text>}
        </If>
        <If when={retryable() && !canRetry()}><Hint text={t("progress.target_changed")} /></If>
        <If when={progress()?.done}>
          <View class="flex-row flex-wrap justify-end gap-2">
            <Action label={t("common.dismiss")} variant={canRetry() ? "outline" : "default"} onPress={close} />
            <If when={retryable()}>
              <Action label={t("progress.retry")} disabled={!canRetry()} onPress={retryDownload} />
            </If>
          </View>
        </If>
      </Modal>
    </View>
  );
}
