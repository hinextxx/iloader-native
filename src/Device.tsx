import { batch, cleanup, effect, platform, signal, Text, View } from "nsh";
import { invoke, type AppError } from "./bridge";
import { t } from "./i18n";
import { selectedDevice, type DeviceInfo } from "./store";
import { Action, Busy, Hint, Modal, notify, report, WindowsDeviceHelp } from "./ui";

type DeviceResult = { Ok: DeviceInfo } | { Err: AppError };

// The management shortcut and both refresh buttons share the active pane's request.
let refresh: (() => void) | undefined;
export function refreshDevices() {
  refresh?.();
}

export function Device() {
  const devices = signal<DeviceInfo[]>([]);
  const loading = signal(false);
  const pairing = signal<DeviceInfo | null>(null);
  const showPairing = signal(false);
  const canceling = signal(false);
  const blocked = () => loading() || !!pairing();
  const active = (device: DeviceInfo) => {
    const selected = selectedDevice();
    return selected?.id === device.id && selected.udid === device.udid;
  };
  let mounted = true;
  let request = 0;
  let timer: number | undefined;

  function finishPairing() {
    clearTimeout(timer);
    batch(() => {
      showPairing.set(false);
      pairing.set(null);
      canceling.set(false);
    });
  }

  async function cancelPairing() {
    if (!pairing() || canceling()) return;
    const current = ++request;
    canceling.set(true);
    try {
      // Keep selection blocked until native cancellation returns. The device
      // may have finished pairing just before the user pressed Cancel.
      const actual = await invoke<DeviceInfo | null>("cancel_pairing");
      if (request === current) selectedDevice.set(actual);
    } catch (error) {
      if (request === current) {
        selectedDevice.set(null);
        report(t("device.failed_select"), error);
      }
    } finally {
      if (request === current) finishPairing();
    }
  }

  async function select(device: DeviceInfo | null) {
    const current = ++request;
    const expectedUdid = device === null ? selectedDevice()?.udid : undefined;
    pairing.set(device);
    if (device) {
      timer = setTimeout(() => {
        if (request === current) showPairing.set(true);
      }, 100);
    } else {
      selectedDevice.set(null);
    }
    try {
      await invoke("set_selected_device", { device, expectedUdid });
      if (request === current) selectedDevice.set(device);
    } catch (error) {
      if (request === current && (error as AppError)?.type !== "canceled") {
        report(t("device.failed_select"), error);
      }
    } finally {
      if (request === current) finishPairing();
    }
  }

  async function loadDevices() {
    if (!mounted || blocked()) return;
    loading.set(true);
    try {
      const results = await invoke<DeviceResult[]>("list_devices");
      if (!mounted) return;
      const found: DeviceInfo[] = [];
      for (const result of results) {
        if ("Ok" in result) found.push(result.Ok);
        else report(t("device.unable_load_devices_prefix"), result.Err);
      }
      devices.set(found);
      if (selectedDevice() && !found.some(active)) await select(null);
      if (!mounted) return;

      const paired = await Promise.all(found.map((device) =>
        invoke<boolean>("has_stored_rppairing", { device })
      )).catch(() => []);
      if (!mounted) return;
      const first = found.find((_, index) => paired[index]);
      if (first) void select(first);
      const status = found.length === 0 ? "no_devices_found" : found.length === 1 ? "found_device" : "found_devices";
      notify(t(`device.${status}`), "success");
    } catch (error) {
      if (!mounted) return;
      devices.set([]);
      await select(null);
      if (mounted) report(t("device.unable_load_devices_prefix"), error);
    } finally {
      if (mounted) loading.set(false);
    }
  }

  refresh = loadDevices;
  effect(() => queueMicrotask(loadDevices));
  cleanup(() => {
    mounted = false;
    request++;
    clearTimeout(timer);
    if (refresh === loadDevices) refresh = undefined;
    if (pairing() && !canceling()) void invoke("cancel_pairing").catch(() => {});
  });

  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2">
        <Text role="header" class="flex-1 font-semibold text-foreground">{t("device.title")}</Text>
        <Action label={t("common.refresh")} variant="outline" size="sm" disabled={blocked()} onPress={refreshDevices} />
      </View>
      <If when={loading()} else={
        <If when={!devices().length}>
          <Hint text={t("device.no_devices_found_period")} />
          <If when={platform.os === "windows"}><WindowsDeviceHelp /></If>
        </If>
      }>
        <View class="flex-row items-center gap-2">
          <Busy />
          <Hint text={t("device.loading_devices")} />
        </View>
      </If>
      <Each of={devices()} key={(device) => device.id}>
        {(device) => (
          <Action
            label={`${device().name} · ${device().connectionType}${active(device()) ? " · " + t("device.selected") : ""}`}
            selected={active(device())}
            variant={active(device()) ? "secondary" : "outline"}
            disabled={blocked()}
            onPress={() => { if (!blocked()) void select(device()); }}
          />
        )}
      </Each>
      <Modal
        open={showPairing()}
        locked={canceling()}
        title={t("device.pairing_in_progress_header", { device: pairing()?.name ?? "" })}
        onClose={cancelPairing}
      >
        <Busy />
        <Hint text={t("device.pairing_in_progress_hint")} />
        <Action label={t("device.pairing_cancel")} variant="outline" disabled={canceling()} onPress={cancelPairing} />
      </Modal>
    </View>
  );
}
