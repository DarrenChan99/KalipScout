import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getMatch, hasDb } from "@/lib/db";
import { isAdmin, isLead } from "@/lib/auth";
import { videoUrl } from "@/lib/video";
import { NoDb } from "@/components/ui";
import { MatchReview } from "@/components/MatchReview";

export default async function Page({ params, searchParams }: PageProps<"/m/[event]/[match]">) {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  if (!hasDb()) return <NoDb />;
  const { event, match } = await params;
  const { run } = await searchParams;
  const ev = decodeURIComponent(event), m = decodeURIComponent(match);
  const res = await getMatch(ev, m, typeof run === "string" ? run : undefined);
  if (!res) notFound();
  return (
    <MatchReview key={res.runId} data={res.data} flagged={res.flagged.map((f) => f.shot_id)}
      videoUrl={videoUrl(ev, m) ?? res.videoUrl} pinned={res.videoUrl ? res.pinned : undefined} admin={await isLead()} canDeleteAll={await isAdmin()}
      session={{ name: res.name, notes: res.notes, runs: res.runs, runId: res.runId, currentRunId: res.currentRunId }} />
  );
}
