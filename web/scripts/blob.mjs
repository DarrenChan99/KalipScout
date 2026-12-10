// Storage for the Python worker (kscout/worker.py), via the official SDK. Needs BLOB_READ_WRITE_TOKEN.
//   node web/scripts/blob.mjs put <file> <pathname>   -> prints the public URL
//   node web/scripts/blob.mjs del <url>...
// ponytail: Vercel Blob (Hobby 1 GB). Moving to R2 = rewrite this file + app/api/upload/route.ts.
import { readFile } from "node:fs/promises";
import { del, put } from "@vercel/blob";

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "put" && args.length === 2) {
  const b = await put(args[1], await readFile(args[0]), { access: "public", addRandomSuffix: true, multipart: true, contentType: "video/mp4" });
  console.log(b.url);
} else if (cmd === "del" && args.length) {
  await del(args);
} else {
  console.error("usage: blob.mjs put <file> <pathname> | del <url>...");
  process.exit(2);
}
