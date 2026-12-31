import { useEffect } from "react";
import { consumeEndpointMigrationNotice } from "@/lib/app-store";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { PUBLIC_HTTPS } from "@/lib/site-config";

/**
 * One-shot toast surfaced after the app store silently normalizes a stored API
 * endpoint (e.g. upgrading a legacy ai.shuogpt subdomain or an http:// value)
 * to the unified production API host.
 */
export function EndpointMigrationNotice() {
  const toast = useToast();
  const { t } = useI18n();
  useEffect(() => {
    const from = consumeEndpointMigrationNotice();
    if (!from) return;
    // One-time ops note — record only, do not interrupt admin / workbench.
    toast.log(t("api.endpoint_migrated"), `${from} → ${PUBLIC_HTTPS.api}`, {
      category: "api.migration",
    });
  }, [toast, t]);
  return null;
}
