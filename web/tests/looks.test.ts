import { test } from "node:test";
import assert from "node:assert/strict";
import { epaColor, tierOf, tierLook, TIER_ICON } from "../scout/lib/sim.ts";
import { awardLook } from "../scout/lib/awards.ts";

const lum = (rgb: string) => {
  const [r, g, b] = rgb.match(/\d+/g)!.map((v) => +v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ON = lum("rgb(21 17 43)"); // #15112B, chip text

test("epaColor is a lavender ramp, lighter with pct, dark text readable at every step", () => {
  let prev = -1;
  for (let p = 0; p <= 100; p += 5) {
    const c = epaColor(p), L = lum(c);
    const [r, g, b] = c.match(/\d+/g)!.map(Number);
    assert.ok(b >= r && b >= g, `${c} is lavender`);
    assert.ok(L >= prev, `monotonic at ${p}`);
    assert.ok((L + 0.05) / (ON + 0.05) >= 4.5, `contrast at ${p}: ${c}`);
    prev = L;
  }
});

test("tier cutoffs unchanged; icons crown/bolt/dot/sprout", () => {
  assert.deepEqual([95, 75, 40, 0].map(tierOf), ["Elite", "Strong", "Average", "Developing"]);
  assert.equal(tierLook("Elite").icon, TIER_ICON.crown);
  assert.equal(tierLook("Strong").icon, TIER_ICON.bolt);
  assert.equal(tierLook("Average").icon, TIER_ICON.dot);
  assert.equal(tierLook("Developing").icon, TIER_ICON.sprout);
  assert.ok(tierLook("Elite").ring && !tierLook("Average").ring);
});

test("every named award has its own color; alliances use trophies", () => {
  const want = { Winner: "#FFC94D", Finalist: "#D3DAE6", Inspire: "#F59BFF", Think: "#7CC8FF", Connect: "#FF8FC1",
    Innovate: "#5FE0CF", Control: "#A98BFF", Motivate: "#FFAD7A", Design: "#E4EE7A" };
  for (const [t, c] of Object.entries(want)) assert.equal(awardLook(t).color, c, t);
  assert.equal(new Set(Object.values(want)).size, 9);
  assert.equal(awardLook("Winner").icon, "winner");
  assert.equal(awardLook("Finalist").icon, "winner");
  assert.equal(awardLook("Reach").color, "#FF8FC1"); // people tone fallback
  assert.equal(awardLook("Nope").color, "#D3DAE6");  // silver fallback
});
