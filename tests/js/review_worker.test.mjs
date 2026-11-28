import test from "node:test";
import assert from "node:assert";
import { review, reviewLive } from "../../worker/review.js";
import { checkSubmission, available, sameText } from "../../worker/review_core.js";

function kv() {
  const m = new Map();
  return { m,
    async get(k, t) { const v = m.get(k); return v === undefined ? null : t === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } };
}
const VARG = { id: 1, name: "Varg Soth", scp: [] }, FRIEND = { id: 9, name: "Friend", scp: [] };
const as = who => ({ verify: async () => who });
const snap = { pilots: [[1, "Varg Soth"]], types: { "100": ["DC II", 7, 1, 1, 5, 100] }, places: {}, ships: {}, conts: {},
               rows: [["100", 0, 60003760, 10, "hangar", 0]] };

test("submission checks", () => {
  assert.throws(() => checkSubmission({ picks: [] }, {}), /at least one/);
  assert.throws(() => checkSubmission({ picks: [{ key: "100", qty: 11, action: "sell" }] }, { "100": 10 }), /Only 10 left/);
  assert.throws(() => checkSubmission({ picks: [{ key: "100", qty: 1, action: "offer", price: 5 }] }, { "100": 10 }), /delivered/);
  const ok = checkSubmission({ picks: [{ key: "100", qty: 2, action: "offer", price: 5 }], delivery: { where: "Jita", how: "courier" } }, { "100": 10 });
  assert.equal(ok.picks[0].price, 5);
  assert.deepEqual(available({ a: 5 }, { a: 2 }, { a: 1 }), { a: 2 });
  assert.ok(sameText("GF", "GF") && !sameText("GF", "GG"));
});

test("test stage: owners only; owner submissions are tests and clearable", async () => {
  const env = { SIGHTINGS: kv(), REVIEW_OWNERS: "1", REVIEW_STAGE: "test" };
  await review({ action: "snapshot", snap }, env, as(VARG));
  await assert.rejects(review({ action: "view" }, env, as(FRIEND)), /being tested/);
  await assert.rejects(review({ action: "snapshot", snap }, env, as(FRIEND)), /Only the owners/);
  const { submission } = await review({ action: "submit", picks: [{ key: "100", qty: 4, action: "sell" }] }, env, as(VARG));
  assert.equal(submission.test, true);
  const v = await review({ action: "view" }, env, as(VARG));
  assert.equal(v.alloc["100"], 4);
  assert.equal((await review({ action: "clear-tests" }, env, as(VARG))).removed, 1);
  assert.equal((await review({ action: "view" }, env, as(VARG))).alloc["100"], undefined);
});

test("open stage: live switch and password; friends' picks set items aside for everyone", async () => {
  const env = { SIGHTINGS: kv(), REVIEW_OWNERS: "1", REVIEW_STAGE: "open", REVIEW_PASSWORD: "secret" };
  await review({ action: "snapshot", snap }, env, as(VARG));
  await assert.rejects(review({ action: "view", pw: "secret" }, env, as(FRIEND)), /closed/);
  await review({ action: "live", on: true }, env, as(VARG));
  assert.equal((await reviewLive(env)).live, true);
  await assert.rejects(review({ action: "view", pw: "nope" }, env, as(FRIEND)), /Wrong password/);
  const st = await review({ action: "state" }, env, as(FRIEND));
  assert.equal(st.needPassword, true);
  await review({ action: "submit", pw: "secret", picks: [{ key: "100", qty: 7, action: "keep" }] }, env, as(FRIEND));
  await assert.rejects(review({ action: "submit", pw: "secret", picks: [{ key: "100", qty: 4, action: "sell" }] }, env, as(FRIEND)), /Only 3 left/);
  assert.equal((await review({ action: "view", pw: "secret" }, env, as(FRIEND))).alloc["100"], 7);
  const all = (await review({ action: "all" }, env, as(VARG))).submissions;
  await review({ action: "withdraw", id: all[0].id }, env, as(VARG));
  assert.equal((await review({ action: "view" }, env, as(VARG))).alloc["100"], undefined);
});
