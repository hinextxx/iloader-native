import { effect, type InputRef, type JSX, platform, signal, Text, View } from "nsh";
import { Button, buttonLabel, type ButtonVariant } from "shadcn-nsh/button";
import { Checkbox } from "shadcn-nsh/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "shadcn-nsh/dialog";
import { Input } from "shadcn-nsh/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "shadcn-nsh/select";
import { Spinner } from "shadcn-nsh/spinner";
import { toast, Toaster } from "shadcn-nsh/toast";
import { tooltipBubble } from "shadcn-nsh/tooltip";
import { colors, selectTheme } from "shadcn-nsh/theme";
import nativeTheme from "shadcn-nsh/themes/native";
import { type AppError, copy, openUrl } from "../bridge";
import { getErrorSuggestions, isErrorVariant, parseLinkToken } from "../errors";
import { t, translate } from "../i18n";
import { pref } from "../store";

selectTheme(nativeTheme());

type ActionProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  size?: "sm" | "default";
  selected?: boolean;
};

export function Action(props: ActionProps) {
  const size = () => props.size === "sm" ? "sm" : "md";
  return (
    <Button
      accessibilityLabel={props.label} accessibilityState={{selected: props.selected}}
      tooltip={props.selected !== undefined ? tooltipBubble(props.label) : undefined}
      variant={props.variant ?? "default"} size={size()}
      disabled={props.disabled} onPress={() => props.onPress()}
    >
      <Text class="shrink min-w-0 text-center" style={[buttonLabel({size}),
        props.selected !== undefined ? {numberOfLines: 1, textOverflow: "ellipsis-middle"} : null]}>
        {props.label}
      </Text>
    </Button>
  );
}

export function ShortcutAction(props: { label: string; shortcut: string; onPress: () => void }) {
  return (
    <Button variant="outline" accessibilityLabel={props.label} accessibilityDescription={props.shortcut}
      onPress={() => props.onPress()}>
      <Text class="flex-1 min-w-0" style={buttonLabel()}>{props.label}</Text>
      <Text class="text-xs text-muted-foreground shrink-0">{props.shortcut}</Text>
    </Button>
  );
}

export function ExternalLink(props: { label: string; onPress: () => void }) {
  return <Text role="link" focusable class="text-xs text-primary hover:underline focus-visible:underline"
    onPress={() => props.onPress()}>{props.label}</Text>;
}

export function Field(props: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string;
  secure?: boolean; onSubmit?: () => void; disabled?: boolean; inputRef?: (input: InputRef) => void;
}) {
  return (
    <View class="gap-1">
      <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      <Input ref={(input) => props.inputRef?.(input)} accessibilityLabel={props.label}
        masked={props.secure} value={props.value} placeholder={props.placeholder}
        autoCapitalize="none" autoCorrect={false} disabled={props.disabled}
        onValueChange={(value) => props.onChange(value)} onSubmit={() => props.onSubmit?.()} />
    </View>
  );
}

export function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <Checkbox checked={props.checked} disabled={props.disabled} accessibilityLabel={props.label}
    onCheckedChange={(checked) => props.onChange(checked)}>{props.label}</Checkbox>;
}

export function Dropdown(props: {
  label: string; value: string; options: {label: string; value: string}[]; onChange: (v: string) => void;
}) {
  return (
    <View class="gap-1">
      <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      <Select value={props.value} onValueChange={value => { if (value !== null) props.onChange(value); }}>
        <SelectTrigger accessibilityLabel={props.label} class="w-full" />
        <SelectContent>
          <Each of={props.options} key={option => option.value}>
            {option => <SelectItem value={option().value}>{option().label}</SelectItem>}
          </Each>
        </SelectContent>
      </Select>
    </View>
  );
}

export function Hint(props: { text: string }) {
  return <Text class="text-xs text-muted-foreground">{props.text}</Text>;
}

export function Busy() {
  return <Spinner size="sm" tint={colors.primary} />;
}

// Window shortcuts can still fire behind a modal. A nested dialog (e.g. a
// confirmation over a management page) must not unlock the window when it closes.
let openModals = 0;
export function hasOpenModal() {
  return openModals > 0;
}

export function Modal(props: {
  title: string; open: boolean; onClose: () => void; children?: JSX.Element;
  locked?: boolean; width?: number; hideDismiss?: boolean;
}) {
  effect(() => {
    if (!props.open) return;
    openModals++;
    return () => { openModals--; };
  });
  const dismiss = () => { if (!props.locked) props.onClose(); };
  return (
    <Dialog open={props.open} onOpenChange={open => { if (!open) dismiss(); }}>
      <DialogContent width={props.width ?? 480} closeOnEscape={!props.locked}
        closeOnBackdropPress={!props.locked} accessibilityLabel={props.title}>
        <DialogHeader action={
          <If when={!props.locked && !props.hideDismiss}>
            <Action label={t("common.dismiss")} variant="ghost" size="sm" onPress={dismiss} />
          </If>
        }>
          <DialogTitle>{props.title}</DialogTitle>
        </DialogHeader>
        {props.children}
      </DialogContent>
    </Dialog>
  );
}

export function notify(message: string, kind: "info" | "error" | "success" = "info") {
  toast[kind](message);
}

type Confirmation = {title: string; description: string; finish: (response: boolean) => void};
const confirmation = signal<Confirmation | null>(null);
export function confirm(title: string, description: string): Promise<boolean> {
  if (confirmation()) return Promise.resolve(false);
  return new Promise(finish => confirmation.set({title, description, finish}));
}

export function normalizeError(error: unknown): AppError {
  const e = error as Partial<AppError> | null;
  return { type: e?.type ?? "misc", message: e?.message ?? String(error) };
}

const issue = signal<{title: string; error: AppError} | null>(null);
export function report(message: string, error: unknown) {
  issue.set({title: message, error: normalizeError(error)});
}

function suggestions(error: AppError) {
  const os = platform.os === "macos" ? "mac" : platform.os === "windows" ? "windows" : "linux";
  // The dedicated Apple links replace only the Windows driver advice.
  // Keep the translated connection and trust steps without the old uninstall instruction.
  const type = os === "windows" && error.type === "usbmuxd" ? "device_coms" : error.type;
  return getErrorSuggestions(translate, isErrorVariant(type) ? type : "misc", os,
    pref("anisetteServer3-1", "mac-ani.jkcoxson.com"));
}

export function visit(url: string, failureKey = "app.open_github_failed") {
  void openUrl(url).catch(e => report(t(failureKey), e));
}

// The iTunes URL is the one in nab138/iloader's Windows prerequisites.
export function windowsHelpLinks(troubleshoot = false) {
  const links = [
    { label: t("windows.itunes"), url: "https://apple.co/ms" },
    { label: t("windows.devices"), url: "https://apps.microsoft.com/detail/9np83lwlpz9k" },
  ];
  if (troubleshoot) {
    const lang = pref<string>("lang", "en");
    const regions: Record<string, string> = {
      zh_cn: "zh-cn", zh_tw: "zh-tw", zh_hk: "zh-hk", ja: "ja-jp",
      es: "es-es", de: "de-de", de_ch: "de-ch", fr: "fr-fr",
    };
    const region = regions[lang] ?? "en-us";
    links.push({ label: t("windows.service_guide"), url: "https://support.apple.com/" + region + "/102347" });
  }
  return links;
}

export function WindowsDeviceHelp(props: { troubleshoot?: boolean }) {
  return (
    <View class="gap-1">
      <Hint text={t(props.troubleshoot ? "windows.service" : "windows.connect")} />
      <View class="flex-row flex-wrap gap-x-3 gap-y-1">
        <Each of={windowsHelpLinks(props.troubleshoot)} key={item => item.url}>
          {link => <ExternalLink label={link().label} onPress={() => visit(link().url, "windows.open_failed")} />}
        </Each>
      </View>
    </View>
  );
}

function HelpLine(props: { text: string }) {
  const parts = () => props.text.split(/(\(\(link:[^)]+\)\))/g).filter(Boolean);
  return (
    <View class="flex-row flex-wrap gap-1">
      <Each of={parts()}>
        {(part) => (
          <If when={parseLinkToken(part())} else={<Text class="max-w-full shrink min-w-0 text-sm text-foreground">{part()}</Text>}>
            {link => <ExternalLink label={link().text} onPress={() => visit(link().url)} />}
          </If>
        )}
      </Each>
    </View>
  );
}

export function ErrorDetails(props: {error: AppError; operation?: boolean}) {
  const expanded = signal(false);
  const full = () => props.error.message.trim();
  const short = () => full().split("\n").filter(line => line.includes("●")).pop()?.replace(/●\s*/, "").trim();
  const windowsUsb = () => platform.os === "windows" && props.error.type === "usbmuxd";
  const tips = () => suggestions(props.error);
  const support = () => t("error.support_message")
    .replace(/<discord>(.*?)<\/discord>/g, "((link:https://discord.gg/EA6yVgydBz:$1))")
    .replace(/<github>(.*?)<\/github>/g, "((link:https://github.com/nab138/iloader/issues:$1))");
  async function copyError() {
    try {
      await copy(["```", full(), "```"].join("\n"));
      notify(t("common.copied_success"), "success");
    } catch { notify(t("common.copy_to_clipboard"), "error"); }
  }
  return (
    <View class="gap-3">
      <View selectable><Text class="text-sm text-destructive">{expanded() ? full() : short() || full()}</Text></View>
      <If when={short() && short() !== full()}>
        <Action label={t("common.more_details")} variant="outline" onPress={() => expanded.set(!expanded())} />
      </If>
      <If when={windowsUsb()}><WindowsDeviceHelp troubleshoot /></If>
      <If when={tips().length > 0}>
        <Text class="font-semibold text-foreground">{t("error.suggestions_heading")}</Text>
        <Each of={tips()}>{tip => <HelpLine text={tip()} />}</Each>
      </If>
      <If when={props.error.type !== "underage"}><HelpLine text={support()} /></If>
      <Action label={t(props.operation ? "operation.copy_error_clipboard" : "common.copy_to_clipboard")} onPress={copyError} />
    </View>
  );
}

export function Feedback() {
  function respond(answer: boolean) {
    const request = confirmation();
    confirmation.set(null);
    request?.finish(answer);
  }
  return (
    <>
      <Toaster />
      <Modal title={confirmation()?.title ?? ""} open={!!confirmation()} hideDismiss onClose={() => respond(false)}>
        <Text class="text-sm text-foreground">{confirmation()?.description ?? ""}</Text>
        <View class="flex-row gap-2 justify-end">
          <Action label={t("dialog.cancel")} variant="outline" onPress={() => respond(false)} />
          <Action label={t("dialog.confirm")} onPress={() => respond(true)} />
        </View>
      </Modal>
      <Modal title={t("error.title", {msg: issue()?.title ?? ""})} open={!!issue()} onClose={() => issue.set(null)}>
        <If when={issue()}>{current => <ErrorDetails error={current().error} />}</If>
      </Modal>
    </>
  );
}

export function Panel(props: { title: string; hint?: string; children: JSX.Element }) {
  return (
    <View class="gap-2 min-w-0">
      <View class="flex-row items-center justify-between gap-2">
        <Text role="header" class="text-sm font-semibold text-foreground">{props.title}</Text>
        <If when={props.hint}>
          {hint => <Text class="text-xs text-muted-foreground min-w-0 shrink"
            style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }}
            accessibilityLabel={hint()} tooltip={tooltipBubble(hint())}>{hint()}</Text>}
        </If>
      </View>
      <View class="gap-3 p-3 rounded-(--radius) border border-border bg-card">{props.children}</View>
    </View>
  );
}
