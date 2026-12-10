"use client";
// /api/team from the browser: one request shared by the shell, the Team screen and scout sync.
import { useEffect, useState } from "react";
import type { Role } from "./authcore";

export type Member = { userId: string; name: string; email: string; picture: string | null; role: Role; joinedAt: string; lastSeen: string; online: boolean };
export type TeamInfo = {
  status: 200 | 401 | 403 | 0; // 0 = network error
  me: { userId: string; name: string; role: Role; email: string; picture: string | null } | null;
  team: { id: string; name: string; ftcNumber: number | null; joinCode?: string } | null;
  members: Member[];
  canCreate?: boolean;
  suggestedName?: string;
  error?: string;
};

let cached: Promise<TeamInfo> | null = null;
export function loadTeam(fresh = false): Promise<TeamInfo> {
  if (!cached || fresh)
    cached = fetch("/api/team", { cache: "no-store" })
      .then(async (r) => ({ me: null, team: null, members: [], ...(await r.json()), status: r.status }) as TeamInfo)
      .catch(() => ({ status: 0, me: null, team: null, members: [] }) as TeamInfo);
  return cached;
}

export function useTeam() {
  const [t, setT] = useState<TeamInfo | null>(null);
  useEffect(() => { let on = true; loadTeam().then((x) => on && setT(x)); return () => { on = false; }; }, []);
  return [t, async () => setT(await loadTeam(true))] as const;
}
