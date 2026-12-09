import { Suspense } from "react";
import { Recorder } from "@/components/app/Recorder";
import { getEvent } from "@/lib/ftcscout";
import { RUNS, TEAM_SPACE } from "@/lib/fixtures/album";

export default function RecordPage({ searchParams }: PageProps<"/record">) {
  return (
    <>
      <header className="mb-5 md:mb-7">
        <h1 className="text-[30px] md:text-[34px] font-bold display leading-[1.1]">Record</h1>
        <p className="mt-1 text-text-secondary text-[14px]">Film a match or a solo run. The Mac worker turns it into stats.</p>
      </header>
      <Suspense fallback={<div className="card h-[420px] animate-pulse" aria-busy="true" />}>
        <TaggedRecorder searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// ?event=&match= deep link (from Match odds). Defaults to the next unplayed match, else the last one.
async function TaggedRecorder({ searchParams }: { searchParams: PageProps<"/record">["searchParams"] }) {
  const sp = await searchParams;
  const e = await getEvent(typeof sp.event === "string" ? sp.event.toUpperCase() : "USCANOBEQ");
  const m = e && (e.matches.find((x) => String(x.n) === sp.match) ?? e.matches.find((x) => !x.played) ?? e.matches.at(-1));
  if (!e || !m) return <div className="card p-5 text-[14px] text-text-secondary">No match schedule on FTCScout for this event yet.</div>;
  return <Recorder tag={{ eventName: e.name, match: m.n, red: m.red, blue: m.blue }} runs={RUNS} team={TEAM_SPACE} />;
}
