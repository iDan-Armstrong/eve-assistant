/* Asset Review, the relay side (see worker/review_core.js).

   GET  /review/live   -> {live, stage, owners}  (public: the page shows the menu entry)
   POST /review  body {"token", "action", "pw"?, ...}
     state                    -> {owner, live, stage, canView, needPassword, snapAt}
     view                     -> {snap, alloc, live, stage, owner}
     submit {picks, note, delivery} -> {submission}
     mine                     -> {submissions}  (the pilot's own)
   owners only:
     snapshot {snap}          -> {snapAt, keys}
     live {on}                -> {live}
     all                      -> {submissions}
     withdraw {id}            -> {ok}  (its items go back in the list)
     clear-tests              -> {removed}

   Who may look: the owners always. Others only when the review is live,
   REVIEW_STAGE is "open" and they give the password, which is the Worker
   secret REVIEW_PASSWORD (never in this repository). While REVIEW_STAGE is
   "test", only the owners get in. An owner's submissions are marked as tests:
   they set items aside only in the owners' view and can be cleared at once.
   Friends sign in with CCP using no scopes at all: the relay learns only
   their character's name and id, to record who recommended what. */

import { ACTIONS, allocate, available, checkSubmission, sameText, totalsOf } from "./review_core.js";

const SNAP = "review:snap", CFG = "review:cfg", ALLOC = "review:alloc", ALLOC_TEST = "review:alloc:test";
const SUB = "review:sub:";
const PW_TRIES = 10;

const owners = env => String(env.REVIEW_OWNERS || "").split(",").map(s => +s.trim()).filter(Boolean);
const isOwner = (who, env) => owners(env).includes(who.id);
const stage = env => (env.REVIEW_STAGE === "open" ? "open" : "test");
const getJson = async (env, k, d) => (await env.SIGHTINGS.get(k, "json")) ?? d;
const putJson = (env, k, v) => env.SIGHTINGS.put(k, JSON.stringify(v));

export async function reviewLive(env) {
  const cfg = await getJson(env, CFG, {});
  return { live: !!cfg.live, stage: stage(env), owners: owners(env) };
}

async function access(env, who, pw) {
  const cfg = await getJson(env, CFG, {});
  if (isOwner(who, env)) return { owner: true, cfg };
  if (stage(env) !== "open") throw new Error("The asset review is still being tested; only its owners can open it for now.");
  if (!cfg.live) throw new Error("The asset review is closed right now.");
  if (!env.REVIEW_PASSWORD) throw new Error("The asset review has no password set yet.");
  const tk = `revpw:${who.id}:${new Date().toISOString().slice(0, 13)}`;
  const tries = +(await env.SIGHTINGS.get(tk)) || 0;
  if (tries >= PW_TRIES) throw new Error("Too many wrong passwords; try again next hour.");
  if (!sameText(pw || "", env.REVIEW_PASSWORD)) {
    await env.SIGHTINGS.put(tk, String(tries + 1), { expirationTtl: 3700 });
    throw new Error("Wrong password.");
  }
  return { owner: false, cfg };
}

async function listSubs(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.SIGHTINGS.list({ prefix: SUB, cursor });
    const got = await Promise.all(page.keys.map(k => env.SIGHTINGS.get(k.name, "json")));
    out.push(...got.filter(Boolean));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/* recount both allocations from the stored submissions (after a withdrawal) */
async function recount(env) {
  const subs = await listSubs(env);
  let real = {}, test = {};
  for (const s of subs) {
    if (s.test) test = allocate(test, s.picks); else real = allocate(real, s.picks);
  }
  await Promise.all([putJson(env, ALLOC, real), putJson(env, ALLOC_TEST, test)]);
  return subs;
}

export async function review(body, env, d) {
  const who = await d.verify(body.token, env);
  const owner = isOwner(who, env);
  const needOwner = () => { if (!owner) throw new Error("Only the owners can do that."); };
  switch (body.action) {
    case "state": {
      const cfg = await getJson(env, CFG, {});
      const snapAt = cfg.snapAt || null;
      const canView = owner || (stage(env) === "open" && !!cfg.live);
      return { owner, live: !!cfg.live, stage: stage(env), canView, needPassword: !owner && canView, snapAt, me: who.name };
    }
    case "view": {
      const a = await access(env, who, body.pw);
      const [snap, real, test] = await Promise.all([getJson(env, SNAP, null), getJson(env, ALLOC, {}), owner ? getJson(env, ALLOC_TEST, {}) : {}]);
      if (!snap) throw new Error("No asset snapshot has been published yet.");
      const alloc = owner ? allocate(real, Object.entries(test).map(([key, qty]) => ({ key, qty }))) : real;
      return { snap, alloc, live: !!a.cfg.live, stage: stage(env), owner, me: who.name, actions: ACTIONS };
    }
    case "submit": {
      await access(env, who, body.pw);
      const totals = await getJson(env, "review:totals", {});
      const real = await getJson(env, ALLOC, {});
      const test = owner ? await getJson(env, ALLOC_TEST, {}) : {};
      const rec = checkSubmission(body, available(totals, real, test));
      const at = new Date().toISOString();
      const sub = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at, by: { id: who.id, name: who.name }, test: owner, ...rec };
      await putJson(env, SUB + sub.id, sub);
      if (owner) await putJson(env, ALLOC_TEST, allocate(test, rec.picks));
      else await putJson(env, ALLOC, allocate(real, rec.picks));
      return { submission: sub };
    }
    case "mine": {
      await access(env, who, body.pw);
      return { submissions: (await listSubs(env)).filter(s => s.by.id === who.id) };
    }
    case "snapshot": {
      needOwner();
      const snap = body.snap;
      if (!snap || !Array.isArray(snap.rows) || typeof snap.types !== "object") throw new Error("That snapshot is incomplete.");
      const totals = totalsOf(snap.rows);
      snap.at = new Date().toISOString();
      snap.by = who.name;
      await Promise.all([putJson(env, SNAP, snap), putJson(env, "review:totals", totals)]);
      const cfg = await getJson(env, CFG, {});
      await putJson(env, CFG, { ...cfg, snapAt: snap.at, snapBy: who.name });
      return { snapAt: snap.at, keys: Object.keys(totals).length };
    }
    case "live": {
      needOwner();
      const cfg = await getJson(env, CFG, {});
      cfg.live = !!body.on;
      cfg.liveBy = who.name; cfg.liveAt = new Date().toISOString();
      await putJson(env, CFG, cfg);
      return { live: cfg.live };
    }
    case "all": {
      needOwner();
      return { submissions: await listSubs(env) };
    }
    case "withdraw": {
      needOwner();
      await env.SIGHTINGS.delete(SUB + String(body.id).replace(/[^a-z0-9]/g, ""));
      await recount(env);
      return { ok: true };
    }
    case "clear-tests": {
      needOwner();
      const subs = (await listSubs(env)).filter(s => s.test);
      await Promise.all(subs.map(s => env.SIGHTINGS.delete(SUB + s.id)));
      await putJson(env, ALLOC_TEST, {});
      return { removed: subs.length };
    }
    default:
      throw new Error("Unknown review action.");
  }
}
