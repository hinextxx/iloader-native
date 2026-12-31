import { appInfo, cleanup, effect, Image, keymap, platform, Scroll, signal, Text, View, windowSize } from "nsh";
import { Menu } from "nsh/desktop";
import { AppleID } from "./AppleID";
import { nativeBusy } from "./bridge";
import { Device, refreshDevices } from "./Device";
import { Installer } from "./Installer";
import { t } from "./i18n";
import logo from "./iloader.svg";
import { AppIds } from "./pages/AppIds";
import { Certificates } from "./pages/Certificates";
import { Pairing } from "./pages/Pairing";
import { Settings } from "./pages/Settings";
import { ensureLoggedIn, ensureSelectedDevice, logsOpen, selectedDevice } from "./store";
import { Action, hasOpenModal, Modal, Panel, ShortcutAction, visit, windowsHelpLinks } from "./ui";
import { UpdateNotice } from "./ui/Updates";
import { showUpdates } from "./updates";

export function Workspace() {
  const page = signal<"certificates" | "app_ids" | "pairing" | null>(null);
  const compact = () => windowSize().width < 700;
  const selected = () => {
    const device = selectedDevice();
    return device ? t("app.active_device", {name: device.name + " (" + device.version + ")"}) : t("app.select_device");
  };
  const close = () => page.set(null);
  const manage = (id: NonNullable<ReturnType<typeof page>>) => {
    if (id === "pairing" ? ensureSelectedDevice() : ensureLoggedIn()) page.set(id);
  };
  const actions = [
    { key: "mod+p", label: "app.manage_pairing_file", run: () => manage("pairing") },
    { key: "mod+r", label: "app.refresh_devices", run: refreshDevices },
    { key: "mod+shift+c", label: "app.certificates", run: () => manage("certificates") },
    { key: "mod+shift+a", label: "app.app_ids", run: () => manage("app_ids") },
  ];
  const commands = [...actions, { key: "mod+l", label: "settings.view_logs", run: () => logsOpen.set(true) }];
  const guarded = (run: () => void) => () => {
    if (!hasOpenModal() && (platform.os !== "windows" || !nativeBusy())) run();
  };
  for (const action of commands) keymap.bind(action.key, guarded(action.run));
  if (platform.os === "windows") {
    // Alt or F10 opens the menu without taking a row from smaller windows.
    Menu.setMenuBar("autoHide");
    effect(() => Menu.setApplicationMenu([
      { label: t("windows.edit"), submenu: [
        { role: "undo" }, { role: "redo" }, { type: "separator" },
        { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" },
      ] },
      { label: t("app.section_management"), submenu: commands.map(action => ({
        label: t(action.label), shortcut: action.key, onSelect: guarded(action.run),
      })) },
      { label: t("windows.help"), submenu: [
        ...windowsHelpLinks(true).map(link => ({
          label: link.label, onSelect: guarded(() => visit(link.url, "windows.open_failed")),
        })),
        { type: "separator" },
        { label: t("update.title"), onSelect: guarded(showUpdates) },
      ] },
    ]));
    cleanup(() => {
      Menu.setApplicationMenu(null);
      Menu.setMenuBar("shown");
    });
  }
  return (
    <View class="flex-1 bg-background">
      <View class="py-3 flex-row items-center gap-3 border-b border-border"
        classList={{ "px-3": compact(), "px-5": !compact() }}>
        <View class="w-10 h-10 shrink-0 rounded-lg bg-foreground dark:bg-card">
          <Image src={logo} class="w-10 h-10" accessibilityLabel={t("app.logo_alt")} />
        </View>
        <View class="flex-1 min-w-0">
          <View class="flex-row flex-wrap items-center gap-x-2">
            <Text role="header" class="text-xl font-bold text-foreground">iloader-native</Text>
            <Text testID="header-version" class="text-xs text-muted-foreground max-w-full">{t("version") + " " + appInfo().version}</Text>
          </View>
          <View class="flex-row flex-wrap gap-x-3">
            <Text class="text-xs text-muted-foreground max-w-full">{t("subtitle")}</Text>
            <UpdateNotice />
          </View>
        </View>
        <View class="flex-row items-center gap-2 shrink-0">
          <Action variant="ghost" size="sm" label={t("app.donate")} onPress={() => visit("https://github.com/sponsors/nab138")} />
          <Action variant="outline" size="sm" label={t("app.github")} onPress={() => visit("https://github.com/nab138/iloader")} />
        </View>
      </View>
      <Scroll class="flex-1" contentClass={compact() ? "p-3" : "p-5"}>
        <View class="gap-5" style={{flexDirection: compact() ? "column" : "row", alignItems: "flex-start"}}>
          <View class="gap-5" style={{width: compact() ? "100%" : "36%"}}>
            <Panel title={t("app.section_account")}><AppleID /></Panel>
            <Panel title={t("app.section_management")}>
              <View class="gap-2">
                <Each of={actions} key={action => action.key}>
                  {action => <ShortcutAction onPress={action().run}
                    label={t(action().label)} shortcut={keymap.label(action().key)} />}
                </Each>
              </View>
            </Panel>
          </View>
          <View class="gap-5" style={compact() ? {width: "100%"} : {flex: 1, minWidth: 0}}>
            <Panel title={t("app.devices")} hint={selected()}><Device /></Panel>
            <Panel title={t("app.installers")} hint={t("app.choose_build")}><Installer /></Panel>
            <Panel title={t("app.settings")}><Settings /></Panel>
          </View>
        </View>
      </Scroll>
      <Modal open={page() !== null} title={page() ? t(page() + ".manage") : ""} onClose={close} width={560}>
        <If when={page() === "pairing"}><Pairing /></If>
        <If when={page() === "certificates"}><Certificates /></If>
        <If when={page() === "app_ids"}><AppIds /></If>
      </Modal>
    </View>
  );
}
