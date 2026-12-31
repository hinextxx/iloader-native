import { cleanup, resource, signal, Text, View, type JSX } from "nsh";
import { invoke } from "../bridge";
import { t } from "../i18n";
import { Busy, confirm, Hint, notify, report } from "../ui";

type Change = {
  confirmation?: { title: string; message: string };
  pending: string;
  success: string;
  failure: string;
  reload?: boolean;
};

/** Retain rows during refresh, but never show one account or device's data for another. */
export function management<T>(owner: () => string | null | undefined, query: {
  command: string;
  args?: (id: string) => Record<string, unknown>;
  loading: string;
  loaded: string;
  failed: string;
  empty: string;
  missing: string;
}) {
  let mounted = true;
  cleanup(() => { mounted = false; });
  const response = resource<string, { id: string; result: T }>(owner, async (id, { signal: abort, refetching }) => {
    try {
      const result = await invoke<T>(query.command, query.args?.(id));
      if (!abort.aborted && refetching) notify(t(query.loaded), "success");
      return { id, result };
    } catch (error) {
      if (!abort.aborted) report(t(query.failed), error);
      throw error;
    }
  });
  const pending = signal<string | null>(null);
  const busy = () => !owner() || response.loading() || pending() !== null;
  const data = () => response()?.id === owner() ? response()?.result : undefined;

  async function change(action: Change, run: (current: () => boolean, progress: (text: string) => void) => Promise<void | false>) {
    if (!mounted || busy()) return;
    const id = owner();
    // Closing a management pane must not silently cancel a batch on the same device.
    const current = () => id === owner();
    const progress = (text: string) => { if (mounted) pending.set(text); };
    progress("");
    try {
      const prompt = action.confirmation;
      if (prompt && !await confirm(prompt.title, prompt.message)) return;
      if (!current()) return;
      progress(t(action.pending));
      const result = await run(current, progress);
      if (!current() || result === false) return;
      notify(t(action.success), "success");
      if (mounted && action.reload) response.refetch();
    } catch (error) {
      if (current()) report(t(action.failure), error);
    } finally {
      if (mounted) pending.set(null);
    }
  }

  function Status(props: { empty: boolean }) {
    const loading = () => owner() && (pending() || (response.loading() && t(query.loading)));
    const hint = () => !owner() ? t(query.missing) : props.empty ? t(query.empty) : "";
    return (
      <>
        <If when={loading()}>
          <View class="flex-row items-center gap-2">
            <Busy />
            <Text role="status" class="flex-1 text-sm text-muted-foreground">{loading()}</Text>
          </View>
        </If>
        <If when={!loading() && response.state() === "errored"}>
          <Text role="alert" class="text-sm text-destructive">{t(query.failed)}</Text>
        </If>
        <If when={!loading() && response.state() !== "errored" && hint()}><Hint text={hint()} /></If>
      </>
    );
  }

  return { data, busy, change, Status, refresh: () => { if (!busy()) response.refetch(); } };
}

/** Keep long names and identifiers selectable, with the row command in its own lane. */
export function RecordRow(props: { name: string; details: { label: string; value: string }[]; children?: JSX.Element }) {
  return (
    <View class="flex-row items-center gap-3 border-b border-border py-3">
      <View selectable class="min-w-0 flex-1 gap-1">
        <Text class="text-sm font-medium text-foreground">{props.name}</Text>
        <Each of={props.details} key={(detail) => detail.label}>
          {(detail) => (
            <View class="flex-row items-start gap-2">
              <Text class="text-xs text-muted-foreground">{t(detail().label)}</Text>
              <Text class="min-w-0 flex-1 text-xs text-foreground">{detail().value}</Text>
            </View>
          )}
        </Each>
      </View>
      {props.children}
    </View>
  );
}
