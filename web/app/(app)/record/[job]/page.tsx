import { Suspense } from "react";
import { JobView } from "@/components/app/JobView";

export default function JobPage({ params }: PageProps<"/record/[job]">) {
  return (
    <Suspense fallback={<div className="card h-[420px] animate-pulse" aria-busy="true" />}>
      <Job params={params} />
    </Suspense>
  );
}

async function Job({ params }: Pick<PageProps<"/record/[job]">, "params">) {
  return <JobView id={(await params).job} />;
}
