import { connection } from "next/server";
import Link from "next/link";
import { hasDb, listCameras } from "@/lib/db";
import { NoDb, PageTitle } from "@/components/ui";

export default async function Cameras() {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  if (!hasDb()) return <NoDb />;
  const cams = await listCameras();
  return (
    <>
      <PageTitle sub="One calibration per camera position; every match from that spot reuses it.">Calibration</PageTitle>
      <div className="card overflow-x-auto mb-5">
        <table className="data">
          <thead><tr><th>Camera</th><th>Frame</th><th>Status</th><th>Updated</th></tr></thead>
          <tbody>
            {cams.map((c) => (
              <tr key={c.id}>
                <td><Link className="num text-link" href={`/calibrate/${encodeURIComponent(c.id)}`}>{c.id}</Link></td>
                <td className="num">{c.width ? `${c.width}×${c.height}` : "[—]"}</td>
                <td>{c.calibrated ? <span className="pill pill-done">Calibrated</span> : <span className="pill pill-review">Needs calibration</span>}</td>
                <td className="num text-text-secondary">{new Date(c.updated_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {cams.length === 0 && <p className="p-5 text-text-body">No cameras yet.</p>}
      </div>
      <p className="text-text-secondary">
        New camera spot: <code className="num">kscout frame data/matches/EVENT/Q1.mp4 --camera phone1</code> uploads a
        still, then it shows up here.
      </p>
    </>
  );
}
