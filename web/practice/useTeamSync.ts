'use client';
// Practice pages start the team's scouting sync the way the Scout start screen does, so runs reach teammates.
import { useEffect } from 'react';
import { useTeam } from '@/lib/team-client';
import { resumeSync } from '@/scout/lib/sync';

export function useTeamSync() {
  const [t] = useTeam();
  useEffect(() => { if (t?.status === 200) void resumeSync(); }, [t]);
  return t;
}
