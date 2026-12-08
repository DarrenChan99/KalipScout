import { existsSync } from "node:fs";
import path from "node:path";

// Video plays only where the files are: the scouting laptop sets KSCOUT_ROOT to the repo root.
export function videoFile(event: string, match: string): string | null {
  const root = process.env.KSCOUT_ROOT;
  if (!root || /[/\\]|\.\./.test(event + match)) return null; // no path traversal
  const f = path.join(root, "data", "matches", event, `${match}.mp4`);
  return existsSync(f) ? f : null;
}

export const videoUrl = (event: string, match: string) =>
  videoFile(event, match) ? `/api/video/${encodeURIComponent(event)}/${encodeURIComponent(match)}` : null;
