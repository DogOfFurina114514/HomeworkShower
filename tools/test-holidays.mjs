import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = vm.createContext({ window: {} });
for (const name of ["holiday-dates.js", "holidays.js"]) {
  vm.runInContext(readFileSync(new URL(`../docs/assets/${name}`, import.meta.url), "utf8"), context);
}
const holidays = context.window.hsHolidays;
const names = (day) => Array.from(holidays.builtIns(day), (item) => item.id);

test("lunar dates include eve, Qingming and regular months only", () => {
  assert.deepEqual(names("2026-02-16"), ["eve"]);
  assert.deepEqual(names("2026-02-17"), ["spring"]);
  assert.deepEqual(names("2026-04-05"), ["qingming", "easter"]);
  assert.deepEqual(names("2028-05-28"), ["dragon-boat"]);
  assert.deepEqual(names("2028-06-27"), []); // Lunar leap month 5.
  assert.deepEqual(names("2020-10-01"), ["mid-autumn", "national"]);
});

test("fixed and floating solar observances", () => {
  assert.deepEqual(names("2026-11-26"), ["thanksgiving"]);
  assert.deepEqual(names("2026-12-25"), ["christmas"]);
  assert.deepEqual(names("2026-10-24"), ["programmers-1024"]);
  assert.deepEqual(names("2026-09-13"), ["programmers"]);
  assert.deepEqual(names("2024-09-12"), ["programmers"]);
  assert.deepEqual(names("2024-09-13"), []);
});

test("all 24 solar terms are wired in each supported year", () => {
  const ids = [
    "minor-cold", "major-cold", "start-of-spring", "rain-water", "awakening-of-insects", "spring-equinox",
    "qingming", "grain-rain", "start-of-summer", "grain-buds", "grain-in-ear", "summer-solstice",
    "minor-heat", "major-heat", "start-of-autumn", "end-of-heat", "white-dew", "autumn-equinox",
    "cold-dew", "frost-descent", "start-of-winter", "minor-snow", "major-snow", "winter-solstice",
  ];
  const calendar = context.window.hsHolidayDates;
  for (const [index, year] of calendar.terms.entries()) {
    const dates = year.match(/.{4}/g);
    assert.equal(dates.length, 24);
    assert.deepEqual(Array.from(dates), Array.from(dates).sort());
    dates.forEach((date, term) => {
      const day = `${calendar.firstYear + index}-${date.slice(0, 2)}-${date.slice(2)}`;
      assert(names(day).includes(ids[term]), `${day} is missing ${ids[term]}`);
    });
  }
  assert.deepEqual(names("2026-11-22"), ["minor-snow"]);
  assert.deepEqual(names("2026-12-07"), ["major-snow"]);
  assert.deepEqual(names("2026-12-08"), []);
});

test("calendar switches at Beijing midnight, regardless of host timezone", () => {
  assert.equal(holidays.today(Date.parse("2026-10-23T15:59:59.999Z")), "2026-10-23");
  assert.equal(holidays.today(Date.parse("2026-10-23T16:00:00.000Z")), "2026-10-24");
});

test("exam scheduling round trips through Beijing time and rejects invalid dates", () => {
  const start = holidays.parseLocalDateTime("2026-12-11T08:30");
  assert.equal(start, "2026-12-11T00:30:00.000Z");
  assert.equal(holidays.localDateTime(Date.parse(start)), "2026-12-11T08:30");
  assert.equal(holidays.parseLocalDateTime("2026-12-11 08:30"), start);
  assert.equal(holidays.parseLocalDateTime("2026-02-29T00:00"), null);
  assert.equal(holidays.parseLocalDateTime("2026-12-11T24:00"), null);
});

test("exam overrides every preference for exactly its multi-day period", () => {
  const starts_at = "2026-10-24T01:00:00.000Z", ends_at = "2026-10-26T01:00:00.000Z";
  const rows = [{ name: "Monthly exam", greeting: "Good luck!", starts_at, ends_at }];
  const get = (time, pref) => Array.from(holidays.resolveEvents(Date.parse(time), rows, pref), (item) => item.id);

  for (const pref of ["auto", "default", "christmas", "programmers-1024"]) {
    assert.deepEqual(get(starts_at, pref), ["exam"]);
    assert.deepEqual(get("2026-10-25T15:00:00.000Z", pref), ["exam"]);
  }
  assert.deepEqual(get("2026-10-24T00:59:59.999Z", "auto"), ["programmers-1024"]);
  assert.deepEqual(get(ends_at, "christmas"), ["christmas"]);
  assert.deepEqual(get(ends_at, "default"), []);
  assert.deepEqual(get(ends_at, "auto"), []);
});

test("a chosen day does not inherit a live exam on another day", () => {
  const now = Date.parse("2026-12-09T01:00:00Z");
  const day = "2026-10-24";
  const ids = (pref, rows = []) => Array.from(holidays.resolveEvents(now, rows, pref, day), (item) => item.id);
  assert.deepEqual(ids("auto"), ["programmers-1024"]);
  assert.deepEqual(ids("default"), []);
  assert.deepEqual(ids("christmas"), ["christmas"]);
  assert.deepEqual(Array.from(holidays.resolveEvents(now, [], "minor-snow"), (item) => item.id), ["minor-snow"]);
  assert.deepEqual(ids("auto", [{ starts_at: "2026-12-08T09:00:00Z", ends_at: "2026-12-09T05:00:00Z" }]), ["programmers-1024"]);
});

test("a selected exam day matches the exam's Beijing calendar range", () => {
  const now = Date.parse("2026-10-24T03:00:00Z");
  const rows = [{ starts_at: "2026-10-23T15:00:00Z", ends_at: "2026-10-24T16:00:00Z" }];
  const ids = (day, pref) => Array.from(holidays.resolveEvents(now, rows, pref, day), (item) => item.id);
  assert.deepEqual(ids("2026-10-23", "default"), ["exam"]);
  assert.deepEqual(ids("2026-10-24", "auto"), ["exam"]);
  assert.deepEqual(ids("2026-10-25", "default"), []);
});

test("coincident built-ins follow the category priority, even when looking back", () => {
  assert.deepEqual(names("2010-02-14"), ["spring", "valentine"]);
  assert.deepEqual(names("2026-04-05"), ["qingming", "easter"]);
  assert.deepEqual(names("2018-11-22"), ["thanksgiving", "minor-snow"]);
  const dates = context.window.hsHolidayDates;
  const index = dates.terms.findIndex((value, i) =>
    dates.firstYear + i >= 2000 && value.slice(19 * 4, 20 * 4) === "1024");
  assert(index >= 0);
  assert.deepEqual(names(`${dates.firstYear + index}-10-24`), ["programmers-1024", "frost-descent"]);
});

test("every holiday and solar term has exactly one independent page template", () => {
  const dir = new URL("../docs/themes/", import.meta.url);
  const found = readdirSync(dir).filter((name) => name.endsWith(".html")).sort();
  const ids = new Set(["exam"]);
  for (let time = Date.UTC(2026, 0, 1); time < Date.UTC(2027, 0, 1); time += 86400000) {
    for (const id of names(new Date(time).toISOString().slice(0, 10))) ids.add(id);
  }
  assert.equal(ids.size, 47);
  assert.deepEqual(found, Array.from(ids, (id) => `${id}.html`).sort());
  for (const id of ids) {
    const page = readFileSync(new URL(`${id}.html`, dir), "utf8");
    assert(page.includes(`<template data-holiday-page="${id}">`), id);
    assert(page.includes('data-holiday-area="lead"') && page.includes("data-holiday-title"), id);
  }
});
