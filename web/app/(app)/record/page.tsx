import { Suspense } from "react";
import { Recorder } from "@/components/app/Recorder";
import { getEvent } from "@/lib/live";
import { missingKeys } from "@/lib/first";
import { PRACTICE } from "@/lib/jobs";
import Link from "next/link";

export default function RecordPage({ searchParams }: PageProps<"/record">) {
  return (
    <>
      <header className="mb-6 md:mb-7">
        <h1 className="text-[40px] md:text-[56px] font-extrabold display leading-none tracking-[-0.04em]">Record</h1>
        <p className="mt-2.5 text-text-secondary text-[15px] md:text-[16px]">Film a match, choose a video or paste a YouTube link. The Mac worker turns it into stats.</p>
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
  if (sp.practice) return <Recorder tag={{ eventCode: PRACTICE, eventName: "Practice", match: 1, schedule: [], practice: true }} />;
  const code = typeof sp.event === "string" ? sp.event.toUpperCase() : "USCANOBEQ";
  const missing = missingKeys();
  let failed = false;
  const e = missing ? null : await getEvent(code).catch((err) => { console.warn(String(err)); failed = true; return null; });
  if (!e) return (
    <div className="card p-5 text-[14px] text-text-secondary">
      {missing ?? (failed ? "FIRST did not answer, or refused this server's FTC API settings. Reload to try again." : `No match schedule from FIRST for ${code} yet.`)} <Link className="text-link" href="/record?practice=1">Analyze a practice video instead</Link>
    </div>
  );
  const m = e.matches.find((x) => String(x.n) === sp.match) ?? e.matches.find((x) => !x.played) ?? e.matches.at(-1);
  const schedule = e.matches.map(({ n, red, blue, played }) => ({ n, red, blue, played }));
  return <Recorder tag={{ eventCode: code, eventName: e.name, match: m?.n ?? 1, schedule }} />;
}
