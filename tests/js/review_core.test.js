const test = require("node:test");
const assert = require("node:assert");
const RC = require("../../web/review_core.js");

const snap = {
  pilots: [[1, "Varg Soth"], [2, "Serving Purpose"]],
  types: { "100": ["Damage Control II", 7, 1e6, 8e5, 5, 100], "200": ["Crane", 6, 9e7, 8e7, 50000, 200], "300c": ["Thing Blueprint", 9, 0, 0, 0.01, 300] },
  places: { 60003760: ["Jita IV - Moon 4", 30000142, "Jita", 0.9, "The Forge"], 60005686: ["Hek VIII", 30002053, "Hek", 0.5, "Metropolis"] },
  ships: { 9: ["200", "Hauly", 1202] }, conts: {},
  rows: [["100", 0, 60003760, 5, "hangar", 0], ["100", 1, 60005686, 2, "fitted", 9], ["200", 1, 60005686, 1, "ship", 9], ["300c", 0, 60003760, 1, "hangar", 0]],
};

test("group: counts, multi-systems, allocation", () => {
  const items = RC.groupItems(snap, { "100": 3 });
  const dc = items.find(g => g.key === "100");
  assert.equal(dc.total, 7);
  assert.equal(dc.left, 4);
  assert.equal(dc.multi, true);
  assert.equal(dc.location, "Multi-Systems");
  assert.equal(dc.value, 4e6);
  const crane = items.find(g => g.key === "200");
  assert.equal(crane.location, "Hek");
  assert.equal(items.find(g => g.key === "300c").bpc, true);
});

test("ship contents and filters", () => {
  assert.deepEqual(RC.shipContents(snap, 9).map(i => [i.name, i.qty, i.where]), [["Damage Control II", 2, "fitted"]]);
  const items = RC.groupItems(snap);
  assert.deepEqual(RC.filterSort(items, { place: "multi" }).map(g => g.key), ["100"]);
  assert.deepEqual(RC.filterSort(items, { text: "cra" }).map(g => g.key), ["200"]);
  assert.deepEqual(RC.filterSort(items, { sort: "name", dir: "asc" }).map(g => g.name), ["Crane", "Damage Control II", "Thing Blueprint"]);
  assert.deepEqual(RC.filterSort(items, { pilot: "1" }).map(g => g.key).sort(), ["100", "200"]);
});

test("sourcing takes hangars before fitted modules", () => {
  const s = RC.sourcePicks(snap, [{ key: "100", qty: 6, action: "sell", by: "X" }]);
  assert.deepEqual(s[0].from.map(f => [f.where, f.qty]), [["hangar", 5], ["fitted", 1]]);
  assert.equal(s[0].short, 0);
  const st = RC.byStation(snap, s);
  assert.equal(st.length, 2);
  assert.equal(st[0].m3, 25);
});

test("ship advice", () => {
  assert.equal(RC.shipFor({ m3: 3000, value: 1e8, risky: false }).group, RC.GROUPS.br);
  assert.equal(RC.shipFor({ m3: 30000, value: 1e8, risky: false }).group, RC.GROUPS.industrial);
  assert.equal(RC.shipFor({ m3: 30000, value: 1e8, risky: true }).group, RC.GROUPS.dst);
  assert.equal(RC.shipFor({ m3: 5000, value: 3e9, risky: false }).group, RC.GROUPS.br);
  assert.equal(RC.shipFor({ m3: 500000, value: 1e8, risky: false }).group, RC.GROUPS.freighter);
  const w = RC.shipFor({ m3: 100000, value: 1e8, wormhole: true }, [{ name: "Bustard", group: 380 }]);
  assert.equal(w.group, RC.GROUPS.dst);
  assert.equal(w.trips, 2);
  assert.equal(w.mine.length, 1);
  assert.equal(RC.isk(1.5e9), "1.50B");
});
