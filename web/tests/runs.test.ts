import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { robotRows } from "../lib/runs.ts";

const fx = JSON.parse(readFileSync(new URL("./fixtures/robot_rows.json", import.meta.url), "utf8"));
const norm = (rows: unknown[][]) => rows.map((r) => r.map((v, i) => (i === 17 ? JSON.parse(v as string) : v)));

test("robotRows matches kscout/db.py robot_rows (Make current rebuilds the same team stats)", () => {
  assert.deepEqual(norm(robotRows(fx.input) as unknown as unknown[][]), norm(fx.rows));
});

test("practice runs never make team rows", () => {
  assert.deepEqual(robotRows({ ...fx.input, event: "PRACTICE" }), []);
});
