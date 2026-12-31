import { List, View } from "nsh";
import { invoke } from "../bridge";
import { t } from "../i18n";
import { loggedInAs } from "../store";
import { Action } from "../ui";
import { management, RecordRow } from "./management";

// The developer API can omit any of these fields, including a certificate's serial.
type Certificate = {
  name: string | null;
  certificateId: string | null;
  serialNumber: string | null;
  machineName: string | null;
  machineId: string | null;
};

/** Certificates belonging to the current Apple ID. Only a serial can authorize revocation. */
export function Certificates() {
  const { data, busy, change, Status, refresh } = management<Certificate[]>(loggedInAs, {
    command: "get_certificates",
    loading: "certificates.loading",
    loaded: "certificates.loaded_success",
    failed: "certificates.failed_load",
    empty: "certificates.none_found",
    missing: "app.must_be_logged_in",
  });

  function revoke(certificate: Certificate) {
    const serialNumber = certificate.serialNumber;
    if (!serialNumber) return;
    void change({
      pending: "certificates.revoking",
      success: "certificates.revoked_success",
      failure: "certificates.failed_revoke",
      reload: true,
    }, () => invoke("revoke_certificate", { serialNumber }));
  }

  return (
    <View class="gap-3">
      <Status empty={!data()?.length} />
      <List viewport="parent" each={data() ?? []} estimatedItemSize={108}
        keyExtractor={(cert) => cert.certificateId || cert.serialNumber || JSON.stringify(cert)}>
        {(cert) => (
          <RecordRow name={cert().name || cert().certificateId || "—"} details={[
            { label: "certificates.serial_number", value: cert().serialNumber || "—" },
            { label: "certificates.machine_name", value: cert().machineName || "—" },
            { label: "certificates.machine_id", value: cert().machineId || "—" },
          ]}>
            <Action variant="destructive" size="sm" label={t("certificates.revoke")}
              disabled={busy() || !cert().serialNumber} onPress={() => revoke(cert())} />
          </RecordRow>
        )}
      </List>
      <Action variant="outline" label={t("common.refresh")} onPress={refresh} disabled={busy()} />
    </View>
  );
}
