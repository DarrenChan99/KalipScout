import { notFound } from "next/navigation";
import { getCamera, hasDb } from "@/lib/db";
import { NoDb } from "@/components/ui";
import { Calibrator } from "@/components/Calibrator";

export default async function Page({ params }: PageProps<"/calibrate/[camera]">) {
  if (!hasDb()) return <NoDb />;
  const id = decodeURIComponent((await params).camera);
  const cam = await getCamera(id);
  if (!cam || !cam.has_frame) notFound();
  return <Calibrator id={id} width={cam.width} height={cam.height} initial={cam.calib} />;
}
