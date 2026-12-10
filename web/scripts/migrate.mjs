// Applies ../db/schema.sql (idempotent) before `next build`, so a fresh Neon DB on Vercel needs no manual step.
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("migrate: DATABASE_URL unset, skipping");
  process.exit(0);
}
const sql = postgres(url, { max: 1, onnotice: () => {}, ssl: url.includes("neon.tech") ? "require" : undefined });
await sql.unsafe(readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8"));
await sql.end();
console.log("migrate: schema applied");
