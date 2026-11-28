/* Item info, like the game's Show Info window: description, attributes,
   required skills and the basics (group, volume, mass, capacity), read from
   CCP's public type and dogma data. Used by the Asset Review (right-click an
   item). Attribute definitions are cached for a week in this browser.

   ItemInfo.render(el, typeId, extra) fills el; extra: {bpc, est, buy, count, left, onMarket}.
   The pure helpers (clean, fmtAttr, section, skillsOf) are exported for tests. */
(function (root) {
  "use strict";

  const SKILL_ATTRS = [[182, 277], [183, 278], [184, 279], [1285, 1286], [1289, 1287], [1290, 1288]];
  const SKIP = new Set([182, 183, 184, 1285, 1289, 1290, 277, 278, 279, 1286, 1287, 1288, 633, 422]);
  const SIZE = { 1: "Small", 2: "Medium", 3: "Large", 4: "X-Large" };

  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* CCP descriptions carry game markup (<font>, <a href=showinfo:…>, <br>): keep the text and line breaks */
  function clean(desc) {
    return String(desc || "").replace(/\r/g, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n").trim();
  }

  const num = (v, d = 2) => {
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return r.toLocaleString(undefined, { maximumFractionDigits: d });
  };

  /* a value in the units CCP's dogma gives it; names: id -> name for type and group references */
  function fmtAttr(value, unitId, names = {}) {
    switch (unitId) {
      case 1: return `${num(value)} m`;
      case 2: return `${num(value, 0)} kg`;
      case 3: case 123: return `${num(value)} s`;
      case 9: return `${num(value)} m³`;
      case 10: return `${num(value)} m/s`;
      case 11: return `${num(value)} m/s²`;
      case 101: return `${num(value / 1000)} s`;
      case 104: return `${num(value, 3)} x`;
      case 105: case 121: return `${num(value)} %`;
      case 108: return `${num((1 - value) * 100)} %`;
      case 109: return `${num((value - 1) * 100)} %`;
      case 111: return `${num((1 - value) * 100)} %`;
      case 113: return `${num(value, 0)} HP`;
      case 114: return `${num(value)} GJ`;
      case 115: return names[`g${value}`] || `group ${value}`;
      case 116: return names[`t${value}`] || `item ${value}`;
      case 117: return SIZE[value] || String(value);
      case 118: return `${num(value, 0)} ore units`;
      case 124: case 127: return `${num(value)} %`;
      case 126: return `${num(value)} ly`;
      case 128: return `${num(value)} Mbit/s`;
      case 129: return `${num(value)} hours`;
      case 133: return `${num(value, 0)} ISK`;
      case 135: return `${num(value)} AU`;
      case 137: return value ? "Yes" : "No";
      case 139: return `+${num(value)}`;
      case 140: return `Level ${num(value, 0)}`;
      case 205: return `${num(value)} %`;
      default: return num(value);
    }
  }

  /* which heading an attribute goes under, from its name (dogma has no categories in ESI) */
  function section(name) {
    const n = String(name).toLowerCase();
    if (/cpu|powergrid|power grid|calibration|slots?\b|hardpoints|fitting/.test(n)) return "Fitting";
    if (/^shield|shield (hp|capacity|recharge)/.test(n)) return "Shield";
    if (/^armor|armor hitpoints/.test(n)) return "Armor";
    if (/structure|hull|^hitpoints/.test(n)) return "Structure";
    if (/capacitor/.test(n)) return "Capacitor";
    if (/target|locked|scan resolution|signature|sensor|lock range/.test(n)) return "Targeting";
    if (/velocity|inertia|warp|agility|align/.test(n)) return "Propulsion";
    if (/drone|fighter|bandwidth/.test(n)) return "Drones";
    if (/resistance|resonance/.test(n)) return "Resistances";
    if (/damage|rate of fire|optimal|falloff|tracking|missile|explosion/.test(n)) return "Weapons";
    return "Other";
  }
  const ORDER = ["Fitting", "Structure", "Armor", "Shield", "Resistances", "Capacitor", "Targeting", "Propulsion", "Weapons", "Drones", "Other"];

  /* required skills from a type's dogma attributes: [[skillTypeId, level]] */
  function skillsOf(attrs) {
    const by = new Map((attrs || []).map(a => [a.attribute_id, a.value]));
    return SKILL_ATTRS.filter(([s]) => by.get(s)).map(([s, l]) => [by.get(s), by.get(l) || 1]);
  }

  /* ---- network (browser only) ---- */
  const ESI = "https://esi.evetech.net";
  const H = { "X-Compatibility-Date": "2025-09-30" };
  const get = path => fetch(`${ESI}${path}`, { headers: H }).then(r => { if (!r.ok) throw new Error(`CCP answered ${r.status}`); return r.json(); });
  const cache = { types: new Map(), groups: new Map(), cats: new Map(), attrs: null };
  const ATTR_KEY = "atlas.dogma.attrs.v1";

  function attrCache() {
    if (cache.attrs) return cache.attrs;
    try {
      const saved = JSON.parse(localStorage.getItem(ATTR_KEY));
      cache.attrs = saved && Date.now() - saved.at < 7 * 864e5 ? new Map(Object.entries(saved.a).map(([k, v]) => [+k, v])) : new Map();
    } catch { cache.attrs = new Map(); }
    return cache.attrs;
  }
  function saveAttrs() {
    try { localStorage.setItem(ATTR_KEY, JSON.stringify({ at: Date.now(), a: Object.fromEntries(cache.attrs) })); } catch { /* full or private */ }
  }
  async function pool(ids, fn, n = 12) {
    const list = [...ids];
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (list.length) await fn(list.shift()); }));
  }
  const typeOf = async id => { if (!cache.types.has(id)) cache.types.set(id, await get(`/universe/types/${id}`)); return cache.types.get(id); };
  const groupOf = async id => { if (!cache.groups.has(id)) cache.groups.set(id, await get(`/universe/groups/${id}`)); return cache.groups.get(id); };
  const catOf = async id => { if (!cache.cats.has(id)) cache.cats.set(id, await get(`/universe/categories/${id}`)); return cache.cats.get(id); };

  async function render(el, typeId, extra = {}) {
    el.innerHTML = `<p class="m-meta">Loading item info from CCP…</p>`;
    let t;
    try { t = await typeOf(typeId); } catch (e) { el.innerHTML = `<p class="pl-err">${esc(e.message)}</p>`; return; }
    const attrs = t.dogma_attributes || [];
    const known = attrCache();
    const missing = attrs.map(a => a.attribute_id).filter(id => !known.has(id));
    const [group] = await Promise.all([
      groupOf(t.group_id).catch(() => null),
      pool(missing, async id => {
        try { const d = await get(`/dogma/attributes/${id}`); known.set(id, [d.display_name || d.name || "", d.unit_id || 0, d.published ? 1 : 0]); }
        catch { known.set(id, ["", 0, 0]); }
      }),
    ]);
    if (missing.length) saveAttrs();
    const cat = group ? await catOf(group.category_id).catch(() => null) : null;
    /* names for skills and for attributes that point at other types or groups */
    const refs = new Map();
    const skills = skillsOf(attrs);
    for (const [s] of skills) refs.set(`t${s}`, s);
    for (const a of attrs) {
      const u = (known.get(a.attribute_id) || [])[1];
      if (u === 116 && a.value) refs.set(`t${a.value}`, a.value);
    }
    const names = {};
    const ids = [...new Set([...refs.values()])];
    if (ids.length) {
      try { for (const n of await fetch(`${ESI}/universe/names`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify(ids) }).then(r => r.json())) names[`t${n.id}`] = n.name; }
      catch { /* names are a nicety */ }
    }
    for (const a of attrs) {
      const u = (known.get(a.attribute_id) || [])[1];
      if (u === 115 && a.value && !names[`g${a.value}`]) { try { names[`g${a.value}`] = (await groupOf(a.value)).name; } catch { /* */ } }
    }
    const by = new Map(attrs.map(a => [a.attribute_id, a.value]));
    const tech = by.get(422), meta = by.get(633);

    /* attributes grouped like the game's Attributes tab */
    const sections = new Map();
    for (const a of attrs) {
      const [name, unit, pub] = known.get(a.attribute_id) || [];
      if (!pub || !name || SKIP.has(a.attribute_id)) continue;
      const s = section(name);
      if (!sections.has(s)) sections.set(s, []);
      sections.get(s).push([name, fmtAttr(a.value, unit, names)]);
    }
    const attrHtml = ORDER.filter(s => sections.has(s)).map(s => `<h4>${s}</h4><table class="h-tab ii-attr">${sections.get(s)
      .sort((x, y) => x[0].localeCompare(y[0])).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${esc(v)}</td></tr>`).join("")}</table>`).join("")
      || `<p class="m-meta">CCP lists no attributes for this item.</p>`;
    const skillHtml = skills.length
      ? `<ul class="ii-skills">${skills.map(([s, l]) => `<li>${esc(names[`t${s}`] || `skill ${s}`)} <b>${["", "I", "II", "III", "IV", "V"][l] || l}</b></li>`).join("")}</ul>
         <p class="m-meta">Only the skills this item needs directly; each of those can have its own prerequisites.</p>`
      : `<p class="m-meta">No skills needed to use this item.</p>`;
    const desc = clean(t.description);
    const isShip = group && group.category_id === 6;
    const img = `https://images.evetech.net/types/${typeId}/${extra.bpc ? "bpc" : isShip ? "render" : "icon"}?size=128`;
    const basics = [
      ["Volume", `${num(t.volume || 0)} m³`], t.packaged_volume && t.packaged_volume !== t.volume ? ["Packaged", `${num(t.packaged_volume)} m³`] : null,
      t.mass ? ["Mass", `${num(t.mass, 0)} kg`] : null, t.capacity ? ["Capacity", `${num(t.capacity)} m³`] : null,
      t.portion_size > 1 ? ["Portion size", num(t.portion_size, 0)] : null,
    ].filter(Boolean);
    el.innerHTML = `<div class="ii-head"><img src="${img}" alt="" width="96" height="96" loading="lazy" onerror="this.remove()">
        <div><h3>${esc(t.name)}${extra.bpc ? ' <span class="rv-tag">copy</span>' : ""}</h3>
        <div class="m-meta">${esc(group ? group.name : "")}${cat ? ` · ${esc(cat.name)}` : ""}${tech ? ` · Tech ${num(tech, 0)}` : ""}${meta ? ` · Meta ${num(meta, 0)}` : ""}</div>
        <div class="ii-basics">${basics.map(([k, v]) => `<span><span class="m-meta">${k}</span> ${esc(v)}</span>`).join("")}</div>
        ${extra.count !== undefined ? `<div class="ii-basics"><span><span class="m-meta">Owned</span> ${num(extra.count, 0)}</span><span><span class="m-meta">Still open</span> ${num(extra.left, 0)}</span>` +
          `<span><span class="m-meta">Est. each</span> ${extra.est ? num(extra.est, 0) + " ISK" : "—"}</span><span><span class="m-meta">Best hub buy</span> ${extra.buy ? num(extra.buy, 0) + " ISK" : "—"}</span></div>` : ""}
        </div></div>
      <div class="ii-tabs"><button data-ii="desc" aria-pressed="true">Description</button><button data-ii="attr">Attributes</button>
        <button data-ii="req">Requirements</button>${extra.onMarket ? `<button class="pl-link" id="iiMarket">Galaxy market prices</button>` : ""}</div>
      <div data-iip="desc" class="ii-pane">${desc ? desc.split("\n").map(p => `<p>${esc(p)}</p>`).join("") : '<p class="m-meta">No description.</p>'}</div>
      <div data-iip="attr" class="ii-pane" hidden>${attrHtml}</div>
      <div data-iip="req" class="ii-pane" hidden>${skillHtml}</div>`;
    el.querySelectorAll("[data-ii]").forEach(b => b.onclick = () => {
      el.querySelectorAll("[data-ii]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      el.querySelectorAll("[data-iip]").forEach(p => { p.hidden = p.dataset.iip !== b.dataset.ii; });
    });
    if (extra.onMarket) el.querySelector("#iiMarket").onclick = extra.onMarket;
  }

  const api = { render, clean, fmtAttr, section, skillsOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ItemInfo = api;
})(typeof self !== "undefined" ? self : this);
