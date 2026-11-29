/* Asset Review: the pure half (no network), shared by the relay and
   `node --test`. The endpoints are in worker/review.js.

   The owners (REVIEW_OWNERS, character ids) publish a snapshot of their
   assets; trusted friends look through it and recommend what to do with
   each item, or offer to buy it. Every recommendation sets that many units
   aside, so the next person sees only what is still undecided.

   snapshot.totals: { key: units }   key = type id, or "<type id>c" for blueprint copies
   allocation:      { key: units set aside by submissions } */

export const ACTIONS = {
  keep: "Keep",
  sell: "Sell on the market",
  any: "Sell to any buyer",
  "use": "Process to use",
  tradein: "Process to trade in",
  procsell: "Process to sell",
  offer: "Offer to buy",
  gf: "Keep for Galaxies Finest members",
  wh: "Keep and move to the WH system",
  hek: "Keep and move to the Hek base",
};
export const DELIVERY = {
  pickup: "I pick it up where it is",
  courier: "Courier contract to my station",
  contract: "Item exchange contract where it is",
  trade: "Trade in person",
  other: "Something else (see note)",
};
export const MAX_PICKS = 500;
export const MAX_NOTE = 600;

export const keyOk = k => /^\d{1,10}c?$/.test(String(k));

/* units of each key still undecided */
export function available(totals, ...allocs) {
  const out = {};
  for (const [k, n] of Object.entries(totals || {})) {
    let left = n;
    for (const a of allocs) left -= (a && a[k]) || 0;
    out[k] = Math.max(0, left);
  }
  return out;
}

/* a submission from the page -> a clean record, or an error naming the problem.
   left: what is still undecided for this submitter */
export function checkSubmission(body, left) {
  const picks = Array.isArray(body.picks) ? body.picks : [];
  if (!picks.length) throw new Error("Pick at least one item first.");
  if (picks.length > MAX_PICKS) throw new Error(`At most ${MAX_PICKS} items in one submission.`);
  const want = {};
  const out = [];
  let offers = 0;
  for (const p of picks) {
    const key = String(p.key);
    if (!keyOk(key) || !(key in left)) throw new Error("One of the items is no longer in the list; reload and try again.");
    if (!ACTIONS[p.action]) throw new Error("Unknown recommendation.");
    const qty = Math.floor(+p.qty);
    if (!(qty >= 1)) throw new Error("Each pick needs a quantity of at least 1.");
    want[key] = (want[key] || 0) + qty;
    if (want[key] > left[key]) throw new Error(`Only ${left[key]} left of one of the items you picked; someone got there first. Reload and try again.`);
    const rec = { key, qty, action: p.action };
    if (p.action === "offer") {
      const price = +p.price;
      if (!(price >= 0) || price > 1e14) throw new Error("Give an offer price per unit (ISK).");
      rec.price = Math.round(price * 100) / 100;
      offers++;
    }
    const note = String(p.note || "").trim().slice(0, 200);
    if (note) rec.note = note;
    out.push(rec);
  }
  const rec = { picks: out, note: String(body.note || "").trim().slice(0, MAX_NOTE) };
  if (offers) {
    const where = String(body.delivery?.where || "").trim().slice(0, 120);
    const how = body.delivery?.how;
    if (!where) throw new Error("Say where the items you offered for should be delivered.");
    if (!DELIVERY[how]) throw new Error("Say how you want the items you offered for delivered.");
    rec.delivery = { where, how };
  }
  return rec;
}

/* add (sign 1) or remove (sign -1) a submission's picks from an allocation */
export function allocate(alloc, picks, sign = 1) {
  const out = { ...(alloc || {}) };
  for (const p of picks) {
    out[p.key] = (out[p.key] || 0) + sign * p.qty;
    if (out[p.key] <= 0) delete out[p.key];
  }
  return out;
}

/* totals from a snapshot's rows: [key, pilotIndex, location, qty, ...] */
export function totalsOf(rows) {
  const t = {};
  for (const r of rows || []) {
    if (!keyOk(r[0])) continue;
    t[r[0]] = (t[r[0]] || 0) + Math.max(0, Math.floor(+r[3] || 0));
  }
  return t;
}

/* constant-time string comparison for the password */
export function sameText(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
