/* Asset Review (Tools > Asset review): a full-screen module where trusted
   friends look through the owners' assets (Varg Soth and Serving Purpose)
   and recommend what to do with each item, or offer to buy it.

   Owners publish a snapshot of their assets outside wormhole space (Take
   snapshot); friends sign in with CCP asking for no scopes, so the relay
   learns only who they are, and pick items: a recommendation and how many.
   A submission is reviewed like a contract before it is final, and the
   units it covers leave the list for everyone else. Owners also get the
   clean-up plan: who buys what, what to sell where, what to move to the
   wormhole home or the Hek base, and which ship to fly for each pickup.
   The relay side is worker/review.js; the pure parts are review_core.js. */
"use strict";

const RV_HEK = { station: 60005686, system: "Hek", label: "Hek VIII - Moon 12 - Boundless Creation Factory" };
const RV_HOME_WH = "J170949";
const RV_DELIVERY = { pickup: "they pick it up where it is", courier: "courier contract to their station", contract: "item exchange contract where it is",
                      trade: "trade in person", other: "something else (see note)" };
const rv = { live: null, ident: null, pw: "", st: null, snap: null, alloc: {}, items: [], actions: {}, picks: new Map(),
             open: new Set(), tab: "items", shown: 200, subs: null, mine: null, busy: false };
const rvEl = id => document.getElementById(id);
const rvIsk = n => ReviewCore.isk(n);
const rvSec = s => (s === null || s === undefined ? "" : `<span class="rv-sec" style="color:${s >= 0.45 ? "#5fd38d" : s > 0 ? "#e8b04f" : "#ff6b5b"}">${(+s).toFixed(1)}</span>`);

function openReview(open) {
  const el = rvEl("review");
  el.hidden = !open;
  document.body.classList.toggle("rv-on", open);
  if (open) {
    if (location.hash !== "#review") history.replaceState(null, "", "#review");
    rvStart();
  } else if (location.hash === "#review") history.replaceState(null, "", location.pathname + location.search);
}

/* ---- who is looking -------------------------------------------------------- */
function rvIdentities() {
  const out = EveSSO.pilots().map(p => ({ kind: "pilot", id: p.id, name: p.name }));
  for (const r of EveSSO.reviewers()) if (!out.some(o => o.id === r.id)) out.push({ kind: "reviewer", id: r.id, name: r.name });
  return out;
}
const rvToken = () => (rv.ident.kind === "pilot" ? EveSSO.token(rv.ident.id) : EveSSO.reviewerToken(rv.ident.id));

async function rvCall(action, extra = {}) {
  const r = await fetch(`${reserves.relay}/review`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: await rvToken(), action, pw: rv.pw, ...extra }) });
  const d = await r.json().catch(() => ({ error: `relay answered ${r.status}` }));
  if (!r.ok || d.error) throw new Error(d.error || r.status);
  return d;
}

function rvMsg(html, bad = false) {
  const m = rvEl("rvMsg");
  m.innerHTML = html;
  m.classList.toggle("bad", bad);
  m.hidden = !html;
}

async function rvLiveInfo() {
  try { rv.live = await fetch(`${reserves.relay}/review/live`).then(r => r.json()); } catch { rv.live = { live: false, owners: [] }; }
  return rv.live;
}

async function rvStart() {
  rvMsg("Connecting…");
  rvEl("rvMain").hidden = true;
  if (!reserves.relay) { rvMsg("The asset review needs the Atlas relay.", true); return; }
  await rvLiveInfo();
  const ids = rvIdentities();
  const sel = rvEl("rvWho");
  if (!rv.ident || !ids.some(i => i.id === rv.ident.id)) {
    rv.ident = ids.find(i => rv.live.owners.includes(i.id)) || ids.find(i => i.kind === "reviewer") || ids[0] || null;
  }
  sel.innerHTML = ids.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join("");
  sel.hidden = ids.length < 2;
  if (rv.ident) sel.value = rv.ident.id;
  rvEl("rvLogin").hidden = false;
  if (!rv.ident) {
    rvMsg(`<b>Sign in with EVE to look through the assets.</b><br>This login asks CCP for nothing but your character's name,
      so your recommendations and offers are recorded under it. <button class="h-go" id="rvLogin2">Log in with EVE</button>`);
    rvEl("rvLogin2").onclick = rvLogin;
    return;
  }
  try { rv.st = await rvCall("state"); } catch (e) { rvMsg(`Could not reach the review: ${esc(e.message)}`, true); return; }
  rvEl("rvMe").textContent = rv.st.owner ? `${rv.st.me} (owner)` : rv.st.me;
  rvEl("rvOwnerBar").hidden = !rv.st.owner;
  rvEl("rvLiveBtn").textContent = rv.st.live ? "Close review to friends" : "Open review to friends";
  rvEl("rvStage").textContent = rv.st.stage === "test" ? "testing: owners only" : rv.st.live ? "open to friends" : "closed";
  rvEl("rvStage").className = `rv-badge ${rv.st.stage === "test" ? "test" : rv.st.live ? "on" : ""}`;
  rvEl("rvTabPlan").hidden = rvEl("rvTabAll").hidden = !rv.st.owner;
  if (!rv.st.canView) {
    rvMsg(rv.st.stage === "test" ? "The asset review is still being tested. Check back soon." : "The asset review is closed right now.");
    return;
  }
  if (rv.st.needPassword && !rv.pw) {
    try { rv.pw = sessionStorage.getItem("atlas.review.pw") || ""; } catch { /* none */ }
  }
  if (rv.st.needPassword && !rv.pw) { rvAskPassword(); return; }
  await rvLoad();
}

function rvAskPassword(bad = "") {
  rvMsg(`<b>Password</b><br><input type="password" id="rvPw" autocomplete="off" placeholder="the password you were given"> <button class="h-go" id="rvPwGo">Open</button>` +
        (bad ? `<div class="pl-err">${esc(bad)}</div>` : ""));
  const go = () => { rv.pw = rvEl("rvPw").value; try { sessionStorage.setItem("atlas.review.pw", rv.pw); } catch { /* private */ } rvLoad(); };
  rvEl("rvPwGo").onclick = go;
  rvEl("rvPw").onkeydown = e => { if (e.key === "Enter") go(); };
  rvEl("rvPw").focus();
}

function rvLogin() {
  history.replaceState(null, "", "#review");
  EveSSO.login([], { reviewer: true });
}

async function rvLoad() {
  rvMsg("Loading the assets…");
  try {
    const v = await rvCall("view");
    rv.snap = v.snap; rv.alloc = v.alloc; rv.actions = v.actions;
  } catch (e) {
    if (/password/i.test(e.message)) { rv.pw = ""; try { sessionStorage.removeItem("atlas.review.pw"); } catch { /* */ } rvAskPassword(e.message); return; }
    rvMsg(esc(e.message), true);
    return;
  }
  /* an unsent draft from this browser comes back, minus anything no longer open */
  if (!rv.picks.size) {
    try {
      const keys = new Set(Object.keys(rv.snap.types));
      for (const p of JSON.parse(localStorage.getItem(`atlas.review.draft.${rv.ident.id}`)) || []) if (keys.has(p.key)) rv.picks.set(p.key, p);
    } catch { /* none */ }
  }
  rvMsg("");
  rvEl("rvMain").hidden = false;
  rvFillFilters();
  rvRebuild();
  rvTab(rv.tab);
}

/* ---- the item list ---------------------------------------------------------- */
function rvRebuild() {
  /* units the viewer has picked but not submitted are set aside in their own view */
  const mine = {};
  for (const p of rv.picks.values()) mine[p.key] = (mine[p.key] || 0) + p.qty;
  const alloc = { ...rv.alloc };
  rv.items = ReviewCore.groupItems(rv.snap, alloc);
  for (const g of rv.items) g.picked = mine[g.key] || 0;
  const tot = rv.items.reduce((a, g) => a + g.value, 0);
  const left = rv.items.filter(g => g.left > 0).length;
  rvEl("rvSnapInfo").textContent = `Snapshot of ${rv.snap.pilots.map(p => p[1]).join(" and ")}, taken ${new Date(rv.snap.at).toLocaleString()}` +
    ` · ${left.toLocaleString()} kinds of items still open, about ${rvIsk(tot)} ISK`;
  rvDrawItems();
  rvDrawTray();
}

function rvFillFilters() {
  const cats = new Map();
  const cnames = (typeof market !== "undefined" && market.meta && market.meta.cats) || {};
  for (const t of Object.values(rv.snap.types)) cats.set(t[1], cnames[t[1]] || `category ${t[1]}`);
  rvEl("rvCat").innerHTML = `<option value="">All kinds</option>` +
    [...cats].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("");
  const sys = [...new Set(Object.values(rv.snap.places).map(p => p[2]))].sort();
  rvEl("rvPlace").innerHTML = `<option value="">All locations</option><option value="multi">Multi-Systems only</option>` +
    sys.map(s => `<option>${esc(s)}</option>`).join("");
  rvEl("rvPilot").innerHTML = `<option value="">Both pilots</option>` + rv.snap.pilots.map((p, i) => `<option value="${i}">${esc(p[1])}</option>`).join("");
}

function rvFilter() {
  return { text: rvEl("rvText").value, cat: rvEl("rvCat").value, place: rvEl("rvPlace").value, pilot: rvEl("rvPilot").value,
           minValue: (+rvEl("rvMin").value || 0) * 1e6, hideSet: rvEl("rvHideSet").checked,
           sort: rvEl("rvSort").value, dir: rvEl("rvDir").dataset.dir };
}

function rvActionOptions(sel) {
  return `<option value="">recommend…</option>` + Object.entries(rv.actions).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(v)}</option>`).join("");
}

function rvDrawItems() {
  const list = ReviewCore.filterSort(rv.items, rvFilter());
  const show = list.slice(0, rv.shown);
  const rows = show.map(g => {
    const p = rv.picks.get(g.key) || {};
    const avail = g.left - (g.picked || 0) + (p.qty || 0);
    const open = rv.open.has(g.key);
    return `<tr class="rv-row${g.left === 0 ? " done" : ""}${p.action ? " picked" : ""}${open ? " open" : ""}" data-key="${g.key}">
      <td class="rv-name">${esc(g.name)}${g.bpc ? ' <span class="rv-tag">copy</span>' : ""}</td>
      <td class="num">${g.left.toLocaleString()}${g.set ? `<span class="m-meta"> / ${g.total.toLocaleString()}</span>` : ""}</td>
      <td class="num">${g.each ? rvIsk(g.each) : "—"}</td>
      <td class="num">${g.value ? rvIsk(g.value) : "—"}</td>
      <td>${g.multi ? `<b>Multi-Systems</b> <span class="m-meta">(${g.systems.size})</span>` : `${esc(g.location)} ${rvSec(g.sec)}`}</td>
      <td class="rv-ctl">${avail > 0 || p.action ? `<select class="rv-act">${rvActionOptions(p.action)}</select>` : '<span class="m-meta">all decided</span>'}</td>
      <td class="rv-ctl">${p.action ? `<input class="rv-qty" type="number" min="1" max="${avail}" value="${p.qty}"> <span class="m-meta">of ${avail}</span>` : ""}</td>
      <td class="rv-ctl">${p.action === "offer" ? `<input class="rv-price" type="number" min="0" step="any" value="${p.price ?? ""}" placeholder="ISK each"> <span class="rv-offer-total">${rvOfferTotal(p)}</span>` : ""}</td>
    </tr>${open ? `<tr class="rv-detail"><td colspan="8">${rvDetail(g)}</td></tr>` : ""}`;
  }).join("");
  rvEl("rvRows").innerHTML = rows || `<tr><td colspan="8" class="m-meta">Nothing matches.</td></tr>`;
  rvEl("rvMore").hidden = list.length <= rv.shown;
  rvEl("rvMore").textContent = `Show more (${(list.length - rv.shown).toLocaleString()} more)`;
  rvEl("rvCount").textContent = `${list.length.toLocaleString()} items listed`;
}

/* the dropdown: every system and station holding the item, and what each ship holding it carries */
function rvDetail(g) {
  const bySys = new Map();
  for (const p of g.places.values()) {
    if (!bySys.has(p.sysName)) bySys.set(p.sysName, { sec: p.sec, region: p.region, qty: 0, places: [] });
    const s = bySys.get(p.sysName);
    s.qty += p.qty; s.places.push(p);
  }
  let html = "";
  for (const [name, s] of [...bySys].sort((a, b) => b[1].qty - a[1].qty)) {
    html += `<div class="rv-sys"><b>${esc(name)}</b> ${rvSec(s.sec)} <span class="m-meta">${esc(s.region || "")} · ${s.qty.toLocaleString()}</span>`;
    for (const p of s.places) {
      html += `<div class="rv-place">${esc(p.name)} <span class="m-meta">· ${p.qty.toLocaleString()}</span><ul>`;
      for (const e of p.entries) {
        const ship = rv.snap.ships[e.holder];
        const shipLabel = ship ? `${esc((rv.snap.types[ship[0]] || ["ship"])[0])}${ship[1] ? ` “${esc(ship[1])}”` : ""}` : "";
        const where = e.where === "ship" ? "assembled ship"
          : ship ? `${ReviewCore.WHERE[e.where]}${e.where === "fitted" ? " on" : ""} ${shipLabel}`.replace("in a ship's hold", "in the hold of").replace("in a drone bay", "in the drone bay of")
          : e.where === "container" ? `in container${rv.snap.conts[e.holder] ? ` “${esc(rv.snap.conts[e.holder])}”` : ""}` : "in the hangar";
        const subId = `${g.key}:${e.holder}`;
        html += `<li>${e.qty.toLocaleString()} · ${esc(e.pilot)} · ${where}` +
          (ship ? ` <button class="pl-link rv-sub" data-sub="${subId}">${rv.open.has(subId) ? "hide" : "show"} what this ship holds</button>` : "") +
          (ship && rv.open.has(subId) ? rvShipList(e.holder) : "") + `</li>`;
      }
      html += `</ul></div>`;
    }
    html += `</div>`;
  }
  return `<div class="rv-detail-in">${html}<div class="m-meta">Right-click any item for its info; double-click for galaxy-wide market prices.</div></div>`;
}

function rvShipList(shipId) {
  const items = ReviewCore.shipContents(rv.snap, shipId);
  if (!items.length) return `<div class="m-meta">Empty: nothing fitted or carried.</div>`;
  return `<table class="h-tab rv-ship"><tr><th>item</th><th>qty</th><th></th></tr>` +
    items.map(i => `<tr class="rv-info" data-key="${i.key}"><td>${esc(i.name)}</td><td>${i.qty.toLocaleString()}</td><td class="m-meta">${i.where === "fitted" ? "fitted" : i.where === "drones" ? "drone bay" : "hold"}</td></tr>`).join("") + `</table>`;
}

/* "= 9.00M total" beside an offer's price each */
const rvOfferTotal = p => (+p.price > 0 && p.qty ? `= ${fmtPrice(+p.price * p.qty)} total` : "");

function rvSetPick(key, patch) {
  const g = rv.items.find(x => x.key === key);
  if (!g) return;
  const cur = rv.picks.get(key) || { key, qty: 0 };
  const next = { ...cur, ...patch };
  if (!next.action) rv.picks.delete(key);
  else {
    const avail = g.left;
    next.qty = Math.max(1, Math.min(avail, Math.floor(+next.qty || avail)));
    rv.picks.set(key, next);
  }
  rvSaveDraft();
}

function rvSaveDraft() {
  try { localStorage.setItem(`atlas.review.draft.${rv.ident.id}`, JSON.stringify([...rv.picks.values()])); } catch { /* */ }
  rvDrawTray();
}

function rvDrawTray() {
  const picks = [...rv.picks.values()];
  const val = picks.reduce((a, p) => { const g = rv.items.find(x => x.key === p.key); return a + (g ? g.each * p.qty : 0); }, 0);
  rvEl("rvTrayText").textContent = picks.length
    ? `${picks.length} item${picks.length === 1 ? "" : "s"} picked · about ${rvIsk(val)} ISK`
    : "Pick a recommendation on any item, then review and submit.";
  rvEl("rvReviewBtn").disabled = !picks.length;
  rvEl("rvClearPicks").hidden = !picks.length;
}

/* ---- market details (double-click) -------------------------------------------- */
async function rvMarket(g) {
  const box = rvEl("rvModal");
  box.hidden = false;
  rvEl("rvModalBody").innerHTML = `<h3>${esc(g.name)}</h3><p class="m-meta" id="rvMkSum">Searching every region…</p><div id="rvMk"></div>`;
  if (g.bpc) { rvEl("rvMkSum").textContent = "Blueprint copies are not sold on the market; look for them in contracts."; return; }
  const [sells, buys] = await Promise.all(["sell", "buy"].map(side => fetchItemOrders(g.tid, side,
    (n, of) => { rvEl("rvMkSum").textContent = `Searching every region: ${n} of ${of}…`; })));
  const row = o => {
    const s = state.byId.get(o.system_id) || {};
    const st = o.location_id > 1e12
      ? (sell.structNames.get(o.location_id) || ((market.structures || {})[o.location_id] || [])[0] || `Player structure in ${s.name || "?"}`)
      : (stationName(o.location_id) || `Station in ${s.name || "?"}`);
    return `<tr><td class="num">${fmtPrice(o.price)}</td><td class="num">${o.volume_remain.toLocaleString()}</td>` +
      `<td class="rv-st" title="${esc(st)}">${esc(st)}</td><td class="rv-sy">${esc(s.name || "")} ${rvSec(s.sec)}</td></tr>`;
  };
  const top = (list, dir) => list.sort((a, b) => dir * (a.price - b.price)).slice(0, 15);
  const vol = l => l.reduce((a, o) => a + o.volume_remain, 0);
  rvEl("rvMkSum").textContent = `${sells.length} sell orders (${vol(sells).toLocaleString()} units) and ${buys.length} buy orders across the galaxy, live from CCP. ` +
    `Estimated value used in the list: ${fmtPrice(g.each)} ISK each.`;
  rvEl("rvMk").innerHTML = `<div class="rv-mk"><div><h4>Cheapest sellers</h4><table class="h-tab rv-mkt"><colgroup><col class="c-p"><col class="c-q"><col><col class="c-s"></colgroup><tr><th>price</th><th>qty</th><th>station</th><th>system</th></tr>${top(sells, 1).map(row).join("")}</table></div>` +
    `<div><h4>Best buyers</h4><table class="h-tab rv-mkt"><colgroup><col class="c-p"><col class="c-q"><col><col class="c-s"></colgroup><tr><th>price</th><th>qty</th><th>station</th><th>system</th></tr>${top(buys, -1).map(row).join("")}</table></div></div>` +
    `<button class="pl-link" id="rvToFind">Open in Find item (with contracts and distances)</button>`;
  rvEl("rvToFind").onclick = () => {
    openReview(false);
    openMarket(true);
    market.item = [g.tid, g.name];
    rvEl("mItem").value = g.name;
    runMarketSearch();
  };
}

function rvInfo(key) {
  const g = rv.items.find(x => x.key === key);
  const t = rv.snap.types[key] || [];
  rvEl("rvModal").hidden = false;
  ItemInfo.render(rvEl("rvModalBody"), +String(key).replace("c", ""), {
    bpc: /c$/.test(key), est: t[2] || 0, buy: t[3] || 0, count: g ? g.total : undefined, left: g ? g.left : undefined,
    onMarket: g ? () => rvMarket(g) : null });
}

/* ---- submit, like a contract: review, then confirm ------------------------------ */
function rvReview() {
  const picks = [...rv.picks.values()];
  const offers = picks.filter(p => p.action === "offer");
  const byAct = new Map();
  for (const p of picks) { if (!byAct.has(p.action)) byAct.set(p.action, []); byAct.get(p.action).push(p); }
  const name = k => (rv.items.find(g => g.key === k) || { name: k }).name;
  let html = `<h3>Review your recommendations</h3>`;
  if (rv.st.owner) html += `<p class="rv-badge test">You are an owner: this is a test. It is recorded as a test, sets items aside only in the owners' view, and can be cleared from the owner bar.</p>`;
  for (const [act, list] of byAct) {
    html += `<h4>${esc(rv.actions[act])}</h4><table class="h-tab"><tr><th>item</th><th>qty</th>${act === "offer" ? "<th>offer each</th><th>total</th>" : "<th>est. value</th>"}<th>note</th></tr>` +
      list.map(p => {
        const g = rv.items.find(x => x.key === p.key) || { each: 0 };
        return `<tr><td>${esc(name(p.key))}</td><td>${p.qty.toLocaleString()}</td>` +
          (act === "offer" ? `<td>${fmtPrice(+p.price || 0)}</td><td>${fmtPrice((+p.price || 0) * p.qty)}</td>` : `<td>${rvIsk(g.each * p.qty)}</td>`) +
          `<td><input class="rv-note" data-key="${p.key}" maxlength="200" value="${esc(p.note || "")}" placeholder="optional"></td></tr>`;
      }).join("") + `</table>`;
  }
  if (offers.length) {
    const total = offers.reduce((a, p) => a + (+p.price || 0) * p.qty, 0);
    html += `<h4>Delivery for your offers (${fmtPrice(total)} ISK in all)</h4>
      <div class="h-grid"><label for="rvDelWhere">where</label><input id="rvDelWhere" maxlength="120" placeholder="station or system you want them in"><span></span>
      <label for="rvDelHow">how</label><select id="rvDelHow">${Object.entries({ pickup: "I pick it up where it is", courier: "Courier contract to my station", contract: "Item exchange contract where it is", trade: "Trade in person", other: "Something else (see note)" }).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select><span></span></div>`;
  }
  html += `<label class="pl-lab" for="rvNote">Anything else for Daniel?</label><textarea id="rvNote" rows="2" maxlength="600"></textarea>
    <label class="rv-agree"><input type="checkbox" id="rvAgree"> I have checked the items and quantities above${offers.length ? ", and I will pay what I offered if Daniel accepts" : ""}.</label>
    <div class="pl-bar"><button class="h-go" id="rvSubmit" disabled>Submit</button><button class="pl-link" id="rvBack">Back to the list</button></div>
    <div id="rvSubMsg" class="m-meta"></div>`;
  rvEl("rvModalBody").innerHTML = html;
  rvEl("rvModal").hidden = false;
  rvEl("rvAgree").onchange = e => { rvEl("rvSubmit").disabled = !e.target.checked; };
  rvEl("rvBack").onclick = () => { rvEl("rvModal").hidden = true; };
  rvEl("rvModalBody").querySelectorAll(".rv-note").forEach(i => i.oninput = () => { const p = rv.picks.get(i.dataset.key); if (p) p.note = i.value; });
  rvEl("rvSubmit").onclick = async () => {
    rvEl("rvSubmit").disabled = true;
    rvEl("rvSubMsg").textContent = "Submitting…";
    try {
      const body = { picks, note: rvEl("rvNote").value };
      if (offers.length) body.delivery = { where: rvEl("rvDelWhere").value, how: rvEl("rvDelHow").value };
      const { submission } = await rvCall("submit", body);
      rv.picks.clear();
      rvSaveDraft();
      rvEl("rvModalBody").innerHTML = `<h3>${submission.test ? "Acknowledged: test submission recorded" : "Submitted. Thank you!"}</h3>
        <p>${submission.picks.length} item${submission.picks.length === 1 ? "" : "s"} recorded under ${esc(submission.by.name)} at ${new Date(submission.at).toLocaleString()}.
        ${submission.test ? "It counts only in the owners' view; clear test entries from the owner bar." : "Those units are now set aside, so nobody else can pick them."}</p>
        <button class="h-go" id="rvDone">Back to the list</button>`;
      rvEl("rvDone").onclick = () => { rvEl("rvModal").hidden = true; };
      rv.mine = null; rv.subs = null;
      await rvLoad();
    } catch (e) {
      rvEl("rvSubMsg").textContent = e.message;
      rvEl("rvSubmit").disabled = false;
    }
  };
}

/* ---- tabs: items, my submissions, all (owner), clean-up plan (owner) ------------ */
function rvTab(t) {
  rv.tab = t;
  document.querySelectorAll("#review [data-rvtab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.rvtab === t)));
  rvEl("rvItems").hidden = t !== "items";
  rvEl("rvSide").hidden = t === "items";
  if (t === "mine") rvDrawSubs(true);
  if (t === "all") rvDrawSubs(false);
  if (t === "plan") rvDrawPlanControls();
}

async function rvDrawSubs(mine) {
  const box = rvEl("rvSide");
  box.innerHTML = `<p class="m-meta">Loading…</p>`;
  try {
    const subs = (await rvCall(mine ? "mine" : "all")).submissions;
    if (!subs.length) { box.innerHTML = `<p class="m-meta">${mine ? "You have not submitted anything yet." : "No submissions yet."}</p>`; return; }
    const name = k => (rv.snap.types[k] || [`item ${k}`])[0];
    box.innerHTML = (mine ? "" : `<p class="m-meta">Withdrawing a submission puts its items back in the list.</p>`) + subs.map(s => `
      <div class="rv-subm${s.test ? " test" : ""}"><div class="pl-bar"><b>${esc(s.by.name)}</b><span class="m-meta">${new Date(s.at).toLocaleString()}${s.test ? " · test" : ""}</span>
      ${mine ? "" : `<button class="pl-link rv-withdraw" data-id="${s.id}">Withdraw</button>`}</div>
      <table class="h-tab"><tr><th>item</th><th>qty</th><th>recommendation</th><th>offer each</th><th>note</th></tr>${s.picks.map(p =>
        `<tr><td>${esc(name(p.key))}</td><td>${p.qty.toLocaleString()}</td><td>${esc(rv.actions[p.action] || p.action)}</td>` +
        `<td>${p.price !== undefined ? fmtPrice(p.price) : ""}</td><td>${esc(p.note || "")}</td></tr>`).join("")}</table>
      ${s.delivery ? `<div class="m-meta">Delivery: ${esc(s.delivery.where)}: ${esc(RV_DELIVERY[s.delivery.how] || s.delivery.how)}</div>` : ""}${s.note ? `<div class="m-meta">Note: ${esc(s.note)}</div>` : ""}</div>`).join("");
    box.querySelectorAll(".rv-withdraw").forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await rvCall("withdraw", { id: b.dataset.id }); await rvLoad(); rvTab("all"); } catch (e) { b.textContent = e.message; }
    });
  } catch (e) { box.innerHTML = `<p class="pl-err">${esc(e.message)}</p>`; }
}

/* ---- owner: snapshot ----------------------------------------------------------- */
const RV_FLAG_FIT = /^(HiSlot|MedSlot|LoSlot|RigSlot|SubSystemSlot|ServiceSlot)/;
async function rvSnapshot() {
  const btn = rvEl("rvSnapBtn"), say = t => { rvEl("rvOwnerMsg").textContent = t; };
  const owners = EveSSO.pilots().filter(p => rv.live.owners.includes(p.id));
  if (!owners.length) { say("Sign in Varg Soth and Serving Purpose with Pilot login first: the snapshot reads their assets."); return; }
  btn.disabled = true;
  try {
    await loadTypeMeta(); await sellNames();
    if (!pilotState.prices || !pilotState.prices.size) {
      const rows = await EveSSO.esiPublic("/markets/prices");
      pilotState.prices = new Map(rows.map(r => [r.type_id, r.average_price || r.adjusted_price || 0]));
    }
    await loadHubBuy();
    const snap = { v: 1, pilots: [], types: {}, places: {}, ships: {}, conts: {}, rows: [] };
    const stations = stationSystem();
    const shipTypes = new Set(), allTids = new Set();
    const keyed = new Map();                          // "pi|loc|key|where|holder" -> row
    for (const [pi, p] of owners.entries()) {
      snap.pilots.push([p.id, p.name]);
      say(`Reading ${p.name}'s assets…`);
      const assets = await EveSSO.esi(p.id, `/characters/${p.id}/assets`);
      const byId = new Map(assets.map(a => [a.item_id, a]));
      const parents = new Set(assets.map(a => a.location_id));
      const cat = t => ((market.meta && market.meta.t[t]) || [])[1] || 0;
      const named = assets.filter(a => a.is_singleton && (cat(a.type_id) === 6 || parents.has(a.item_id))).map(a => a.item_id);
      const names = new Map();
      for (let i = 0; i < named.length; i += 1000) {
        try { for (const n of await EveSSO.esi(p.id, `/characters/${p.id}/assets/names`, { method: "POST", body: named.slice(i, i + 1000) })) names.set(n.item_id, n.name === "None" ? "" : n.name); }
        catch { /* names are a nicety */ }
      }
      /* the station or structure an item sits in, and what holds it */
      const top = a => { let t = a; while (byId.has(t.location_id)) t = byId.get(t.location_id); return t; };
      const structs = [...new Set(assets.map(top).filter(t => t.location_id > 1e12).map(t => t.location_id))];
      if (structs.length) await dockable(p.id, structs, { set textContent(v) { say(v); } });
      for (const a of assets) {
        const t = top(a), loc = t.location_id;
        const isStation = loc >= 60000000 && loc < 64000000;
        if (!isStation && !(loc > 1e12)) continue;                       // in space, asset safety, etc.
        const sys = isStation ? stations.get(loc) : sell.structSystems.get(loc);
        if (sys >= 31000000 && sys < 32000000) continue;                  // wormhole space stays out
        let where = "hangar", holder = 0;
        const isShip = cat(a.type_id) === 6 && a.is_singleton;
        if (isShip) { where = "ship"; holder = a.item_id; }
        else {
          let up = byId.get(a.location_id), child = a, ship = null;
          while (up) { if (cat(up.type_id) === 6) { ship = up; break; } child = up; up = byId.get(up.location_id); }
          if (ship) {
            holder = ship.item_id;
            const flag = child.location_flag || "";
            where = RV_FLAG_FIT.test(flag) ? "fitted" : /Drone|Fighter/.test(flag) ? "drones" : "cargo";
          } else if (byId.has(a.location_id)) { where = "container"; holder = a.location_id; }
        }
        if (parents.has(a.item_id) && a.is_singleton && !isShip) { snap.conts[a.item_id] = names.get(a.item_id) || ""; }
        const key = a.is_blueprint_copy ? `${a.type_id}c` : String(a.type_id);
        if (isShip) { snap.ships[a.item_id] = [key, names.get(a.item_id) || "", 0]; shipTypes.add(a.type_id); }
        allTids.add(a.type_id);
        if (!snap.places[loc]) {
          const s = state.byId.get(sys) || {};
          const name = isStation ? stationName(loc) : sell.structNames.get(loc);
          snap.places[loc] = [name || (isStation ? `station ${loc}` : "Player structure (no docking access)"), sys || 0,
                              s.name || "Unknown system", s.sec ?? null, s.region || ""];
        }
        const k = `${pi}|${loc}|${key}|${where}|${holder}`;
        const row = keyed.get(k);
        if (row) row[3] += a.quantity || 1;
        else { const r = [key, pi, loc, a.quantity || 1, where, holder]; keyed.set(k, r); snap.rows.push(r); }
      }
    }
    say("Naming and valuing items…");
    const tids = [...allTids];
    await nameTypes(tids);
    await loadVolumes(tids, { set textContent(v) { say(v); } });
    const groups = new Map();
    await Promise.all([...shipTypes].map(async t => { try { groups.set(t, (await EveSSO.esiPublic(`/universe/types/${t}`)).group_id); } catch { /* */ } }));
    for (const s of Object.values(snap.ships)) s[2] = groups.get(+String(s[0]).replace("c", "")) || 0;
    for (const r of snap.rows) {
      if (snap.types[r[0]]) continue;
      const tid = +String(r[0]).replace("c", ""), bpc = /c$/.test(r[0]);
      const name = (haul.names && haul.names.get(tid)) || sell.extraNames.get(tid) || `item ${tid}`;
      snap.types[r[0]] = [name, ((market.meta && market.meta.t[tid]) || [])[1] || 0,
                          bpc ? 0 : Math.round((pilotState.prices.get(tid) || 0) * 100) / 100,
                          bpc ? 0 : (assetsUi.hubBuy && assetsUi.hubBuy.get(tid)) || 0, assetsUi.vols.get(tid) || 0, tid];
    }
    say(`Publishing ${snap.rows.length.toLocaleString()} stacks…`);
    const r = await rvCall("snapshot", { snap });
    say(`Snapshot published: ${r.keys.toLocaleString()} kinds of items. Recommendations already made stay as they are.`);
    await rvLoad();
  } catch (e) { say(`Snapshot failed: ${e.message}`); }
  btn.disabled = false;
}

/* ---- owner: the clean-up plan ---------------------------------------------------- */
function rvSysByName(name) {
  for (const s of state.byId.values()) if (s.name.toLowerCase() === String(name).trim().toLowerCase()) return s;
  return null;
}
function rvOwnedShips() {
  return Object.entries(rv.snap.ships).map(([id, s]) => {
    const row = rv.snap.rows.find(r => r[5] === +id && r[4] === "ship");
    const place = row ? rv.snap.places[row[2]] : null;
    return { name: `${(rv.snap.types[s[0]] || ["ship"])[0]}${s[1] ? ` “${s[1]}”` : ""}`, group: s[2], place: place ? `${place[0]}` : "" };
  });
}

function rvDrawPlanControls() {
  const d = typeof pilotState !== "undefined" && pilotState.data.get(pilotState.active);
  const here = d && d.loc ? sysName(d.loc.system) : "Jita";
  rvEl("rvSide").innerHTML = `<h3>Clean-up plan</h3>
    <p class="m-meta">Built from every submission. Items are taken from hangars first, then containers and holds, and fitted modules last.</p>
    <div class="h-grid"><label for="rvFrom">start from</label><input id="rvFrom" value="${esc(here)}"><span></span>
      <label for="rvReach">sell within</label><input id="rvReach" type="number" min="0" value="15"><span>jumps</span></div>
    <label class="rv-agree"><input type="checkbox" id="rvHs" checked> Highsec only</label>
    <label class="rv-agree"><input type="checkbox" id="rvTests" checked> Include test submissions</label>
    <div class="pl-bar"><button class="h-go" id="rvPlanGo">Build the plan</button></div>
    <div id="rvPlanOut"></div>`;
  rvEl("rvPlanGo").onclick = rvPlan;
}

function rvStationLabel(loc) {
  const p = rv.snap.places[loc] || ["?", 0, "?", null];
  return `${esc(p[0])} <span class="m-meta">(${esc(p[2])} ${p[3] !== null ? (+p[3]).toFixed(1) : ""})</span>`;
}

const rvEst = k => { const t = rv.snap.types[k] || []; return t[2] || t[3] || 0; };
function rvLegs(stations, dest, opts) {
  const owned = rvOwnedShips();
  const destSys = dest ? dest.id : null;
  if (!stations.length) return `<p class="m-meta">Nothing to move: everything is already there.</p>`;
  return stations.sort((a, b) => b.value - a.value).map(st => {
    const pl = rv.snap.places[st.loc] || [];
    const sec = pl[3];
    const risky = sec === null || sec < 0.45 || (destSys && !bfs(pl[1], true).dist.has(destSys));
    /* assembled ships are flown over, not hauled */
    const flown = st.items.filter(i => i.where === "ship");
    const cargo = st.items.filter(i => i.where !== "ship");
    const m3 = cargo.reduce((a, i) => a + ((rv.snap.types[i.key] || [])[4] || 0) * i.qty, 0);
    const value = cargo.reduce((a, i) => a + rvEst(i.key) * i.qty, 0);
    let tip = "";
    if (cargo.length) {
      const ship = ReviewCore.shipFor({ m3, value, risky, wormhole: !!opts.wormhole }, owned);
      const mine = ship.mine.length ? ` You have: ${ship.mine.slice(0, 3).map(s => `${esc(s.name)}${s.place ? ` at ${esc(s.place)}` : ""}`).join("; ")}.` : "";
      tip += `<div class="rv-ship-tip"><b>Fly:</b> ${esc(ship.label)}${ship.trips > 1 ? ` (${ship.trips} trips)` : ""}. <span class="m-meta">${esc(ship.why)}.${mine}</span></div>`;
    }
    if (flown.length) tip += `<div class="rv-ship-tip"><b>Fly over yourself:</b> ${flown.map(i => esc(i.name)).join(", ")}${risky ? ` <span class="m-meta">(the route leaves highsec: go with a scout)</span>` : ""}</div>`;
    return `<div class="h-stop"><div class="h-stop-head"><b>Pick up</b> at ${rvStationLabel(st.loc)} · ${Math.round(m3).toLocaleString()} m³ to haul · about ${rvIsk(st.value)} ISK</div>
      ${tip}
      <table class="h-tab"><tr><th>item</th><th>qty</th><th>where</th><th>pilot</th>${opts.showBy ? "<th>suggested by</th>" : ""}</tr>${st.items.map(i =>
        `<tr><td>${esc(i.name)}</td><td>${i.qty.toLocaleString()}</td><td class="m-meta">${esc(ReviewCore.WHERE[i.where] || i.where)}</td><td class="m-meta">${esc(i.pilot)}</td>${opts.showBy ? `<td class="m-meta">${esc(i.by || "")}</td>` : ""}</tr>`).join("")}</table></div>`;
  }).join("");
}

async function rvPlan() {
  const out = rvEl("rvPlanOut");
  out.innerHTML = `<p class="m-meta">Reading submissions…</p>`;
  let subs;
  try { subs = (await rvCall("all")).submissions; } catch (e) { out.innerHTML = `<p class="pl-err">${esc(e.message)}</p>`; return; }
  if (!rvEl("rvTests").checked) subs = subs.filter(s => !s.test);
  const picks = subs.flatMap(s => s.picks.map(p => ({ ...p, by: s.by.name, delivery: s.delivery, sub: s.id, test: s.test })));
  if (!picks.length) { out.innerHTML = `<p class="m-meta">No recommendations yet.</p>`; return; }
  const origin = rvSysByName(rvEl("rvFrom").value) || rvSysByName("Jita");
  const hs = rvEl("rvHs").checked;
  const of = act => picks.filter(p => p.action === act);
  const name = k => (rv.snap.types[k] || [`item ${k}`])[0];
  let html = "";

  /* summary */
  html += `<h4>Summary</h4><table class="h-tab"><tr><th>recommendation</th><th>items</th><th>units</th><th>est. value</th></tr>` +
    Object.entries(rv.actions).map(([k, v]) => {
      const l = of(k);
      return l.length ? `<tr><td>${esc(v)}</td><td>${new Set(l.map(p => p.key)).size}</td><td>${l.reduce((a, p) => a + p.qty, 0).toLocaleString()}</td>` +
        `<td>${rvIsk(l.reduce((a, p) => a + rvEst(p.key) * p.qty, 0))}</td></tr>` : "";
    }).join("") + `</table>`;

  /* offers, by buyer */
  const offers = of("offer");
  if (offers.length) {
    html += `<h3>Sell to friends</h3>`;
    const buyers = new Map();
    for (const p of offers) { if (!buyers.has(p.by)) buyers.set(p.by, []); buyers.get(p.by).push(p); }
    for (const [buyer, list] of buyers) {
      const total = list.reduce((a, p) => a + p.price * p.qty, 0), estT = list.reduce((a, p) => a + rvEst(p.key) * p.qty, 0);
      const d = list[0].delivery || {};
      html += `<div class="rv-buyer"><h4>${esc(buyer)}: ${fmtPrice(total)} ISK offered <span class="m-meta">(estimated value ${rvIsk(estT)}${estT ? `, ${Math.round(100 * total / estT)}%` : ""})</span></h4>
        <div class="m-meta">Deliver to ${esc(d.where || "?")}: ${esc(RV_DELIVERY[d.how] || d.how || "?")}</div>
        <table class="h-tab"><tr><th>item</th><th>qty</th><th>offer each</th><th>est. each</th></tr>${list.map(p =>
          `<tr><td>${esc(name(p.key))}</td><td>${p.qty.toLocaleString()}</td><td>${fmtPrice(p.price)}</td><td class="m-meta">${fmtPrice(rvEst(p.key))}</td></tr>`).join("")}</table>
        ${rvLegs(ReviewCore.byStation(rv.snap, ReviewCore.sourcePicks(rv.snap, list)), rvSysByName(d.where), {})}</div>`;
    }
  }

  /* market sales */
  /* "sell to any buyer" goes on the market list too: whoever pays best, friends included */
  const sells = [...of("sell"), ...of("any")].filter(p => !/c$/.test(p.key));
  if (sells.length) {
    html += `<h3>Sell on the market, or to any buyer</h3><p class="m-meta">Pick these up, then sell along the route below${hs ? " (highsec only)" : ""}.
      Items marked "sell to any buyer" can also go to a friend or a contract if that pays more.</p>` +
      rvLegs(ReviewCore.byStation(rv.snap, ReviewCore.sourcePicks(rv.snap, sells)), origin, { showBy: true }) +
      `<div class="pl-bar"><button class="h-go" id="rvSellGo">Find the best buyers from ${esc(origin ? origin.name : "Jita")}</button></div><div id="rvSellOut"></div>`;
  }

  /* moves */
  const wh = of("wh"), hek = of("hek");
  if (wh.length) html += `<h3>Move to the wormhole home (${RV_HOME_WH})</h3><p class="m-meta">Bring them to the highsec or lowsec system your current connection opens into, then jump in.</p>` +
    rvLegs(ReviewCore.byStation(rv.snap, ReviewCore.sourcePicks(rv.snap, wh)), null, { wormhole: true, showBy: true });
  if (hek.length) html += `<h3>Move to the Hek base</h3><p class="m-meta">Drop off at ${esc(RV_HEK.label)}.</p>` +
    rvLegs(ReviewCore.byStation(rv.snap, ReviewCore.sourcePicks(rv.snap, hek)).filter(st => st.loc !== RV_HEK.station), rvSysByName(RV_HEK.system), { showBy: true });

  /* the rest: lists by station */
  for (const act of ["use", "tradein", "procsell", "gf", "keep"]) {
    const l = of(act);
    if (!l.length) continue;
    html += `<h3>${esc(rv.actions[act])}</h3>` + ReviewCore.byStation(rv.snap, ReviewCore.sourcePicks(rv.snap, l)).map(st =>
      `<div class="h-stop"><div class="h-stop-head">${rvStationLabel(st.loc)} · ${Math.round(st.m3).toLocaleString()} m³</div><table class="h-tab"><tr><th>item</th><th>qty</th><th>where</th><th>suggested by</th><th>note</th></tr>${st.items.map(i =>
        `<tr><td>${esc(i.name)}</td><td>${i.qty.toLocaleString()}</td><td class="m-meta">${esc(ReviewCore.WHERE[i.where] || i.where)}</td><td class="m-meta">${esc(i.by || "")}</td><td></td></tr>`).join("")}</table></div>`).join("");
  }
  out.innerHTML = html;

  const go = rvEl("rvSellGo");
  if (go) go.onclick = async () => {
    go.disabled = true;
    const items = new Map();
    for (const p of sells) { const t = +p.key; items.set(t, (items.get(t) || 0) + p.qty); }
    const sum = rvEl("rvSellOut");
    sum.textContent = "Checking buyers…";
    try {
      await sellNames(); await nameTypes([...items.keys()]);
      const res = await computeSale(items, origin, { hs, reach: Math.max(0, +rvEl("rvReach").value || 15), minStop: 0, structs: true }, sum);
      const rate = sellTax();
      const where = s => esc(s.station > 1e12 ? (sell.structNames.get(s.station) || `player station ${s.station}`) : (stationName(s.station) || sysName(s.system)));
      sum.innerHTML = `<p><b>${fmtPrice(res.gross * (1 - rate))} ISK</b> after ${(rate * 100).toFixed(1)}% sales tax, ${res.route.jumps === Infinity ? "?" : res.route.jumps} jumps from ${esc(origin.name)}.</p>` +
        res.route.stops.map((s, i) => `<div class="h-stop"><div class="h-stop-head"><span class="h-n sell">${i + 1}</span><b>${s.lines.length ? "Sell" : "Drop off"}</b> at ${where(s)} <span class="m-meta">(${s.jumps === Infinity ? "no route" : `${s.jumps} jumps`})</span></div>` +
          (s.lines.length ? `<table class="h-tab"><tr><th>item</th><th>qty</th><th>each</th></tr>${s.lines.map(l => `<tr><td>${esc(sellName(l.type_id))}</td><td>${l.qty.toLocaleString()}</td><td>${fmtPrice(l.price)}</td></tr>`).join("")}</table>` : "") + `</div>`).join("") +
        (res.left.size ? `<p class="m-meta">No buyer within reach for: ${[...res.left].map(([t, q]) => `${esc(sellName(t))} ×${q}`).join(", ")}. Leave them in Jita for a sell order.</p>` : "");
    } catch (e) { sum.textContent = `Could not plan the sale: ${e.message}`; }
    go.disabled = false;
  };
}

/* ---- wiring --------------------------------------------------------------------- */
function wireReview() {
  rvEl("rvClose").onclick = () => openReview(false);
  rvEl("rvWho").onchange = e => { rv.ident = rvIdentities().find(i => String(i.id) === e.target.value); rv.picks.clear(); rv.pw = ""; rvStart(); };
  rvEl("rvLogin").onclick = rvLogin;
  ["rvText", "rvMin"].forEach(id => rvEl(id).oninput = () => { rv.shown = 200; clearTimeout(rv.t); rv.t = setTimeout(rvDrawItems, 200); });
  ["rvCat", "rvPlace", "rvPilot", "rvSort", "rvHideSet"].forEach(id => rvEl(id).onchange = () => { rv.shown = 200; rvDrawItems(); });
  rvEl("rvDir").onclick = e => { e.target.dataset.dir = e.target.dataset.dir === "asc" ? "desc" : "asc"; e.target.textContent = e.target.dataset.dir === "asc" ? "▲" : "▼"; rvDrawItems(); };
  rvEl("rvMore").onclick = () => { rv.shown += 300; rvDrawItems(); };
  document.querySelectorAll("#review [data-rvtab]").forEach(b => b.onclick = () => rvTab(b.dataset.rvtab));
  rvEl("rvModalClose").onclick = () => { rvEl("rvModal").hidden = true; };
  rvEl("rvReviewBtn").onclick = rvReview;
  rvEl("rvClearPicks").onclick = () => { rv.picks.clear(); rvSaveDraft(); rvRebuild(); };
  rvEl("rvSnapBtn").onclick = rvSnapshot;
  rvEl("rvLiveBtn").onclick = async () => {
    try { const r = await rvCall("live", { on: !rv.st.live }); rv.st.live = r.live; rvStart(); } catch (e) { rvEl("rvOwnerMsg").textContent = e.message; }
  };
  rvEl("rvClearTests").onclick = async () => {
    try { const r = await rvCall("clear-tests"); rvEl("rvOwnerMsg").textContent = `Cleared ${r.removed} test submission${r.removed === 1 ? "" : "s"}.`; await rvLoad(); }
    catch (e) { rvEl("rvOwnerMsg").textContent = e.message; }
  };
  const rows = rvEl("rvRows");
  let clickTimer = null;
  rows.addEventListener("click", e => {
    const sub = e.target.closest(".rv-sub");
    if (sub) { e.stopPropagation(); rv.open.has(sub.dataset.sub) ? rv.open.delete(sub.dataset.sub) : rv.open.add(sub.dataset.sub); rvDrawItems(); return; }
    const tr = e.target.closest("tr.rv-row");
    if (!tr || e.target.closest(".rv-ctl")) return;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { const k = tr.dataset.key; rv.open.has(k) ? rv.open.delete(k) : rv.open.add(k); rvDrawItems(); }, 220);
  });
  rows.addEventListener("dblclick", e => {
    const tr = e.target.closest("tr.rv-row");
    if (!tr || e.target.closest(".rv-ctl")) return;
    clearTimeout(clickTimer);
    const g = rv.items.find(x => x.key === tr.dataset.key);
    if (g) rvMarket(g);
  });
  /* right-click: the item's info, like Show Info in the game */
  rows.addEventListener("contextmenu", e => {
    const tr = e.target.closest("tr.rv-info, tr.rv-row");
    if (!tr || e.target.closest("input, select")) return;
    e.preventDefault();
    rvInfo(tr.dataset.key);
  });
  /* keep the offer total current while typing */
  rows.addEventListener("input", e => {
    const tr = e.target.closest("tr.rv-row");
    if (!tr || !(e.target.classList.contains("rv-price") || e.target.classList.contains("rv-qty"))) return;
    const out = tr.querySelector(".rv-offer-total");
    if (!out) return;
    const price = +(tr.querySelector(".rv-price") || {}).value || 0, qty = +(tr.querySelector(".rv-qty") || {}).value || 0;
    out.textContent = rvOfferTotal({ price, qty });
  });
  rows.addEventListener("change", e => {
    const tr = e.target.closest("tr.rv-row");
    if (!tr) return;
    const k = tr.dataset.key;
    if (e.target.classList.contains("rv-act")) rvSetPick(k, { action: e.target.value, qty: (rv.picks.get(k) || {}).qty });
    if (e.target.classList.contains("rv-qty")) rvSetPick(k, { qty: e.target.value });
    if (e.target.classList.contains("rv-price")) rvSetPick(k, { price: +e.target.value });
    rvRebuild();
  });
  /* a shared link (…/eve-assistant/#review) opens the review once the map data is in */
  if (location.hash === "#review") {
    const wait = setInterval(() => { if (typeof state !== "undefined" && state.byId && state.byId.size && reserves.relay) { clearInterval(wait); openReview(true); } }, 300);
  }
  /* the Tools menu shows the entry while the review is open to friends, or to an owner */
  setTimeout(async () => {
    if (!reserves.relay) return;
    const live = await rvLiveInfo();
    const owner = EveSSO.pilots().some(p => live.owners.includes(p.id));
    const btn = document.querySelector('[data-tool="review"]');
    if (btn) btn.hidden = !(owner || (live.live && live.stage === "open") || EveSSO.reviewers().length);
  }, 2500);
}
wireReview();
