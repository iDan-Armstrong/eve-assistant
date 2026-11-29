# eve-assistant: New Eden Atlas

![Status](https://img.shields.io/badge/status-in%20development-orange)
![License](https://img.shields.io/badge/license-MIT-green)

> **In development.** Live preview: <https://idan-armstrong.github.io/eve-assistant/>.
> Feedback is welcome via [Issues](https://github.com/iDan-Armstrong/eve-assistant/issues).
> Geography is current (Cradle of War era, incl. the new Exordium region);
> moons, belts and stations still come from CCP's June 2024 export until the
> next full SDE refresh.

An interactive star atlas of the EVE Online universe, built the way a GIS
professional builds a map: **5,485 real solar systems** as point features with
full attribute data, **6,989 stargate connections** as a line network,
**5,150 stations** joined to their systems by foreign key, the full celestial
hierarchy (**46,172 planets, 234,651 moons, 40,928 asteroid belts**, every
star), **820 ice-field systems**, **1,028 Jove Observatories**, and
**70 regions**.
It is a spatial / attribute / relational dataset rendered with the same tooling
(Leaflet, GeoJSON) used in production web GIS.

```
python serve.py        →  http://localhost:8800
```

Select any system and **enter it in 3D**: the orrery view renders the
system's real SDE geometry: star colored by its temperature, planets,
moons, belts, stargates and stations each at their true position
(directions preserved; radial distances log-compressed and bodies
enlarged, and the view says so). Jita's four stacked gates really do sit
within a thousandth of an AU of each other; the view fans their labels
instead of pretending otherwise.

Every body is skinned from its own data, with textures drawn by code (no
game art): stars take their colour from their temperature; planets are
drawn by type (gas bands, storm swirls, continents and oceans with clouds,
ice sheets, glowing lava and plasma, cratered barren rock, shattered
crust) and tinted by surface temperature; moons are cratered, bluer when
cold and browner when hot. Stations get a model in their empire's style
(a gold spire, stacked towers, a sphere and ring, a rusty scaffold) with
lit windows, and a light in the colour of their services, so the legend
still reads. The same body always looks the same: its id seeds its
texture. J-systems open in the same view from the J-Space Survey.

No build step, no framework, no account needed. The map is a static site:
the same `web/` folder deploys unchanged to GitHub Pages.

## Why EVE as a GIS subject

EVE Online's universe is a genuine geographic information system in disguise:
every location has coordinates (light years, projected from the game's X/Z
plane), attributes (security status, planets, moons, asteroid belts, stations,
trade-hub and border flags), and relationships (the stargate graph, the
region ‹ constellation ‹ system hierarchy). The Atlas treats it exactly like
survey data:

- **Spatial:** systems are GeoJSON `Point` features in a light-year CRS;
  stargate links are `LineString` features classified Dotlan-style
  (local / constellation / regional) by whether they cross a boundary,
  plus three special classes read from the SDE's own gate types and drawn
  distinctly: 48 smuggler routes, Pochven's 30 Triglavian conduits, and
  the 4 Jovian spokes that all converge on Zarzakh. The gate graph itself
  audits clean: 13,776 gates, none dangling, none one-way. The
  symbology is ready for the day that changes: a one-way link stores its
  geometry in travel order and renders with directional arrow markers
  (chevrons in a caution color) instead of a plain line.
- **Attribute:** click any system for its full record; security coloring
  uses the game's own 11-step ramp, so the map reads like the in-game one.
  In the 3D view every body opens a profile window with its complete
  attribute record, and stations are symbolized by service capability
  (clone bay, factory/lab, market, basic) resolved through the SDE's
  operation → services join. Planets carry their sovereignty power and
  workforce straight from the SDE's `planetResources` table. Two
  attributes are *not* in the SDE and are labeled as references: PI raw
  resources per planet type (stable game rules, from the EVE University
  wiki) and typical belt ores per system, computed from security band,
  empire quarter and the SDE's security class using EVE University's
  ore-distribution table, which its own editors flag as pre-Catalyst.
- **Relational:** the jump network is an edge list keyed by system ID;
  stations live in their own table (`stations.json`) with `systemId` as the
  foreign key; and the celestial hierarchy (region › system › star/planet ›
  moon) is sharded into one file per region, fetched lazily when a system
  in that region is first selected and joined client-side. That is the access
  pattern of a feature-service query, without a server. The info panel
  walks all of it: every neighbor one click away, stations listed per
  system (Jita shows all 15, 4-4 included), planets expandable to their
  moons and named asteroid belts with star class and temperature up top.
  Ice belts and gas clouds are deliberately absent: the static export
  confirms zero ice fields remain in the map (they became dynamic
  anomalies in 2013's Odyssey), and gas sites are scanner signatures.
  Both are runtime content, which is exactly the line between a basemap
  and a live layer. The sources cross-check:
  station counts derived from the universe tree match the station table in
  5,431 of 5,432 systems.

## Layers

Layers are built per player role. For industry there are two risk
layers (**Risk now** is the default); for PvP there are **PvP kills**,
**Ambush 30d** and **Ratting**; and **Security** shows the classic in-game
ramp. A **Route** planner sits on top of all of them.

| | **Risk now** ("should I undock?") | **Risk history** ("is this a bad neighborhood?") |
|---|---|---|
| Ganks (50%) | last 6 hours | last 30 days |
| Kills per traffic (25%) | last hour, CCP ESI | average hour over the collected days |
| Structural exposure (25%) | trade-route chokepoint × CONCORD response | same |

Ganks are zKillboard's `ganked` label (CONCORD-involved kills) hourly, plus
a one-time 30-day backfill from EVE Ref's raw killmail archives using the
same rule directly (`tools/gank_detect.py`: a highsec kill where an attacker
dies to CONCORD in the same system moments later). The system panel shows
both levels side by side with every input behind them.

The structural term is pure network analysis
(`tools/analyze_routes.py`): for the 10 trade-hub pairs (Jita, Amarr,
Dodixie, Rens, Hek) it counts the shortest highsec routes and measures the
share passing through each system, then weights by security (0.5 = slowest
CONCORD). With no kill data at all it independently ranks **Uedama** first,
with **Balle** second and **Sivala** in the top tier, the systems players
know as the classic gank pipes. (On the 2024 map Balle led; the current
stargate network shortened Jita-Amarr from 45 to 34 jumps and moved the
traffic.)

**PvP layers** read CCP's last-hour counts for every system at every
security level. **PvP kills** colors systems by ship and pod kills (quiet,
1-2, 3-9, 10+); **Ratting** by NPC kills, which is where PvE pilots are
farming and therefore where hunters look. The **Thera / Turnur holes**
overlay draws the current wormhole connections from
[EVE-Scout](https://www.eve-scout.com/) (Signal Cartel): Turnur is in
k-space, so its holes draw as lines; Thera is wormhole space, so its holes
mark their k-space end. Each system panel lists the last hour's activity
and any wormhole touching that system, with type, ship size and time left.

### Faction warfare

The **Faction war** layer reads CCP's public faction warfare feed hourly
(`tools/fetch_fw.py`): who occupies each of the warzone systems (the four
empires and the Guristas and Angel insurgencies), who owns it, and how
contested it is (victory points against the capture threshold). Warzone
systems take their occupier's color and grow with the contest. Victory
points only move when pilots run complexes or fight, so the job keeps a
snapshot per run and an orange ring marks systems whose contest moved in
the last hour: where the fighting is right now. The panel gives contest,
change over the last hour and day, and who the occupier is at war with;
the legend gives each faction's systems, pilots and kills yesterday.

### Lowsec and nullsec strategy

**Ambush 30d** finds where gate camps actually catch people. Every
killmail records the victim's position in metres within its solar system,
and CCP's static data gives every stargate's position in the same frame
(`tools/extract_gates.py`). A kill within 400 km of a gate happened on that
gate's grid, so `tools/ambush.py` counts kills per system and per gate
over 30 days of EVE Ref archives (player attackers only, capsules left
out). The layer colors systems by gate kills; the panel names the worst
gates ("8-YNBE gate: 14 kills"), the share of kills on gates, and the
average gang size, which says whether a system is a solo hunting ground or
a fleet's camp.

The **entry systems, chokepoints** overlay comes from the stargate graph
alone (`tools/analyze_null.py`):

- **Entry systems** (orange ring) are where space drops a band: lowsec
  next to highsec, nullsec next to lowsec or highsec. Traffic into
  dangerous space has to pass through them.
- **Chokepoints** (gold dashed ring) are cut vertices of the network,
  found with Tarjan's lowpoint algorithm: systems that are the only way in
  or out of a pocket of space. The panel gives the pocket size; the
  largest hold 20 to 30 systems behind a single system.
- **Transit** is betweenness centrality inside lowsec and nullsec, the
  share of shortest routes through each system: the pipes everyone flies.

**Route** plans a trip between any two systems, shortest or safer.
Safer runs Dijkstra with each system weighted by its security band,
30-day kills and gate kills per day, kills in the last hour, and highsec
ganks. The counts go on log scales, then the cost grows with the square of
that danger, so a notorious system such as Ahbazon or Uedama is worth a
long detour while quiet space costs about one jump each. **Highsec only** (on by
default) keeps both choices inside 0.5 and above, except for the
destination itself. **Send to autopilot** sends only the turn points that
hold the game to this exact path (between two turn points it is the only
shortest way), one every 1.5 seconds, so a 19-jump route goes as a few
waypoints instead of 19. Each jump lists what to
expect: kills on the gate you arrive at and the one you leave by, kills per
day and typical gang size, band changes and chokepoints. Pochven and
Zarzakh gates are left out of routing. Use **Route from here** and
**Route to here** on any system panel to set the ends.

Right-click anything in the system panel (the system name, a station, a
planet, moon or belt, or a stargate connection) to **set the destination**
or **add a waypoint** for the signed-in pilot; it goes straight to the
game client. CCP's API takes systems, stations and structures as targets,
so a planet, moon or belt sends its system.

### Tools menu

The header keeps two everyday buttons, **Route** and **Pilot login**, and
puts every other tool behind **Tools**, grouped by job: Travel (route
planner, N-Space Survey), Trading and hauling (Find item and each Haul
planner mode: round trips, sell my cargo, courier jobs, contract deals)
and Industry (fit shopper, blueprint finder). A Haul entry opens the
planner straight in that mode.

### Market

Every NPC market order in New Eden is public in CCP's API, and each order
names its solar system, so markets join onto the map like everything
else. The hourly job (`tools/fetch_market.py`) reads every region's
orders and publishes per-system totals: the **Market** layer colors
systems from no market through local and regional markets up to the
trade hubs, and the system panel lists order counts and ISK on the
market.

**Find item filters** narrow the item list before you pick: fitting slot
(high, mid, low, rig with its size, subsystem), tech level (Tech I, Tech II,
faction, deadspace, officer and so on) and kind of item. With a filter set,
an empty item box lists everything that matches, and each suggestion shows
its slot and tech. The facts come from the SDE (`tools/build_type_meta.py`:
the slot from each type's dogma effects, read by effect name) and load only
when Find item opens. A misspelt name finds nothing by itself, so the box
then offers the closest item names (swapped letters count as one slip).

**Contracts in Find item.** With "Also search public contracts" ticked (the
default), buying an item also lists every public item-exchange contract that
hands it over, from the hourly contract scan (`tools/fetch_contracts.py`
writes `data/live/contract_items/`): price, system and security, jumps from
you, the station or structure, quantity, other items in it, blueprint ME and
TE, days left and the title. A contract's price is for everything in it.
Click one to read its full contents live from CCP, including anything it
asks you to hand over, and open it in game.

**Find item** answers "where can I buy (or sell) this near me?" The
browser searches every region's orders for one item live from CCP, then
measures each seller from your pilot (or any system you type) two ways:
jumps, and the safer-route cost the route planner uses. Sort by best
price, nearest, or safest; the best five show their price on the map,
and clicking a row plans the safer route there. A **deal heat map**
option then colors every system with orders from green (best deal)
through yellow and orange to red (worst), ranked so a few absurd prices
cannot wash the colors out.

CCP's region feed covers NPC stations only. Orders inside player-built
structures (citadels, trade towers, Keepstars) are served per structure,
to a signed-in character with docking access, and each structure can
only be downloaded whole, so they cannot be searched live from a browser.
`tools/fetch_structure_markets.py` does it hourly instead, as one
opted-in pilot: it walks CCP's public list of structures that run a
market, downloads each one that pilot may dock at, and publishes the 25
best sell and buy orders per item (sharded by item ID) plus per-system
totals. Find item merges those with the live NPC results and labels them
with the structure's name. The pilot's refresh token lives in a GitHub
Actions secret; if CCP issues a new one, the job keeps it on the
live-data branch encrypted with a second secret. It is read-only and
used for markets and structure names only.

Every station in the system panel has a **market** link that lists
everything on that station's market: lowest sell price and units for
sale, highest buy price and units wanted, with a filter and sorting by
ISK on sale or wanted. CCP serves market orders only by region, so the
hourly job writes one small file per station from the regions it already
downloads. Clicking an item hands it to Find item to compare across New
Eden.

**Fit** shops for a ship fit. Pick one of the pilot's saved fittings, or
paste a fit in EFT format (the fitting window's "Copy to clipboard"). The
pilot's assets are counted first (loose items, and optionally modules
fitted to other ships), so only what is still missing is shopped for. The
hourly job publishes the 40 cheapest NPC stations for every item
(`data/live/sell_index`); stations that stock every missing item in the
needed quantity are ranked by total cost or by jumps, next to the price of
buying each item at its own cheapest station. Pick a station for the
shopping list, a Multibuy copy, and the autopilot destination.

### Haul planner

**Haul** plans round trips that make ISK in both
directions. Each hour `tools/haul.py` keeps every NPC station's five
cheapest sell orders and five highest buy orders for every item, pairs the
cheapest-selling stations with the highest-buying ones, and walks both
order books until the margin runs out. In the browser those pairs become
legs sized to your ship's cargo hold (read from the ship you are flying),
your budget and your sales tax (7.5%, less 11% per Accounting level):
each leg fills the hold with the items that earn the most per m3 between
the same two stations. A loop is one leg out from home and the leg that
best brings you back (a return leg that buys or sells at one of the
outbound leg's stations only counts the orders the outbound leg left),
ranked by ISK per jump over the whole circuit, with
a highsec-only option and a minimum stock (items with fewer units on the
market than that are skipped, since thin stock is often gone on arrival).
Picking a loop re-reads every item from CCP right then and rebuilds the
legs from what is really on the market, listing anything bought out since
the hourly snapshot. Click a loop to draw it on the map and send the
first buy stop to your autopilot, or send the whole trip: the turn points
that hold the game to the circuit, docking at each trade station.

Sending a trip opens a **haul window** (`web/hud.html`), a small pop-out
to keep beside the game. It asks CCP where the pilot is every 10 seconds
and shows the next stop in large type: buy or sell, the station, how many
jumps away, and the item list with quantities and prices. Docking at the
stop's station shows "docked here"; undocking from it marks the stop done
and moves to the next one.

Leaving a buy stop triggers a cargo check. While docked there, a large
"loaded into my ship" button waits to be tapped; undocking without it
sounds an alarm at once (red banner, beep, flashing title). The window
also reads the pilot's assets on undock: CCP refreshes that list about
once an hour, so if it predates the docking the check is repeated as soon
as CCP's next refresh is due (the response's Expires header), and any
buy-list item still sitting in that station's hangar raises the alarm.

**Sell my cargo** is the other mode of the same panel: it sells whatever
is already in your hold. **Scan my cargo hold** reads your ship and its
holds from CCP (everything in the cargo and other holds, including items
inside containers, but nothing fitted). CCP's asset list can be up to an
hour behind the game, so you can instead copy the cargo window in game
(Ctrl+A, Ctrl+C) and paste it. Every buy order for those items is then
read live from CCP in each region within reach (highsec only by default).
NPC stations always count. Player-station buy orders come from the hourly
structure-market job (CCP's regional feed has NPC stations only), and count
only where your pilot may dock: CCP answers a structure lookup only for
pilots on that station's docking list, so Atlas asks about each player
station whose bid beats what
the NPC-only plan would get, best first, and leaves out any that refuse.
Answers are kept per pilot for a day, and at most 40 new stations are asked
per plan, since each refusal counts against CCP's error allowance. The
docking list does not cover the market itself, which an owner can still
close, so check the sell window there. `web/sell_core.js` sells each unit into the
best-paying order it can, honoring each order's remaining and minimum
volume, then removes stops that are not worth the detour: a stop is kept
only if losing it would cost more than your "worth it" amount after tax,
with at most eight stops. Its units move to the next best buyer among the
stops that are left. Anything no buyer within reach will take goes to
Jita 4-4, to be left in the hangar there. Stops are visited nearest
first, and the Jita drop-off goes wherever it adds the fewest jumps (first,
if you are already there). The result lists each stop with what to sell,
how many, the price and the ISK after tax, and one button sends the whole
route to the game's autopilot.

**Courier jobs** lists public courier contracts you can take: pickup
within your chosen number of jumps, a route between pickup and drop-off
(highsec only by default), and optional limits on volume and collateral.
They are ranked by reward per jump, counting the trip to the pickup as well
as the haul, and each shows the reward, volume, collateral, days to deliver
and when the offer ends.

**Contract deals** lists item-exchange contracts worth more than their
price if you sell the contents into a trade hub's buy orders (Jita, Amarr,
Dodixie, Rens or Hek, whichever pays most for that contract, honoring how
many units each buyer wants). Profit is after your own sales tax; units no
hub buys, and blueprint copies, count as zero. A contract much bigger than
the packaged size of its contents holds an assembled ship: repackaging it
to sell destroys its rigs, so they count as zero too and the deal says so.
The same item listed several times is shown as one line. Sort by profit, profit per
jump (to the contract, then on to the hub) or margin, with an optional
budget and hold size.

In both, player stations count only where your pilot may dock (the same
check as above; without a signed-in pilot they are marked "docking not
checked"). Contracts are accepted in game: **Open in game** shows the
contract in your client (it asks once for CCP's open-window permission)
and **Route to autopilot** sets the stops. The lists come from the hourly
contract scan described under the blueprint finder, which now remembers
each contract's full contents; `tools/fetch_contracts.py` writes
`courier.json` and `deals.json`.

The trades are instant (buy from sell orders, sell into buy orders), so
the only fee is sales tax. The planner is open to everyone; the data
underneath is CCP's public market data.

### Blueprint finder

**Blueprint finder** (in the pilot menu) shows the blueprint originals you
do not own yet and the cheapest place to get each one. Its header shows the
active pilot's lab skills as bonuses: ME and TE research time (Metallurgy
and Research, 5% a level, each multiplied with Advanced Industry's 3% a
level), copying time (Science, 5% a level), lab jobs in use out of the
total allowed (1, plus a job a level of Laboratory Operation and Advanced
Laboratory Operation) and how far away jobs can be started (Scientific
Networking, 5 jumps a level). It reads skills with CCP's read-skills
permission, asked for once. Implants and the lab's own bonuses are not
included. **Scan my blueprints**
reads your pilot's assets from CCP (or every signed-in pilot's, if ticked)
and sets aside each blueprint original found; copies do not count, and
neither do corporation-owned blueprints. Every other blueprint on the market
is listed with its cheapest offer you can actually use, from three sources:

- NPC station markets (hourly market job, re-read live before routing)
- player station markets (hourly structure-market job), only those your
  pilot may dock at, checked the same way as in Sell my cargo
- public item-exchange contracts that sell exactly one blueprint original
  and ask for nothing in return, at an NPC station or a player station you
  may dock at, with the blueprint's ME and TE

Market blueprints are always unresearched (CCP allows only those on the
market), so a researched blueprint only ever shows up as a contract. Each
row shows the price, an ME/TE badge (Material and Time Efficiency, green
when researched), the market average and how far above or below it the
price sits (unresearched offers only: CCP's average is for unresearched
blueprints, so a researched contract is not compared with it, and the
price filter leaves researched offers out). When the cheapest offer is unresearched and a researched one
exists within reach, that one is shown underneath. Minimum ME and TE
filters drop weaker offers entirely, so the list and the route then use
the cheapest blueprint at or above that research, and the list can be
sorted by research. Filter by the kind and group of what the blueprint builds (Ship,
Frigate, Module, Damage Control and so on, from the SDE), by words in the
name, and by price: at least a set percentage below average, or no more
than a set percentage above it. Reach is blank by default, meaning anywhere
you can fly (highsec only unless you untick it). Tick the ones you want and
press **Price and route**: the cheapest offer of each is picked, the stops
are listed nearest first with the total cost, and one button sends them to
autopilot. Contract lines have an **Open in game** button that opens the
contract in your client (it asks once for CCP's open-window permission).

`tools/build_blueprints.py` writes `web/data/blueprints.json` (blueprint,
product, product kind and group) when the static data job runs. Each hour
`tools/fetch_market.py` writes `bpo_index.json` (the cheapest NPC sellers of
each blueprint and CCP's average price) and `tools/fetch_contracts.py` adds
player-station sellers and contracts. A contract's contents take one CCP call
each, so every contract is read once and remembered in the history branch;
only new contracts are read, at most 8,000 an hour, so the first few runs
fill the backlog.

### Organizations

**Organizations** (pilot menu) are sharing groups that work like corp
sharing but do not depend on anyone's in-game corporation. Under **Share
with**, each browser picks "my corporation" or one of its orgs; J-Space
Survey sharing, corp-mate positions and reserve sightings then go to that
group. The relay checks every request against the pilot's verified EVE
login, so only approved members can read an org's data.

- **Create Org**: name it and set two passwords. The admin password opens
  the admin window; the member password lets a pilot ask to join. The
  creator is Master Admin.
- **Joining**: pick the org, give the member password, and wait for an
  admin to approve you. Pilots can belong to several orgs and switch which
  one they share with.
- **Admins** approve, refuse and boot members and make members admins.
  Only the **Master Admin** demotes or boots admins, changes the
  passwords, renames the org (names stay unique), and passes Master Admin
  to another admin.
- **Master Admin away**: after 30 days without the Master Admin using the
  relay, the most active admin of the last 30 days becomes Temporary
  Master Admin with the same powers. If the Master Admin returns, they hold
  it again at once; if 30 more days pass first, it becomes the temporary
  holder's for good.
- **Development mode**: while `ORG_OPEN` is `"1"` in `wrangler.toml`, orgs
  ask for no passwords and anyone who joins is a member at once (pilots
  already waiting are let in when they press Join again). Set it to `"0"`
  to bring passwords and approval back; orgs made without passwords then
  have random ones until the Master Admin sets real ones.
- **J-Space Survey sharing**: each org is **Org only** (the default) or
  **Public**, set by the Master Admin in the admin window and shown to
  every member. It decides how much of the org's J-Space survey data the
  master J-Space map (still to come) shows outside the org. Known-space
  survey data stays public either way, except wormhole entrances into the
  org's own wormhole space.
- **Varg Soth** (the Atlas operator) holds Master Admin standing in every
  org: every org shows under his orgs, he opens any admin window without
  its password, can share with and read any org, and has every Master
  Admin control. He is not added as a member, so each org's own Master
  Admin and the 30-day rules work as normal.
- **Disputes and forgotten passwords**: send an in-game mail to Varg Soth,
  the Atlas operator, who can reset an org's passwords, rename it, appoint
  a Master Admin and remove anyone. Operators are named in `wrangler.toml`
  (`OPERATORS`).

Passwords are stored only as salted PBKDF2 hashes, so a forgotten one is
replaced, never recovered; five wrong tries lock that pilot out of that org
for an hour. The rules are in `worker/org_core.js` (tested in
`tests/js/org_core.test.mjs`); the relay keeps every org in one
`OrgDirectory` Durable Object, and each org's shared data in its own room,
the same kind as a corporation's.

### Asset clean-up

**Asset clean-up** (Tools, Assets) gathers items scattered across stations
into your hold. **Scan my assets** reads the active pilot's assets and lists
every loose stack: items in a station's hangar and items inside containers
there (fitted modules, ship cargo and assembled ships stay where they are,
and blueprint copies are skipped since the market cannot sell them).
Blueprint originals start unticked under the kinds of items.
Each stack gets its packaged volume (from the SDE, or from CCP for ships)
and what the best trade hub's buy orders pay for it. The free hold is your
ship's cargo capacity minus what is already in it; change it to allow for
skills and expanders. Filter by kind of item and by words in the name, and
set how far you will go for a pickup (10 jumps by default).

Two goals:

- **Sell for most profit**: each next pickup is the station with the most
  ISK per jump that still fits, taking the best ISK per m³ first, skipping
  stops worth less than the "worth it" amount. The sale is then planned
  from the last pickup with live buy orders, the same way as Sell my cargo,
  with unsold items dropped at Jita 4-4.
- **Move and consolidate**: each next pickup is the station that clears the
  most stacks per jump, smallest stacks first, and everything is dropped at
  the station you choose (by default the one already holding the most).
  Whatever did not fit is counted for the next trip.

**Send route to autopilot and open trip window** sets the stops and opens
the same pop-out window as the Haul planner, which now knows pickup and
drop-off stops: it shows what to move at each station, asks whether you
loaded the cargo when you undock, and warns if more than planned was left
in the hangar. `web/asset_core.js` holds the planning (tested in
`tests/js/asset_core.test.js`).

### Hourly traffic

CCP publishes, for every system, the stargate jumps and kills of the last
clock hour. `tools/traffic.py` stores each published hour once (the
response's Last-Modified header names the hour, so a repeat run in the
same hour is ignored and a skipped hour stays a gap) and keeps a week. The
system panel charts the last 24 hours of jumps, marks hours with ship
kills, and overlays a typical day: the average for each UTC hour across
the week, which shows when a system is busy and when it is quiet.

There is no public head count. No CCP API reports how many pilots are in
a system, let alone at a belt or a Bulwark reserve, so jumps and kills
per hour are the honest proxy.

### Pilot login (EVE SSO)

**Pilot login** signs characters in with CCP's single sign-on, using the
OAuth 2 PKCE flow made for clients that cannot keep a secret. There is no
server: the browser makes a one-time verifier, trades CCP's code for
tokens, keeps them in its own storage, and sends them only to CCP. Several
characters can be signed in at once, and signing one out also revokes its
token with CCP. Scopes are read-only apart from setting autopilot
waypoints.

Once signed in, the **my pilots and assets** overlay joins each
character's data onto the map by system ID:

- current location (a dashed white ring with the pilot's name) and ship;
- assets per system, valued at CCP's average market prices (gold, sized
  by value). ESI returns assets as a flat table whose parent can be another
  item, so `web/pilot_core.js` walks each item up through containers and
  ship holds to its station, structure or system before the join;
- home and jump clones, PI colonies, active industry jobs, and 30 days of
  the mining ledger, all listed in the system panel;
- Bulwark reserves seen in the mining ledger (violet ring; see Bulwark
  reserve sightings below). The
  limited-time reserve sites ("Republic Kangite Reserve" and the like)
  are not in any CCP data feed: ESI lists only each system's permanent
  belts. A pilot's ledger is the one CCP record that shows the campaign
  ore (Kangite, Raspite, Moissanite or Polycrase X-Grade) being mined in a
  given system, and on which day. All four ores are confirmed in game.

The route planner gains **From my location** and **Send to autopilot**,
which sets the in-game route jump by jump, so the game flies the safer
route rather than its own.

### Bulwark reserve sightings

The limited-time reserve sites are in no CCP data feed, but a pilot's
mining ledger records the reserve ore by system and day, and its daily
total grows while they mine. That makes it sensitive: a map of reserves
being mined right now is a target list for gankers. So sightings are
shared **within a corporation only**, and only with consent.

Right after signing in, a pilot is asked once, with neither answer
preselected, whether to share sightings with their corporation (CCP's
developer license forbids tracking player activity without express
consent). If they agree, their browser sends its login token to a small
relay (`worker/`, a Cloudflare Worker deployed from this repository by
Cloudflare's Git integration). The relay checks the token's signature
against CCP's published keys, looks up the pilot's corporation from CCP's
public record, reads the pilot's ledger from CCP, keeps only the four
reserve ores, and compares with the pilot's previous read. Growth since
then marks the reserve **active** for an hour; any row marks it **seen**
on that day. Sightings are stored per corporation and returned only to a
viewer whose own verified login belongs to that corporation. The relay
stores no token, remembers each pilot only as a salted hash, and never
records a name. Corp mates see a filled violet ring where a reserve is
being mined now, and a dashed one where it was seen in the last 30 days.

### Corp mates on the map

The same relay shares locations, also within a corporation only. Each
pilot chooses separately (the sign-in prompt has two boxes, both
unticked; either can be changed in the pilot menu). A pilot who shares
location reports their system, ship and online status every 60 seconds
while the Atlas is open, and corp mates' maps refresh every 60 seconds
(and at once when the tab comes back into view); corp mates see a
dashed green ring with their name, and the system panel lists who is
there and in what ship. Positions live in a Cloudflare Durable Object,
one per corporation: a single always-current copy, unlike KV storage,
which can serve values up to a minute old and allows few writes a day.
Records older than 10 minutes are dropped, and a pilot is removed at once
when they stop sharing.

The **Corp** button (shown once a pilot is signed in) lists the corp mates
sharing right now, with portrait, system, ship, whether they are online
in game, and when they last reported; clicking one flies the map there.
Its **Corp view** option fades every system where the corporation has
nothing going on and tucks the other overlays away, leaving corp mates,
your own pilots and assets, and the corp's reserve sightings.

### N-Space Survey (wormhole chain mapper)

Wormhole space has no stargates, no local chat until someone speaks, and
connections that open and close every day, so no public feed can map it.
[N-Space Survey](https://idan-armstrong.github.io/eve-assistant/survey/) is a
companion page for mapping it while you fly, built for a second screen, and
it feeds the Atlas. While it is in development the page asks testers for a
password (a soft gate: only a hash of it is in the code). It needs Chrome or
Edge.

**How it collects data.** CCP does not allow tools that read the game
client's memory or send it input, so the survey uses three allowed channels:

- **Survey Link**, a small PowerShell helper for Windows
  (`web/survey/link/`, double-click `Start-SurveyLink.bat`, nothing to
  install). It watches the clipboard and passes on only copies shaped like the
  probe scanner, the directional scanner or a wormhole's Show Info; anything
  else on the clipboard never leaves it. It also reads the Local chat log EVE
  writes in `Documents\EVE\logs\Chatlogs`, so a jump reaches the survey about
  a second after it happens. It serves only `http://localhost:47321`, answers
  only the survey page's origin, keeps copies in memory for ten minutes and
  writes nothing.
- **CCP's location API** every 10 seconds for signed-in pilots, as a backup
  and for pilots without the helper. Offline pilots never set a location.

Survey Link sees every character on the PC (all accounts), so the Surveyor
view has a "following" picker: auto follows whoever actually jumps, or pin
one character. Every character's jumps still map wormholes; only the
followed one moves the view, and old log entries from when the helper
starts never do.
- **Paste anywhere** on the page (Ctrl+V outside a text box) when the helper
  is not running.

Every copy goes through one router (`classifyPaste`): probe scans update the
system's signatures and flag new ones, directional scans are summarized
(ships by type and class, structures, holes) and kept as history, and Show
Info sets a hole's age, mass and size.

**Surveyor view (second screen).**

- Current system, large: class, effect, statics and the time since your last
  probe scan.
- **Way home:** a minimum-life countdown to your saved home system. Show Info
  gives each hole a band read at a known time ("fresh" at least about 24
  hours, "beginning to decay" 4 to 24 hours, "end of life" under 4 hours), so
  the survey knows the time each hole is guaranteed open and the latest it can
  last. The countdown is the weakest guarantee along the path home; holes with
  no Show Info read and holes at critical mass are called out. Alarms sound at
  30 minutes, 10 minutes and zero.
- Signature checklist: unscanned (no type yet), identified (a site whose type
  shows, which is all a survey needs), "to finish" (a wormhole under 100%) and
  ready (a wormhole you can warp to), plus which hole each one is. A
  wormhole row has its own type box: tag it from the hole's Show Info title
  ("Wormhole N110") before you jump, and the connection your jump creates
  carries the type over, connections with their timers, directional scan history and every
  structure ever seen in the system, and an activity feed.

**Survey batches.** "Give me 5 systems to survey" picks the nearest known-space
systems nobody has probe-scanned in the last day, in visiting order (nearest
first, then nearest to that), highsec only unless unticked, and sends them to
the pilot's autopilot as waypoints. Each system in a batch is claimed for two
hours so corp surveyors are not sent to the same place, and ticks off when its
probe scan arrives. In wormhole space the autopilot cannot route, so a batch
there lists the nearest unscanned systems through the mapped chain.

**Points and badges.** Surveying earns points: 10 for a wormhole found by
flying it, 25 for the corp's first survey of a J-system, 2 per new signature,
5 for naming a hole's type, 3 for a Show Info check, 15 for the first record of
a static, 3 for a directional scan and 10 per new structure, with daily caps on
the repeatable ones. Ranks run from Cadet to Survey Master, and 17 badges
cover milestones (First Light, Cartographer I to III, Deep Diver, Full
Spectrum, Night Shift, Seven Days Out and more). With sharing on, the relay
awards points to the verified pilot only, so the corp board cannot be faked
from a browser.

**Chain view.** A tree from any root, colored by class, with line width for
hole size, color for mass state and the guaranteed life on each link. Each
system has class, effect, statics, connections, signatures, directional
scans and notes.

**Where the data lives.**

| Data | Where | Who sees it | How long |
| --- | --- | --- | --- |
| Your working copy | this browser | you | until cleared |
| Live chain (holes, signatures, notes) | Atlas relay, one Durable Object per corporation | verified corp members | expires with the holes |
| Knowledge base (statics, structures, directional scan history, first visits) | same Durable Object, one record per system | verified corp members | kept; scans trimmed to the last 40 or 30 days |
| Points and badges | same Durable Object | corp board | kept |

Nothing is shared until a pilot ticks "share map with corp" (an unticked
consent box). Merging, expiry, parsing, life bounds and scoring live in
`web/survey/chain_core.mjs` and `web/survey/survey_core.mjs`, shared by the
page and the relay and covered by `node --test`.

**On the Atlas:** the **J-Space** button opens the survey, and the "J-Space
Survey chain" overlay rings known-space systems with a hole into wormhole
space and draws links between two known-space systems.

Reference data comes from the SDE: `tools/build_jspace.py` writes 2,604
wormhole systems with class and effect, every wormhole type, and the ship,
structure, starbase, deployable, drone and fighter types that appear on
directional scan, refreshed by the manual "J-space reference data" workflow;
`tools/build_kspace_index.py` writes a 0.4 MB known-space name and gate index.

### Lowsec traffic

**Tools, Lowsec traffic** shows every lowsec system's jumps and pilot kills,
recorded each hour and kept for 30 days: average jumps a day, kills a week,
the busiest and quietest hours of the day (in your time or EVE time), jumps
for each day and week, and the average for each day of the week. Filter by
region, belts, or systems whose belts carry a Nocxium ore (Hedbergite,
Hemorphite, Jaspet), and sort by quietest, busiest, kills or belts.

The samples are CCP's last-hour counts. The Atlas relay takes one every hour
on a Cloudflare cron (`GET /traffic/hours` serves them), so a scheduled
GitHub run that never happens leaves no gap; the site's data job merges those
hours into the record (`tools/lowsec_traffic.py`, kept on the `live-data`
branch). An hour nobody sampled stays empty, never guessed.

**Wormhole activity** (the second view in the same panel). CCP publishes no
jumps or NPC kills for wormhole space, so this view is built from killmails:
for every J-system over 30 days, the ships, pods and structures destroyed,
ships lost to sleepers or drifters, kills by hour of day and by day, the
last kill, and the corporations that lost ships there (often the residents)
or killed ships there. The data comes from the EVE Ref daily killmail
archives (`tools/wh_activity.py`), about one day behind.

### J-Space Survey (systems, planets and scans)

The **Systems** tab of the survey page is the J-Space Survey: a record of
each J-system built one system at a time. Pick a system (or press Where I
am) and it opens already filled in from the game data: class, effect,
statics seen by surveyors, the star, and every planet with its type and
moons. Planet and moon positions are in the data too, for the 3D view.

**Planet scans.** The game's planetary scan cannot be copied as text, so a
scan is captured as a picture, one resource at a time:

1. Pick the planet in the list and press **Input scan results**.
2. In game, open the planet, press Scan, click a resource and hover it so
   the tooltip shows its Resource Density.
3. Press Win+Shift+S and capture the panel, the tooltip and the planet.
   Survey Link 1.4 hands the picture to the page while it is waiting for
   scans (and ignores pictures at any other time); without it, click the
   page and press Ctrl+V.

Text recognition (Tesseract, in the browser) reads the resource and its
density from the picture and saves the scan with the pilot's
**resolution**: Planetology plus Advanced Planetology, 0 to 10, read from
the pilot's skills (the survey asks once for permission to read skills).
Anything it could not read is left for the pilot to pick before saving.
Scans are kept per resource. A new capture replaces the stored one when its
resolution is higher, or the same and the capture is newer (to show another
side of the planet, say); a lower resolution never replaces a better scan.
The replaced picture is deleted.

**Where scans go.** With sharing on, scans and pictures go to the Atlas
relay and stay with the org (or corporation) that captured them. The org's
J-Space Survey sharing decides who else may read them, at the moment they
are read: Org only keeps them inside the org, Public lets every pilot read
them. Switching an org from Public to Org only hides all of its scans,
old ones included. Pictures are stored in Cloudflare R2 and served only to
pilots who may read the scan. Without sharing they stay in the browser.

### Mission planner (org only)

Tools ▸ Mission planner opens a shared planning room for the members of an Atlas org. A member picks the kind of mission (org operations such as mining, wormhole work, hauling, roams and structure work; PvE agent missions and combat sites; exploration; industry and PI campaigns), says what they want to do, and Claude drafts a plan they can fly: objective, intel, fleet and fits, route and staging, numbered steps, risks and fallbacks, the Atlas tools to use, and the expected payout or cost. Members keep talking to it in the same plan to change it, and every member of the org can read and add to every plan.

Before answering, Claude can look things up through the relay: a system's security, neighbours, last-hour jumps and kills, the 30-day lowsec traffic pattern or the 30-day wormhole killmail record; a gate route with the kills along it; recent killmails in a system (zKillboard and ESI); hub prices; wormhole types; the org's N-Space Survey chain and J-Space Survey planet scans; and the asking pilot's location, ship and skills, as far as their Atlas login allows. It can also search the web for game mechanics. Each reply lists what it checked.

How it is run:

- The relay calls the Anthropic Messages API. The API key is the Worker secret `ANTHROPIC_API_KEY`, set in the Cloudflare dashboard (Workers ▸ atlas-sightings ▸ Settings ▸ Variables and Secrets); it never appears in the repository or the page.
- `PLANNER_ORGS` in `wrangler.toml` lists the org ids it is open to; only approved members of those orgs (and the Atlas operator) can read or write plans. `PLANNER_LIVE = "1"` switches it on; with "0", members can still read plans but get no new answers.
- `PLANNER_MODEL` picks the Claude model and `PLANNER_DAILY` the replies each pilot may ask for per UTC day (40 by default), which keeps the API bill in check. `PLANNER_WEB = "0"` turns off web search.
- Plans are kept in the relay's KV store for a year. A pilot's EVE token is used only during their own request and is never stored or sent to Claude.

Code: `worker/planner.js` (endpoint, tools, Claude calls), `worker/planner_core.js` (prompt, tool list, history; tested), `web/planner.js` (panel) and `web/md_core.js` (a small escaping Markdown renderer for the replies).

### Asset review (temporary)

Tools ▸ Asset review is a full-screen module where trusted friends look through Varg Soth's and Serving Purpose's assets and say what to do with them. It is switched on and off by the owners and only shows in the Tools menu while it is open (or to an owner). A link to `…/eve-assistant/#review` opens it directly.

- **Snapshot.** An owner presses Take new snapshot: the page reads both characters' assets from CCP, leaves out anything in wormhole space or in space, and publishes one list to the relay. Each kind of item shows its count, an estimated value each and in total (CCP's average price, or the best trade-hub buy order), and its system, or Multi-Systems when it is in more than one. Recommendations already made are kept across snapshots.
- **Looking.** A single click on an item lists every system and station holding it, which pilot, and whether it sits in a hangar, a container, a ship's hold or is fitted; for ships, another click lists everything the ship carries. A double click shows the cheapest sellers and best buyers across every region, live from CCP. Search, kind of item, location, pilot, minimum value, sort order and hiding decided items narrow the list.
- **Recommending.** Friends sign in with CCP asking for no scopes at all, so the relay learns only their character's name. For each item they pick one of: keep, sell on the market, sell to any buyer, process to use, process to trade in, process to sell, offer to buy (with a price each), keep for Galaxies Finest members, keep and move to the WH system, keep and move to the Hek base, and how many. Review and submit shows a summary to confirm, like accepting a contract, and asks where and how offered items should be delivered. Once submitted, those units leave the list for everyone else.
- **Owners.** While `REVIEW_STAGE` in `wrangler.toml` is "test", only the owners (`REVIEW_OWNERS`) get in. Their submissions are recorded as tests: they set items aside only in the owners' view and Clear my test submissions removes them. Setting the stage to "open" lets friends in while the review is open, with the password, which is the Worker secret `REVIEW_PASSWORD` (set in the Cloudflare dashboard, never in the repository; ten wrong tries an hour per character at most).
- **Clean-up plan** (owners): all submissions turned into work. Offers grouped by buyer with their total against the estimated value and the delivery asked for; market sales with the best buyers from a chosen start system (highsec only if ticked, the same planner as Sell my cargo); moves to the wormhole home or the Hek base; and lists for the rest. Every pickup says what to take from which station and which ship to fly: a Blockade Runner when the route leaves highsec, the load is very valuable or it is going into a wormhole, a Deep Space Transport for bigger risky loads, otherwise the smallest hauler that takes it in one trip, naming the owners' own ships of that kind.

Code: `web/review.js`, `web/review_core.js` (grouping, filters, sourcing, ship advice; tested), `worker/review.js` and `worker/review_core.js` (access, submissions, allocations; tested).

### Live data

Live inputs refresh hourly: a scheduled GitHub Action runs
`tools/fetch_live.py` (stdlib only, polite User-Agent, zKillboard request
spacing, ESI compatibility date) and redeploys. The same run fetches any
day of EVE Ref archives the history is missing, so the 30-day kill
history trails real time by about a day. History persists on the
`live-data` branch (a rolling gank ledger, daily activity sums and daily
lowsec/nullsec kill aggregates), force-pushed as a single commit so it
never grows, along with a `status.json` for every run. A source outage
never blocks a deploy; a layer with no data degrades and says so.

## Data pipeline

```
EVE Static Data Export (CCP)          tools/build_map_data.py         web/data/
universe/eve/**/solarsystem.yaml  →   parse, project X/Z → ly,    →   systems.geojson   1.8 MB
8,436 YAML files, 282 MB              dedupe gate pairs,              jumps.geojson     1.4 MB
bsd/staStations.yaml                  classify jumps,                 regions.json      6 KB
fsd/types.yaml (streamed, 142 MB)     key stations to systems,        stations.json     0.5 MB
                                      shard celestials by region      celestials/*.json 16 MB
```

Rebuild anytime: download the [SDE](https://developers.eveonline.com/docs/guides/staticdata/)
and run `python tools/build_map_data.py <sde>/universe/eve`. The builder is
pure Python + PyYAML; canonical display names come from `bsd/invNames.yaml`
("TheForge" folders become "The Forge").

`tools/audit_universe.py` then audits what was built (referential
integrity, stargate-graph topology, attribute outliers) and writes
[docs/universe-audit.md](docs/universe-audit.md). It classifies, a human
judges: the 27-system Pochven island and 217 gateless Jove systems are by
design; Zarzakh's station missing from the universe tree is a genuine SDE
inconsistency; and the audit's first run caught a mislabeled faction in
this project's own builder.

### Keeping the map current

CCP's full export is the source of record (`tools/build_map_data.py`). When
only a newer *trimmed* export is at hand, `tools/overlay_current.py` patches
the built map by system ID from [HISA](https://github.com/Crytopox/HISA)'s
current database (MIT): new systems and regions, security changes, new
stargate links, stars and planets for new systems, plus ice-field counts and
Jove Observatory flags. Everything the trimmed export lacks (moons, belts,
stations, gate types, planet physics) is carried forward, the overlay is
idempotent, and every change is listed in
[docs/data-refresh.md](docs/data-refresh.md): 1 region (Exordium), 53
systems, 101 stargate links and 60 security changes since the June 2024
export.

## Roadmap

- **Live layers (ESI):** CCP's public API serves sovereignty, faction-warfare
  fronts, kills/jumps activity and market data with CORS enabled. These are
  fetched by the browser at view time and joined onto the basemap by system ID, like any
  live feature service over a basemap. Research notes in
  [docs/esi-research.md](docs/esi-research.md).
- **Routing:** avoid lists, waypoints, and live gate-camp detection from
  the hourly kill feed.
- **Dashboards** around the map, not instead of it.

## Architecture

Same discipline as [demoforge](https://github.com/iDan-Armstrong/demoforge):
the data pipeline is pure, testable Python; the web app is one dependency-free
HTML file plus vendored Leaflet (works fully offline). See
[docs/architecture.md](docs/architecture.md).

## Acknowledgment

EVE Online and all related data are the intellectual property of
[CCP hf.](https://www.ccpgames.com) Map data is derived from CCP's Static
Data Export under the
[Developer License](https://developers.eveonline.com/license-agreement).
This project is a fan-made tool and is not affiliated with or endorsed by CCP.
Current geography, ice fields and observatories come from
[HISA](https://github.com/Crytopox/HISA) by Crytopox (MIT); see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT (code). Game data remains © CCP hf.
