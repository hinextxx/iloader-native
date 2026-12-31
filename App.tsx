import { cleanup, mount, Scroll, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { connectEvents } from "./src/bridge";
import { t } from "./src/i18n";
import { collectLogs, initialize } from "./src/store";
import { Action, Busy, Feedback, normalizeError } from "./src/ui";
import { checkUpdates } from "./src/updates";
import { Workspace } from "./src/Workspace";

function App() {
  const ready = signal(false);
  const failure = signal<string | null>(null);
  let mounted = true;
  let loading = false;
  cleanup(collectLogs());
  cleanup(connectEvents());
  cleanup(() => { mounted = false; });

  async function start() {
    if (loading || !mounted) return;
    loading = true;
    try {
      await initialize();
    } catch (error) {
      loading = false;
      if (mounted) failure.set(normalizeError(error).message);
      return;
    }
    if (!mounted) return;
    // Mounting Workspace enumerates devices and may automatically pair one.
    // Keep it unmounted until the user's storage preference is in effect.
    ready.set(true);
    void checkUpdates();
  }
  function retry() {
    if (loading || !mounted) return;
    failure.set(null);
    void start();
  }
  // Start reading preferences while the first frame is being composed.
  void start();
  return (
    <View class="flex-1 bg-background">
      <If when={ready()} else={
        <If when={failure() !== null} else={<View class="flex-1 items-center justify-center"><Busy /></View>}>
          <Scroll class="flex-1" contentClass="p-5 gap-3">
            <Text role="header" class="font-semibold text-foreground">{t("settings.load_failed")}</Text>
            <View selectable><Text class="text-sm text-destructive">{failure()}</Text></View>
            <View class="items-start"><Action label={t("common.retry")} onPress={retry} /></View>
          </Scroll>
        </If>
      }>
        <Workspace />
      </If>
      <Feedback />
    </View>
  );
}

mount(() => (
  <Window id="main" title="iloader-native" defaultSize={{width: 800, height: 600}}
    minSize={{width: 400, height: 300}} defaultPosition="center">
    {App}
  </Window>
));
