// Team role rules. No imports: shared by the API (lib/authcore.ts) and the Team screen.
export type Role = "owner" | "admin" | "member";

/** Admins kick members; the owner kicks anyone but themselves; nobody kicks the owner. */
export function canKick(actor: Role, target: Role) {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && target === "member";
}
/** Only the owner promotes/demotes, and the owner's own role never changes here. */
export const canSetRole = (actor: Role, target: Role) => actor === "owner" && target !== "owner";
export const toSyncRole = (r: Role) => (r === "member" ? "scout" : "lead");
