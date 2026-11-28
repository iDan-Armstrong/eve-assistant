/* Asset Review: the pure half of the page (no DOM, no network), shared with
   `node --test`.

   A snapshot (built by an owner in review.js, kept by the relay) is:
     pilots  [[characterId, name]]
     types   { key: [name, categoryId, estimatedEach, bestHubBuy, m3Each, typeId] }
             key = type id, or "<type id>c" for blueprint copies
     places  { locationId: [name, systemId, systemName, security, region] }
     ships   { itemId: [key, shipName, groupId] }          assembled ships
     conts   { itemId: containerName }
     rows    [[key, pilotIndex, locationId, qty, where, holderItemId]]
             where: hangar | container | ship | fitted | cargo | drones
             holder: the ship (fitted, cargo, drones, ship) or container holding it, else 0 */
(function (root) {
  "use strict";

  const WHERE = { hangar: "in the hangar", container: "in a container", ship: "assembled ship", fitted: "fitted",
                  cargo: "in a ship's hold", drones: "in a drone bay" };

  /* the item list: one row per key, with what is still undecided (left) */
  function groupItems(snap, alloc = {}) {
    const by = new Map();
    for (const r of snap.rows) {
      const [key, pi, loc, qty, where, holder] = r;
      let g = by.get(key);
      if (!g) {
        const t = snap.types[key] || [`item ${key}`, 0, 0, 0, 0, +String(key).replace("c", "")];
        g = { key, tid: t[5], bpc: /c$/.test(key), name: t[0], cat: t[1], each: t[2] || t[3] || 0, buy: t[3] || 0, vol: t[4] || 0,
              total: 0, places: new Map(), systems: new Set(), pilots: new Set() };
        by.set(key, g);
      }
      g.total += qty;
      const pl = snap.places[loc] || [`location ${loc}`, 0, "Unknown system", null, ""];
      g.systems.add(pl[1] || `?${loc}`);
      g.pilots.add(pi);
      if (!g.places.has(loc)) g.places.set(loc, { loc, name: pl[0], sys: pl[1], sysName: pl[2], sec: pl[3], region: pl[4], qty: 0, entries: [] });
      const p = g.places.get(loc);
      p.qty += qty;
      p.entries.push({ pilot: (snap.pilots[pi] || [0, "?"])[1], where, holder, qty });
    }
    const out = [];
    for (const g of by.values()) {
      const left = Math.max(0, g.total - (alloc[g.key] || 0));
      const sys = [...g.places.values()];
      out.push({ ...g, left, set: g.total - left, value: g.each * left,
                 location: g.systems.size > 1 ? "Multi-Systems" : (sys[0] ? sys[0].sysName : "Unknown"),
                 sec: g.systems.size > 1 ? null : (sys[0] ? sys[0].sec : null),
                 multi: g.systems.size > 1 });
    }
    return out;
  }

  /* what a ship carries: everything whose holder is the ship (containers in its hold too) */
  function shipContents(snap, shipItemId) {
    const out = [];
    for (const r of snap.rows) {
      if (r[5] !== shipItemId || r[4] === "ship") continue;
      const t = snap.types[r[0]] || [`item ${r[0]}`];
      out.push({ key: r[0], name: t[0], qty: r[3], where: r[4] });
    }
    return out.sort((a, b) => (a.where === "fitted" ? 0 : 1) - (b.where === "fitted" ? 0 : 1) || a.name.localeCompare(b.name));
  }

  /* filter and sort the item list.
     f: { text, cat, place ("multi" | systemName | ""), minValue, hideSet, sort, dir } */
  function filterSort(items, f) {
    const q = String(f.text || "").trim().toLowerCase();
    let out = items.filter(g =>
      (!q || g.name.toLowerCase().includes(q)) &&
      (!f.cat || String(g.cat) === String(f.cat)) &&
      (!f.place || (f.place === "multi" ? g.multi : (!g.multi && g.location === f.place))) &&
      (!(f.minValue > 0) || g.value >= f.minValue) &&
      (!f.hideSet || g.left > 0) &&
      (!f.pilot || g.pilots.has(+f.pilot)));
    const dir = f.dir === "asc" ? 1 : -1;
    const key = {
      value: g => g.value, each: g => g.each, count: g => g.left, name: g => g.name.toLowerCase(),
      location: g => (g.multi ? "~" : g.location.toLowerCase()), volume: g => g.vol * g.left,
    }[f.sort || "value"] || (g => g.value);
    out = out.sort((a, b) => {
      const x = key(a), y = key(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.name.localeCompare(b.name);
    });
    return out;
  }

  /* where the units of each pick come from: hangars first, then containers,
     ships' holds, assembled ships and last fitted modules; bigger stacks first.
     picks: [{key, qty, ...}] -> [{...pick, from: [{loc, qty, where, holder, pilot}]}] */
  function sourcePicks(snap, picks) {
    const rank = { hangar: 0, container: 1, cargo: 2, drones: 3, ship: 4, fitted: 5 };
    const pool = new Map();
    for (const r of snap.rows) {
      if (!pool.has(r[0])) pool.set(r[0], []);
      pool.get(r[0]).push({ loc: r[2], qty: r[3], where: r[4], holder: r[5], pilot: (snap.pilots[r[1]] || [0, "?"])[1] });
    }
    for (const list of pool.values()) list.sort((a, b) => rank[a.where] - rank[b.where] || b.qty - a.qty);
    return picks.map(p => {
      let need = p.qty;
      const from = [];
      for (const s of pool.get(p.key) || []) {
        if (need <= 0) break;
        const n = Math.min(need, s.qty);
        if (n <= 0) continue;
        from.push({ ...s, qty: n });
        s.qty -= n; need -= n;
      }
      return { ...p, from, short: need };
    });
  }

  /* group sourced picks by station: [{loc, items: [{key, qty, ...}], m3, value}] */
  function byStation(snap, sourced, valueOf) {
    const out = new Map();
    for (const p of sourced) {
      const t = snap.types[p.key] || [];
      for (const s of p.from) {
        if (!out.has(s.loc)) out.set(s.loc, { loc: s.loc, items: [], m3: 0, value: 0 });
        const st = out.get(s.loc);
        st.items.push({ key: p.key, name: t[0] || `item ${p.key}`, qty: s.qty, where: s.where, pilot: s.pilot, by: p.by, action: p.action });
        st.m3 += (t[4] || 0) * s.qty;
        st.value += (valueOf ? valueOf(p) : (t[2] || t[3] || 0)) * s.qty;
      }
    }
    return [...out.values()];
  }

  /* which ship to fly a load in.
     load: {m3, value, risky (leaves highsec or is low/null), wormhole (going into J-space)}
     owned: [{name, group, place}] the owners' assembled ships */
  const GROUPS = { br: 1202, dst: 380, industrial: 28, freighter: 513, jf: 902, orca: 941 };
  const BR_M3 = 9000, IND_M3 = 38000, DST_M3 = 62000, FREIGHTER_M3 = 950000;
  function shipFor(load, owned = []) {
    const { m3, value, risky, wormhole } = load;
    const pick = (group, label, why, trips = 1) => {
      const mine = owned.filter(s => s.group === group);
      return { group, label, why, trips, mine };
    };
    const tripsOf = cap => Math.max(1, Math.ceil(m3 / cap));
    if (wormhole) {
      if (m3 <= BR_M3) return pick(GROUPS.br, "Blockade Runner (Crane, Prowler, Viator or Prorator)", "cloaks and warps while cloaked: the safest way in and out of a wormhole");
      return pick(GROUPS.dst, "Deep Space Transport (Bustard, Occator, Impel or Mastodon)",
        "big hold and tank, light enough for the wormhole's mass limits", tripsOf(DST_M3));
    }
    if (risky || value > 1.5e9) {
      if (m3 <= BR_M3) return pick(GROUPS.br, "Blockade Runner (Crane, Prowler, Viator or Prorator)",
        risky ? "the route leaves highsec: fly cloaked" : "a load this valuable draws suicide gankers in highsec: fly cloaked");
      if (m3 <= DST_M3 * 3) return pick(GROUPS.dst, "Deep Space Transport (Bustard, Occator, Impel or Mastodon)",
        "too big for a Blockade Runner; a DST tanks gate camps and fits a warp-core stabilizer", tripsOf(DST_M3));
      return pick(GROUPS.jf, "Jump Freighter, or a freighter with escorts and webs", "a very large load outside safe highsec", tripsOf(FREIGHTER_M3));
    }
    if (m3 <= BR_M3) return pick(GROUPS.br, "Blockade Runner, or any hauler", "small load in highsec: whatever is closest");
    if (m3 <= IND_M3) return pick(GROUPS.industrial, "Industrial (Badger, Iteron Mark V, Bestower or Wreathe class)", "fits in one trip of an expanded industrial");
    if (m3 <= DST_M3) return pick(GROUPS.dst, "Deep Space Transport", "one trip, with tank for highsec gankers");
    return pick(GROUPS.freighter, "Freighter (Charon, Fenrir, Obelisk or Providence)", "only a freighter moves this much in highsec", tripsOf(FREIGHTER_M3));
  }

  const isk = n => {
    const a = Math.abs(n || 0);
    if (a >= 1e9) return `${(n / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
    if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
    if (a >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
    return `${Math.round(n || 0)}`;
  };

  const api = { WHERE, GROUPS, groupItems, shipContents, filterSort, sourcePicks, byStation, shipFor, isk };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReviewCore = api;
})(typeof self !== "undefined" ? self : this);
