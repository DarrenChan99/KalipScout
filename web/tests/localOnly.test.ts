import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, openWithoutSignIn } from "../lib/localOnly.ts";

test("sign-in off: only this computer, unless the owner opts in", () => {
  assert.deepEqual(launch(["dev", "-H", "0.0.0.0"], {}).args.slice(-2), ["-H", "127.0.0.1"]); // last one wins in Next
  assert.equal(launch(["start"], { ALLOW_NETWORK_WITHOUT_SIGN_IN: "1" }).local, false);
  assert.deepEqual(launch(["start"], { GOOGLE_CLIENT_ID: "x" }), { local: false, args: ["start"] }); // sign-in on: as before

  const local = { KSCOUT_LOCAL_ONLY: "1" };
  assert.equal(openWithoutSignIn(local, "localhost:3100", null), true);
  assert.equal(openWithoutSignIn(local, "evil.example:3100", null), false);
  assert.equal(openWithoutSignIn(local, "localhost.evil.example", null), false);
  assert.equal(openWithoutSignIn({}, "localhost:3100", null), false, "Vercel or bare next start: a faked Host doesn't open it");
  assert.equal(openWithoutSignIn(local, "localhost:3100", "http://localhost:3100"), true, "the app's own writes");
  for (const other of ["https://evil.example", "http://localhost:4000", "null"])
    assert.equal(openWithoutSignIn(local, "localhost:3100", other), false, `a write from ${other}`);
  assert.equal(openWithoutSignIn({ ALLOW_NETWORK_WITHOUT_SIGN_IN: "1" }, "192.168.1.5:3100", null), true);
});
