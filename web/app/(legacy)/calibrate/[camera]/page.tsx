import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getCamera, hasDb } from "@/lib/db";
import { NoDb } from "@/components/ui";
import { Calibrator } from "@/components/Calibrator";

// params + DB are runtime data: under cacheComponents they must sit inside Suspense or the build fails.
export default function Page({ params }: PageProps<"/calibrate/[camera]">) {
  if (!hasDb()) return <NoDb />;
  return <Suspense><Camera params={params} /></Suspense>;
}

async function Camera({ params }: Pick<PageProps<"/calibrate/[camera]">, "params">) {
  const id = decodeURIComponent((await params).camera);
  const cam = await getCamera(id);
  if (!cam || !cam.has_frame) notFound();
  return <Calibrator id={id} width={cam.width} height={cam.height} initial={cam.calib} />;
}
