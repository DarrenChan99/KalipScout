import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getMatch, hasDb } from "@/lib/db";
import { isAdmin, isLead } from "@/lib/auth";
import { videoUrl } from "@/lib/video";
import { NoDb } from "@/components/ui";
import { MatchReview } from "@/components/MatchReview";

export default async function Page({ params }: PageProps<"/m/[event]/[match]">) {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  if (!hasDb()) return <NoDb />;
  const { event, match } = await params;
  const ev = decodeURIComponent(event), m = decodeURIComponent(match);
  const res = await getMatch(ev, m);
  if (!res) notFound();
  return (
    <MatchReview data={res.data} flagged={res.flagged.map((f) => f.shot_id)}
      videoUrl={videoUrl(ev, m) ?? res.videoUrl} pinned={res.videoUrl ? res.pinned : undefined} admin={await isLead()} canDeleteAll={await isAdmin()} />
  );
}
