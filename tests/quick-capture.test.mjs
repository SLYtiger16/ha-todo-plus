import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuickCapture as parse } from "../custom_components/todo_plus/frontend/quick-capture.mjs";

test("detects an explicit due suffix without changing the original title", () => {
  assert.deepEqual(parse("Call Jenn Due tomorrow", "2026-11-22"), {title:"Call Jenn",due:"2026-11-23"});
  assert.equal(parse("Buy tickets for Tomorrow", "2026-11-22"), null);
  assert.equal(parse("Print due date labels", "2026-11-22"), null);
  assert.equal(parse("due tomorrow", "2026-11-22"), null);
});
test("day arithmetic is calendar-based across leap/year and DST boundaries", () => {
  assert.equal(parse("Inspect filter due tomorrow", "2028-02-28").due, "2028-02-29");
  assert.equal(parse("Feed chickens due tomorrow", "2026-12-31").due, "2027-01-01");
  assert.equal(parse("Adjust clock due tomorrow", "2027-03-14").due, "2027-03-15");
});
test("recognizes weekdays and validates dates rather than rolling them over", () => {
  assert.equal(parse("Check portal due Friday", "2026-11-22").due, "2026-11-27");
  assert.equal(parse("Check portal due next Friday", "2026-11-22").due, "2026-12-04");
  assert.equal(parse("Check portal due next Friday", "2026-11-28").due, "2026-12-04");
  assert.equal(parse("Check portal due next week", "2026-11-22").due, "2026-11-29");
  assert.equal(parse("Check portal due 2026-02-30", "2026-11-22"), null);
  assert.equal(parse("Check portal due today", "2026-11-31"), null);
});
