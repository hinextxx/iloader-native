import { batch, cleanup, effect, type InputRef, LayoutAnimation, reduceMotion, signal, Text, View } from "nsh";
import { invoke, listen, type AppError } from "./bridge";
import { t } from "./i18n";
import { loggedInAs, loginSettingsPending, noKeyringAvailable, pref } from "./store";
import { Action, Busy, Check, Field, Hint, Modal, notify, report } from "./ui";

interface Certificate {
  name: string | null;
  certificateId: string | null;
  machineName: string | null;
  serialNumber: string | null;
}

const fieldLabel = (key: string) => t(key).replace(/(?:\.\.\.|…)$/, "");

function animateDisclosure() {
  if (!reduceMotion()) LayoutAnimation.easeInEaseOut();
}

/** Both sign-in paths can request a verification code from the same native session. */
function Verification() {
  const open = signal(false);
  const code = signal("");
  const invalid = signal(false);
  let codeInput: InputRef | undefined;

  function reset() {
    batch(() => {
      open.set(false);
      code.set("");
      invalid.set(false);
    });
  }
  cleanup(listen("2fa-required", () => {
    reset();
    open.set(true);
  }));
  cleanup(listen("2fa-closed", reset));

  function answer(value: string | null) {
    if (!open()) return;
    if (value !== null && value.length !== 6) {
      invalid.set(true);
      codeInput?.focus();
      return;
    }
    reset();
    void invoke("2fa_response", { code: value }).catch((error) => report(t("apple_id.login_failed"), error));
  }

  return (
    <Modal locked title={t("apple_id.two_factor_title")} open={open()} onClose={() => answer(null)}>
      <Hint text={t("apple_id.two_factor_prompt")} />
      <Field
        label={fieldLabel("apple_id.verification_placeholder")}
        inputRef={(input) => { codeInput = input; }}
        value={code()}
        onChange={(value) => {
          code.set(value);
          invalid.set(false);
        }}
        onSubmit={() => answer(code())}
      />
      <If when={invalid()}>
        <Text class="text-sm text-destructive">{t("apple_id.valid_6digit")}</Text>
      </If>
      <View class="flex-row justify-end gap-2">
        <Action label={t("apple_id.submit")} onPress={() => answer(code())} />
      </View>
    </Modal>
  );
}

/** The certificate prompt may be raised while an installation is in progress. */
function CertificateLimit() {
  const certificates = signal<Certificate[] | null>(null);
  const expanded = signal(false);
  const selected = signal<string[]>([]);
  function close() {
    certificates.set(null);
    expanded.set(false);
    selected.set([]);
  }
  cleanup(listen<Certificate[]>("max-certs-reached", (list) => {
    batch(() => {
      expanded.set(false);
      selected.set(list.flatMap((item) => item.serialNumber ? [item.serialNumber] : []));
      certificates.set(list);
    });
  }));
  // The native request can time out while the user is still deciding.
  cleanup(listen("max-certs-closed", close));

  function answer(serials: string[] | null) {
    if (!certificates()) return;
    close();
    void invoke("max_certs_response", { certs: serials?.length ? serials : null })
      .catch((error) => report(t("apple_id.max_certs_title"), error));
  }
  function toggle(serial: string | null, checked: boolean) {
    if (!serial) return;
    selected.update((values) => checked ? [...values, serial] : values.filter((value) => value !== serial));
  }

  return (
    <Modal locked title={t("apple_id.max_certs_title")} open={certificates() !== null} onClose={() => answer(null)}>
      <Hint text={t("apple_id.max_certs_desc")} />
      <Action
        label={t(expanded() ? "apple_id.hide_certificate_list" : "apple_id.choose_what_to_revoke")}
        variant="outline"
        onPress={() => {
          animateDisclosure();
          expanded.update((value) => !value);
        }}
      />
      <If when={expanded()}>
        <Each of={certificates() ?? []} key={(cert) => cert.certificateId || cert.serialNumber || JSON.stringify(cert)}>
          {(certificate) => (
            <Check
              label={[certificate().name, certificate().machineName].filter(Boolean).join(" - ") || certificate().serialNumber || certificate().certificateId || "—"}
              checked={selected().includes(certificate().serialNumber ?? "")}
              disabled={!certificate().serialNumber}
              onChange={(checked) => toggle(certificate().serialNumber, checked)}
            />
          )}
        </Each>
      </If>
      <View class="flex-row justify-end gap-2">
        <Action label={t("common.cancel")} variant="outline" onPress={() => answer(null)} />
        <Action label={t("apple_id.continue")} variant="destructive" onPress={() => answer(selected())} />
      </View>
    </Modal>
  );
}

const messages = {
  login_new: ["logging_in", "logged_in_success", "login_failed"],
  login_stored: ["logging_in", "logged_in_success", "login_failed"],
  invalidate_account: ["signing_out", "signed_out_success", "sign_out_failed"],
  delete_account: ["deleting", "deleted_success", "deletion_failed"],
};

export function AppleID() {
  const accounts = signal<string[]>([]);
  const pending = signal<string | null>(null);
  const adding = signal(false);
  const email = signal("");
  const password = signal("");
  const save = signal(false);
  const incomplete = signal(false);
  const busy = () => pending() !== null;
  const signInBlocked = () => busy() || loginSettingsPending();
  const server = () => pref("anisetteServer3-1", "mac-ani.jkcoxson.com");
  let emailInput: InputRef | undefined;
  let passwordInput: InputRef | undefined;
  let mounted = true;
  let revision = 0;

  async function refresh() {
    const current = ++revision;
    const [logged, stored] = await Promise.allSettled([
      invoke<string | null>("logged_in_as"),
      invoke<string[]>("stored_ids"),
    ]);
    if (!mounted || current !== revision) return;
    batch(() => {
      if (logged.status === "fulfilled") loggedInAs.set(logged.value);
      if (stored.status === "fulfilled") accounts.set(stored.value ?? []);
    });
    if (logged.status === "rejected") throw logged.reason;
    if (stored.status === "rejected") throw stored.reason;
  }
  effect(() => {
    void refresh().catch((error) => {
      if (mounted) report(t("apple_id.refresh_failed"), error);
    });
  });
  cleanup(() => { mounted = false; });

  function clearForm() {
    adding.set(false);
    email.set("");
    password.set("");
    save.set(false);
    incomplete.set(false);
  }

  async function run(command: keyof typeof messages, args?: Record<string, unknown>) {
    if (busy()) return;
    if ((command === "login_new" || command === "login_stored") && loginSettingsPending()) return;
    const [waiting, success, failure] = messages[command];
    let reported = false;
    pending.set(waiting);
    try {
      await invoke(command, args);
      if (!mounted) return;
      if (command !== "delete_account") clearForm();
      notify(t(`apple_id.${success}`), "success");
    } catch (error) {
      const type = (error as AppError)?.type;
      if (!mounted || type === "canceled") return;
      reported = true;
      if (command === "login_new" && type === "credentials_not_saved") {
        clearForm();
        report(t("apple_id.credentials_not_saved"), error);
      } else {
        report(t(`apple_id.${failure}`), error);
      }
    } finally {
      // A keychain failure can happen after the session has already changed.
      if (mounted) {
        try {
          await refresh();
        } catch (error) {
          // A damaged account index can fail both the save and this refresh.
          // Preserve the original, more specific error in that case.
          if (mounted && !reported) report(t("apple_id.refresh_failed"), error);
        }
        if (mounted) pending.set(null);
      }
    }
  }
  function signIn() {
    if (busy()) return;
    if (!email() || !password()) {
      incomplete.set(true);
      (!email() ? emailInput : passwordInput)?.focus();
      return;
    }
    incomplete.set(false);
    void run("login_new", {
      email: email(),
      password: password(),
      saveCredentials: save() && !noKeyringAvailable(),
      anisetteServer: server(),
    });
  }

  return (
    <View class="gap-3">
      <Text class="font-semibold text-foreground" role="header">{t("apple_id.title")}</Text>
      <If when={loggedInAs()}>
        <View class="gap-1">
          <Hint text={t("apple_id.logged_in_as")} />
          <View selectable><Text class="text-sm font-medium text-foreground">{loggedInAs()}</Text></View>
          <Action label={t("apple_id.sign_out")} variant="outline" disabled={busy()} onPress={() => run("invalidate_account")} />
        </View>
      </If>
      <If when={accounts().length > 0}>
        <View class="gap-2">
          <Hint text={t("apple_id.saved_logins")} />
          <Each of={accounts()} key={(id) => id}>
            {(id) => (
              <View class="gap-1">
                <View selectable><Text class="text-sm text-foreground">{id()}</Text></View>
                <View class="flex-row flex-wrap gap-2">
                  <If when={!loggedInAs()}>
                    <Action
                      label={t("apple_id.sign_in")} size="sm" disabled={signInBlocked()}
                      onPress={() => run("login_stored", { email: id(), anisetteServer: server() })}
                    />
                  </If>
                  <Action
                    label={t("common.delete")} variant="destructive" size="sm" disabled={busy()}
                    onPress={() => run("delete_account", { email: id() })}
                  />
                </View>
              </View>
            )}
          </Each>
          <If when={!adding()}>
            <Action
              label={t("apple_id.add_account")} variant="outline" disabled={busy()}
              onPress={() => {
                animateDisclosure();
                adding.set(true);
              }}
            />
          </If>
        </View>
      </If>
      <If when={adding() || (!loggedInAs() && !accounts().length)}>
        <View class="gap-2">
          <If when={accounts().length > 0}><Hint text={t("apple_id.new_login")} /></If>
          <Field
            label={fieldLabel("apple_id.email_placeholder")} value={email()} onChange={email.set}
            inputRef={(input) => { emailInput = input; }}
            disabled={busy()} onSubmit={() => passwordInput?.focus()}
          />
          <Field
            label={fieldLabel("apple_id.password_placeholder")} value={password()} onChange={password.set}
            inputRef={(input) => { passwordInput = input; }}
            secure disabled={busy()} onSubmit={signIn}
          />
          <If when={incomplete() && (!email() || !password())}>
            <Text class="text-sm text-destructive">{t("apple_id.enter_email_password")}</Text>
          </If>
          <If when={noKeyringAvailable()} else={
            <Check label={t("apple_id.save_credentials")} checked={save()} onChange={save.set} disabled={busy()} />
          }>
            <Hint text={t("apple_id.no_keyring_available")} />
          </If>
          <Action label={t("apple_id.login")} disabled={signInBlocked()} onPress={signIn} />
          <If when={adding() && accounts().length > 0}>
            <Action
              label={t("common.cancel")} variant="outline" disabled={busy()}
              onPress={() => {
                animateDisclosure();
                clearForm();
              }}
            />
          </If>
        </View>
      </If>
      <If when={pending()}>
        <View class="flex-row items-center gap-2">
          <Busy />
          <Hint text={t(`apple_id.${pending()}`)} />
        </View>
      </If>
      <Verification />
      <CertificateLimit />
    </View>
  );
}
