import { computed, keymap, LayoutAnimation, List, reduceMotion, signal, Text, View } from "nsh";
import { copy, invoke, openUrl } from "../bridge";
import { sortedLanguages, t } from "../i18n";
import { ensureSelectedDevice, logs, logsOpen, pref, selectedDevice, setPref } from "../store";
import { Action, Check, confirm, Dropdown, ExternalLink, Field, Hint, Modal, notify, report } from "../ui";
import { DownloadCache } from "./DownloadCache";
import { UpdateSettings } from "../ui/Updates";

const presets = [
  { value: "mac-ani.jkcoxson.com", label: "Jkcoxson (Mac)" },
  { value: "ani.iloader.app", label: "iloader" },
  { value: "new.ani.sidestore.io", label: "SideStore (.io)" },
  { value: "ani3.stikstore.app", label: "StikStore" },
];
const languages = sortedLanguages.map(([value, label]) => ({ value, label }));
const translationsUrl = "https://github.com/nab138/iloader?tab=readme-ov-file#translating";
const logNames = ["Unknown", "Trace", "Debug", "Info", "Warn", "Error"];
const logName = (level: number) => logNames[level] ?? logNames[0];

function Logs() {
  const level = signal("3");
  const entries = computed(() => logsOpen() ? logs().filter((entry) => entry.level >= Number(level())) : []);
  const levels = () => ["debug", "info", "warn", "error"].map((name, index) => ({
    label: t(`settings.${name}`), value: String(index + 2),
  }));

  async function copyLogs() {
    const lines = entries().map((entry) =>
      `[${entry.timestamp}] [${logName(entry.level)}] ${entry.target ? `<${entry.target}> ` : ""}${entry.message}`);
    try {
      await copy(["```", ...lines, "```"].join("\n"));
      notify(t("common.copied_success"), "success");
    } catch (error) {
      report(t("common.copy_to_clipboard"), error);
    }
  }

  return (
    <Modal open={logsOpen()} title={t("settings.logs")} onClose={() => logsOpen.set(false)}>
      <View class="gap-3">
        <Dropdown label={t("settings.log_level")} value={level()} options={levels()} onChange={level.set} />
        <If when={entries().length} else={<Hint text={t("settings.no_logs_yet")} />}>
          <List each={entries()} estimatedItemSize={36} class="h-64" contentClass="gap-2"
            initialScrollAtEnd maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 24, animated: !reduceMotion() }}>
            {(entry) => (
              <Text class="font-mono text-xs text-foreground">
                <Text class="text-muted-foreground">{`[${entry().timestamp}] `}</Text>
                <Text classList={{
                  "text-muted-foreground": entry().level <= 2,
                  "font-semibold": entry().level === 4,
                  "text-destructive": entry().level >= 5,
                }}>{`[${logName(entry().level).toUpperCase()}] `}</Text>
                <Text class="text-muted-foreground">{entry().target ? `${entry().target} ` : ""}</Text>
                {entry().message}
              </Text>
            )}
          </List>
        </If>
        <Action label={t("common.copy_to_clipboard")} variant="outline" disabled={!entries().length} onPress={copyLogs} />
      </View>
    </Modal>
  );
}

function ServerChoice() {
  const isPreset = (value: string) => presets.some(preset => preset.value === value);
  const draft = signal<string | null>(null);
  const server = () => draft() ?? pref<string>("anisetteServer3-1", presets[0].value);
  const custom = () => !isPreset(server());
  const lastCustom = signal(custom() ? server() : "");
  let revision = 0;
  let focusOnOpen = false;

  async function save(value: string) {
    // Keep typing responsive without using an unsaved hostname for sign-in.
    const current = ++revision;
    draft.set(value);
    try {
      await setPref("anisetteServer3-1", value);
      if (value && !isPreset(value)) lastCustom.set(value);
    } catch (error) {
      if (current === revision) report(t("settings.save_failed"), error);
    } finally {
      if (current === revision) draft.set(null);
    }
  }
  function select(value: string) {
    focusOnOpen = !custom() && value === "custom";
    if (!reduceMotion() && custom() !== (value === "custom")) LayoutAnimation.easeInEaseOut();
    void save(value === "custom" ? lastCustom() || "ani.yourserver.com" : value);
  }

  return (
    <View class="gap-2">
      <Dropdown label={t("settings.anisette_server")} value={custom() ? "custom" : server()}
        options={[...presets, { label: t("settings.custom_anisette"), value: "custom" }]} onChange={select} />
      <If when={custom()}>
        <Field label={t("settings.custom_anisette_placeholder")} value={server()} onChange={save}
          inputRef={(input) => {
            if (!focusOnOpen) return;
            focusOnOpen = false;
            queueMicrotask(() => {
              if (!custom()) return;
              input.focus();
              if (server() === "ani.yourserver.com") input.setSelection(0, server().length);
            });
          }}
          placeholder="ani.yourserver.com" />
      </If>
      <If when={!custom() && lastCustom() && lastCustom() !== "ani.yourserver.com"}>
        <Hint text={t("settings.previous_server", { address: lastCustom() })} />
      </If>
      <Action label={t(custom() ? "settings.back_preset_servers" : "settings.use_custom_anisette")}
        variant="ghost" size="sm" onPress={() => select(custom() ? presets[0].value : "custom")} />
    </View>
  );
}

/** App preferences and actions affecting local account or device state. */
export function Settings() {
  const pending = signal<"reset" | "delete" | "keyring" | null>(null);
  const override = () => pref<boolean>("overrideKeyring", false);

  async function toggleKeyring(force: boolean) {
    if (pending() || force === override()) return;
    pending.set("keyring");
    try {
      await setPref("overrideKeyring", force);
    } catch (error) {
      report(t("settings.save_failed"), error);
    } finally {
      pending.set(null);
    }
  }

  async function resetAnisette() {
    if (pending() || !await confirm(t("settings.reset_anisette_title"), t("settings.reset_anisette_message"))) return;
    pending.set("reset");
    try {
      const changed = await invoke<boolean>("reset_anisette_state");
      notify(t(changed ? "settings.anisette_state_reset_success" : "settings.anisette_state_not_found"), "success");
    } catch (error) {
      report(t("settings.failed_reset_anisette_state"), error);
    } finally {
      pending.set(null);
    }
  }

  async function deletePairing() {
    if (pending() || !ensureSelectedDevice()) return;
    const device = selectedDevice();
    if (!device || !await confirm(t("settings.delete_stored_rppairing"),
      `${device.name}\n${t("settings.delete_stored_rppairing_message")}`)) return;
    if (device.udid !== selectedDevice()?.udid) return;
    pending.set("delete");
    try {
      await invoke("delete_stored_rppairing", { expectedUdid: device.udid });
      if (device.udid === selectedDevice()?.udid) {
        await invoke("set_selected_device", { device: null, expectedUdid: device.udid });
        if (device.udid === selectedDevice()?.udid) selectedDevice.set(null);
      }
      notify(t("settings.stored_rppairing_deleted_success"), "success");
    } catch (error) {
      report(t("settings.failed_delete_stored_rppairing"), error);
    } finally {
      pending.set(null);
    }
  }

  return (
    <View class="gap-4">
      <ServerChoice />
      <View class="gap-1">
        <Dropdown label={t("app.language")} options={languages} value={pref("lang", "en")}
          onChange={(value) => void setPref("lang", value).catch(error => report(t("settings.save_failed"), error))} />
        <ExternalLink label={t("settings.language_hint").replace(/<\/?translation>/g, "")}
          onPress={() => void openUrl(translationsUrl).catch((error) => report(t("app.open_github_failed"), error))} />
      </View>
      <View class="gap-2">
        <Action variant="destructive" disabled={!!pending()} onPress={resetAnisette}
          label={t(pending() === "reset" ? "settings.resetting_anisette_state" : "settings.reset_anisette_title")} />
        <Action variant="destructive" disabled={!!pending()} onPress={deletePairing}
          label={t(pending() === "delete" ? "settings.deleting_stored_rppairing" : "settings.delete_stored_rppairing")} />
        <Action variant="outline" label={`${t("settings.view_logs")} (${keymap.label("mod+l")})`}
          onPress={() => logsOpen.set(true)} />
      </View>
      <View class="gap-1">
        <Check label={t("settings.dont_use_keyring")} checked={override()} disabled={!!pending()} onChange={toggleKeyring} />
        <Hint text={t("settings.dont_use_keyring_message")} />
      </View>
      <DownloadCache />
      <UpdateSettings />
      <Logs />
    </View>
  );
}
