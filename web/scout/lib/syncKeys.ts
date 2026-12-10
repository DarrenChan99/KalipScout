// Pure sync helpers (no browser APIs) so node --test can cover them.
import { toSyncRole, type Role as TeamRole } from '../../lib/roles.ts';

export type Cached = { teamId: string; team: string; role: 'scout' | 'lead'; me: string };
type T = { status: number; team: { id: string; name: string } | null; me: { name: string; role: TeamRole } | null };

/** Offline queue per team, so a shared device never sends one team's queue into another. Sign-in off: one device-wide queue. */
export const pendingKey = (teamId: string | null) => (teamId ? `kalipscout:pending:${teamId}` : 'kalipscout:pending');

/** Team, role and name for this page load. Offline (status 0) reuses the last known answer; unknown = least privilege. */
export function resolveTeam(t: T, cached: Cached | null): Omit<Cached, 'teamId'> & { teamId: string | null; cache: Cached | null } {
  if (t.status === 0)
    return cached ? { ...cached, cache: cached } : { teamId: null, team: '', role: 'scout', me: '', cache: null };
  if (t.team && t.me) {
    const c: Cached = { teamId: t.team.id, team: t.team.name, role: toSyncRole(t.me.role), me: t.me.name };
    return { ...c, cache: c };
  }
  return { teamId: null, team: t.team?.name ?? '', role: 'lead', me: '', cache: null }; // sign-in off
}
