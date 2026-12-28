type AuthStage = "password" | "identity" | "profile" | "session-cleanup" | "cookie-write";
type AuthFailure = {
  code?: string;
  status?: number;
  reason?:
    | "trainer-profiles-select-denied"
    | "public-schema-access-denied"
    | "row-security-policy-error"
    | "insufficient-privilege"
    | "no-visible-row";
};

export function logAuthFailure(
  stage: AuthStage,
  outcome: string,
  failure?: AuthFailure,
) {
  const { code, status, reason } = failure ?? {};
  const codeField = code && /^(?:[0-9A-Z]{5}|PGRST\d{3}|[a-z][a-z_]{0,63})$/.test(code)
    ? ` code=${code}`
    : "";
  const statusField = typeof status === "number" ? ` status=${status}` : "";
  const reasonField = reason ? ` reason=${reason}` : "";
  console.warn(`[gym-manager/auth] stage=${stage} outcome=${outcome}${codeField}${statusField}${reasonField}`);
}
