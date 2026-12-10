import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getJob } from "@/lib/db";
import { MAX_UPLOAD_BYTES } from "@/lib/jobs";
import { UUID, scope } from "../jobs/scope";

// Browser -> Vercel Blob direct upload (the file never passes through a function). clientPayload = job id.
// ponytail: Vercel Blob (Hobby 1 GB). Moving to R2 = rewrite this route + web/scripts/blob.mjs.
export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const res = await handleUpload({
      body, request: req,
      onBeforeGenerateToken: async (_pathname, payload) => {
        const who = await scope();
        if (who instanceof Response) throw new Error("signed out");
        const job = payload && UUID.test(payload) ? await getJob(who.team, payload) : null;
        if (!job || job.status !== "uploading") throw new Error("job isn't waiting for an upload");
        return { allowedContentTypes: ["video/*"], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {}, // the browser reports completion itself (this doesn't fire on localhost)
    });
    return Response.json(res);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
