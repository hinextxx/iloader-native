import { cleanup, resource, signal, Text, View } from "nsh";
import { invoke } from "../bridge";
import { t } from "../i18n";
import { Action, Busy, confirm, Hint, Modal, normalizeError, report } from "../ui";
import { size } from "../ui/Progress";
import { RecordRow } from "./management";

type CacheRow = {
  nightly: boolean;
  liveContainer: boolean;
  version: string | null;
  bytes: number;
};

function buildKey(row: CacheRow) {
  return `app.${row.liveContainer ? "livecontainer_sidestore" : "sidestore"}_${row.nightly ? "nightly" : "stable"}`;
}

export function DownloadCache() {
  const open = signal(false);
  // A false resource source skips the lookup until the dialog opens.
  const rows = resource(open, () => invoke<CacheRow[]>("download_cache_info"));
  const total = () => size((rows() ?? []).reduce((sum, row) => sum + row.bytes, 0));
  const pending = signal<"confirm" | "clear" | null>(null);
  let mounted = true;
  cleanup(() => { mounted = false; });

  async function clear() {
    if (pending() || rows.state() !== "ready" || !rows()?.length) return;
    pending.set("confirm");
    try {
      const accepted = await confirm(t("settings.clear_cache"), t("settings.clear_cache_message", { size: total() }));
      if (!accepted || !mounted || !open()) return;
      pending.set("clear");
      const remaining = await invoke<CacheRow[]>("clear_download_cache");
      if (mounted) rows.mutate(remaining);
    } catch (error) {
      if (mounted) {
        // A failed cleanup may have removed some of the files already.
        rows.refetch();
        report(t("settings.clear_cache_failed"), error);
      }
    } finally {
      if (mounted) pending.set(null);
    }
  }

  return (
    <>
      <Action label={t("settings.download_cache")} variant="outline" onPress={() => open.set(true)} />
      <Modal open={open()} title={t("settings.download_cache")} locked={pending() === "clear"}
        onClose={() => open.set(false)}>
        <View class="gap-3">
          <Hint text={t("settings.download_cache_hint")} />
          <If when={rows.loading() || pending() === "clear"}>
            <View class="flex-row items-center gap-2">
              <Busy />
              <Text role="status" class="text-sm text-muted-foreground">
                {t(pending() === "clear" ? "settings.clearing_cache" : "settings.loading_cache")}
              </Text>
            </View>
          </If>
          <If when={rows.state() === "errored"}>
            <Text role="alert" class="text-sm text-destructive">{t("settings.load_cache_failed")}</Text>
            <Hint text={normalizeError(rows.error()).message} />
            <Action label={t("common.retry")} variant="outline" onPress={() => rows.refetch()} />
          </If>
          <If when={rows.state() === "ready" && pending() !== "clear"}>
            <If when={rows()?.length} else={<Text role="status" class="text-sm text-foreground">{t("settings.cache_empty")}</Text>}>
              <View>
                <Each of={rows() ?? []} key={buildKey}>
                  {row => (
                    <RecordRow name={t(buildKey(row()))}
                      details={[{ label: "version", value: row().version || t("error.unknown") }]}>
                      <Text class="text-sm text-foreground tabular-nums">{size(row().bytes)}</Text>
                    </RecordRow>
                  )}
                </Each>
              </View>
              <View class="flex-row flex-wrap items-center justify-between gap-2">
                <Text class="text-sm font-medium text-foreground tabular-nums">
                  {t("settings.cache_total", { size: total() })}
                </Text>
                <Action label={t("settings.clear_cache")} variant="destructive" disabled={!!pending()} onPress={clear} />
              </View>
            </If>
          </If>
        </View>
      </Modal>
    </>
  );
}
