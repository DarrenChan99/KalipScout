import { test } from "node:test";
import assert from "node:assert/strict";
import { gameFor } from "../scout/lib/games.ts";
import { fieldKeys, shortcut } from "../scout/lib/keys.ts";

const press = (key: string, o = {}) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...o });

test("every season's form fields get their own key, none used by the rest of the form", () => {
  for (const season of [2026, 2025, 2024]) {
    const { fields } = gameFor(season), keys = fieldKeys(fields), all = Object.values(keys);
    assert.equal(all.length, fields.length);
    assert.equal(new Set([...all, ..."nbjk1234567890/"]).size, all.length + 15);
  }
  assert.deepEqual(fieldKeys(gameFor(2026).fields), { aLeave: "q", aPark: "w", aLaunch: "e", aTip: "r", tLaunch: "a", tFlower: "s", tGarden: "d", tTip: "f", align: "g", ePark: "z" });
});

test("shortcuts never fire while typing or on browser shortcuts", () => {
  assert.equal(shortcut(press("a"), false), "a");
  assert.equal(shortcut(press("A", { shiftKey: true }), false), "a");
  assert.equal(shortcut(press("a"), true), null);
  assert.equal(shortcut(press("a", { metaKey: true }), false), null);
  assert.equal(shortcut(press("a", { repeat: true }), false), null);
  assert.equal(shortcut(press("Enter", { metaKey: true }), true), "save");
  assert.equal(shortcut(press("Enter"), false), null);
});

test("counting a hive tip adds no points and no launches: the official score already holds the tip", () => {
  const g = gameFor(2026), tips = g.fields.filter((f) => g.tips!.includes(f.id));
  assert.deepEqual(tips.map((f) => [f.phase, f.kind, f.points]), [["auto", "count", 0], ["tele", "count", 0]]);
  assert.ok(!g.shots.some((id) => g.tips!.includes(id)));
});
