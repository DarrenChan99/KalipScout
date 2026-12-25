// `npm run dev` and `npm start`: runs Next, reachable only from this computer unless sign-in is set up (lib/localOnly.ts).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { launch } from "../lib/localOnly.ts";

const next = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
const args = process.argv.slice(2), env = { ...process.env }; // Next gets the untouched env, so .env edits still reload in dev
next("@next/env").loadEnvConfig(dirname(import.meta.dirname), args[0] === "dev", { info() {}, error: console.error });
const l = launch(args, process.env);
if (l.local) console.log("No Google sign-in set up: only this computer can open KalipScout.");

const child = spawn(process.execPath, [next.resolve("./dist/bin/next"), ...l.args],
  { stdio: "inherit", env: { ...env, KSCOUT_LOCAL_ONLY: l.local ? "1" : "" } });
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code ?? 1));
