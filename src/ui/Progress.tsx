import { Text, View } from "nsh";
import { Progress } from "shadcn-nsh/progress";
import { t } from "../i18n";
import type { OperationProgressUpdate } from "../operations";

export function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${Math.round(bytes * 10) / 10} ${units[unit]}`;
}

function remaining(seconds: number) {
  const whole = Math.ceil(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = (hours ? `${hours}:${pad(minutes)}` : String(minutes)) + ":" + pad(whole % 60);
  return t("progress.remaining", { time });
}

function percentage({ percent, bytes, total }: OperationProgressUpdate) {
  const value = percent ?? (bytes != null && total && total > 0 ? bytes / total * 100 : undefined);
  return value == null ? undefined : Math.min(100, Math.max(0, value));
}

export function phaseName({ phase, attempt, version }: OperationProgressUpdate) {
  const label = t("progress." + phase);
  if (phase === "retrying" && attempt) return `${label} · ${attempt}/3`;
  return version ? `${label} · ${version}` : label;
}

/** Each value describes this phase only. No timer or estimated overall percentage. */
export function LiveProgress(props: { event: OperationProgressUpdate }) {
  const percent = () => percentage(props.event);
  const amount = () => {
    const { bytes, total } = props.event;
    if (bytes == null) return "";
    return total && total > 0 ? `${size(bytes)} / ${size(total)}` : size(bytes);
  };
  const rate = () => props.event.speed == null ? "" : `${size(props.event.speed)}/s`;
  const eta = () => props.event.eta == null || percent() == null ? "" : remaining(props.event.eta);

  return (
    <View class="gap-2 pl-6">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 text-xs text-muted-foreground">{phaseName(props.event)}</Text>
        <If when={percent() != null}>
          <Text class="text-xs text-foreground font-medium tabular-nums">{Math.floor(percent() ?? 0) + "%"}</Text>
        </If>
      </View>
      <If when={props.event.phase !== "cached"}>
        <Progress height={6} value={percent()} indeterminate={percent() == null}
          accessibilityLabel={phaseName(props.event)} />
      </If>
      <If when={amount() || rate() || eta()}>
        <View class="flex-row flex-wrap justify-between gap-2">
          <If when={amount()}><Text class="text-xs text-foreground tabular-nums">{amount()}</Text></If>
          <If when={rate()}><Text class="text-xs text-muted-foreground tabular-nums">{rate()}</Text></If>
          <If when={eta()}><Text class="text-xs text-muted-foreground tabular-nums">{eta()}</Text></If>
        </View>
      </If>
    </View>
  );
}
