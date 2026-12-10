import { del } from "@vercel/blob";
import { isBlobUrl } from "./jobs";

/** Best effort: a miss is swept later by the worker (orphan uploads and videos). */
export async function dropBlob(url: string | null | undefined) {
  if (!url || !isBlobUrl(url) || !process.env.BLOB_READ_WRITE_TOKEN) return;
  await del(url).catch((e) => console.error("blob del failed", url, e));
}
