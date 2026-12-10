// Team role rules. No imports: shared by the API (lib/authcore.ts) and the Team screen.
// owner > admin > lead (lead scout) > member. Lead scouts run scouting (assignments, video plan) but don't
// manage the team: no join code, no removing people, no role changes.
export type Role = "owner" | "admin" | "lead" | "member";
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", lead: "Lead scout", member: "Member" };

/** Can manage the team: join code, removing people, appointing lead scouts. */
export const isAdmin = (r: Role | null | undefined) => r === "owner" || r === "admin";
/** Can run scouting: make assignments, set up match video. */
export const isLeadScout = (r: Role | null | undefined) => r === "owner" || r === "admin" || r === "lead";

/** Admins remove members and lead scouts; the owner removes anyone but themselves; nobody removes the owner. */
export function canKick(actor: Role, target: Role) {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && (target === "member" || target === "lead");
}
/**
 * Who can change whose role, and to what. The owner sets anyone but themselves to admin, lead or member;
 * admins move people between member and lead scout. The owner's role never changes here.
 */
export function canSetRole(actor: Role, target: Role, to?: Role) {
  if (target === "owner" || to === "owner") return false;
  if (actor === "owner") return true;
  if (actor === "admin") return (target === "member" || target === "lead") && (to === undefined || to === "member" || to === "lead");
  return false;
}
export const toSyncRole = (r: Role) => (r === "member" ? "scout" : "lead");
