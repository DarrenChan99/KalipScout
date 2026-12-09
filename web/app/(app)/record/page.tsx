import { Suspense } from "react";
import { Recorder } from "@/components/app/Recorder";
import { loadEvent } from "@/lib/fixtures/event";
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

// ?event=&match= deep link (from Match odds). Defaults to the next unplayed match.
async function TaggedRecorder({ searchParams }: { searchParams: PageProps<"/record">["searchParams"] }) {
  const sp = await searchParams;
  const e = loadEvent(10);
  const m = e.matches.find((x) => String(x.n) === sp.match) ?? e.matches.find((x) => !x.played)!;
  return <Recorder tag={{ eventName: e.name, match: m.n, red: m.red, blue: m.blue }} runs={RUNS} team={TEAM_SPACE} />;
}
