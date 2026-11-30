/** What a person sees when they try to log in to an account an administrator has rejected or suspended. */
export function inactiveMessage(status: "SUSPENDED" | "REJECTED", note?: string | null) {
  const base = status === "REJECTED" ? "Your application was not approved." : "Your account has been suspended.";
  const reason = note?.trim();
  return reason ? `${base} Reason: ${reason}` : base;
}
