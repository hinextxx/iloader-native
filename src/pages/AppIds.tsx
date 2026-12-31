import { List, Text, View } from "nsh";
import { invoke } from "../bridge";
import { t } from "../i18n";
import { loggedInAs, pref } from "../store";
import { Action } from "../ui";
import { management, RecordRow } from "./management";

type AppId = {
  appIdId: string;
  identifier: string;
  name: string;
  expirationDate: string | null;
};

type AppIdsResponse = { appIds: AppId[]; maxQuantity: number | null; availableQuantity: number | null };

function expiration(date: string | null) {
  if (!date) return t("app_ids.never");
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString();
}

/** Apple developer identifiers, with deletion gated by the existing opt-in preference. */
export function AppIds() {
  const { data, busy, change, Status, refresh } = management<AppIdsResponse>(loggedInAs, {
    command: "list_app_ids",
    loading: "app_ids.loading",
    loaded: "app_ids.loaded_success",
    failed: "app_ids.failed_load",
    empty: "app_ids.none_found",
    missing: "app.must_be_logged_in",
  });
  const canDelete = () => pref("allowAppIdDeletion", false);
  function quota() {
    const account = data();
    if (account?.maxQuantity == null || account.availableQuantity == null) return "";
    return t("app_ids.available", { available: account.availableQuantity, max: account.maxQuantity });
  }

  function remove(app: AppId) {
    if (!canDelete() || !app.appIdId) return;
    void change({
      pending: "apple_id.deleting",
      success: "app_ids.deleted_success",
      failure: "app_ids.failed_delete",
      reload: true,
    }, () => invoke("delete_app_id", { appIdId: app.appIdId }));
  }

  return (
    <View class="gap-3">
      <If when={quota()}>
        {(text) => <Text class="text-sm text-foreground tabular-nums">{text()}</Text>}
      </If>
      <Status empty={!data()?.appIds.length} />
      <List viewport="parent" each={data()?.appIds ?? []} keyExtractor={(app) => app.appIdId} estimatedItemSize={108}>
        {(app) => (
          <RecordRow name={app().name} details={[
            { label: "app_ids.identifier", value: app().identifier },
            { label: "app_ids.id", value: app().appIdId },
            { label: "app_ids.expiration", value: expiration(app().expirationDate) },
          ]}>
            <If when={canDelete()}>
              <Action label={t("common.delete")} variant="destructive" size="sm"
                disabled={busy() || !app().appIdId} onPress={() => remove(app())} />
            </If>
          </RecordRow>
        )}
      </List>
      <Action variant="outline" label={t("common.refresh")} onPress={refresh} disabled={busy()} />
    </View>
  );
}
