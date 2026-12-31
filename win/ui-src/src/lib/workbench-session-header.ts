import { getToken } from "@/lib/api-client";
import { WORKBENCH_AUTH_HEADER } from "@/lib/lab-headers";

/** Attach the logged-in workbench session without colliding with vendor Bearer keys. */
export function workbenchSessionHeaders(): Record<string, string> {
  const token = getToken()?.trim();
  if (!token) return {};
  return { [WORKBENCH_AUTH_HEADER]: `Bearer ${token}` };
}
