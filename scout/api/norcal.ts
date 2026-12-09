// Vercel function: GET /api/norcal → NorCal FTC events with registered teams (see server/norcal.ts).
import { norcalCached } from '../server/norcal.js';

export async function GET(): Promise<Response> {
  try {
    const data = await norcalCached();
    return Response.json(data, { headers: { 'cache-control': 'public, s-maxage=900, stale-while-revalidate=3600' } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
