'use strict';
/* SHARED (server half) - WHERE A PARTY IS HELD. Parties and town events no longer always happen in the same place: each one picks a VENUE for the day,
 * the same pick every time for that day (so a reload does not move it):
 *   square  the town square (Meadowbrook's paved plaza round the well; another town: the open ground at its middle)
 *   green   the event green (Meadowbrook's big round meadow; another town: the widest clearing in it)
 *   field   a meadow just outside the town: open grass, away from roads, fields and houses
 *   home    INSIDE the home of the birthday pony's owner (a birthday only, and only if they have a home): the room becomes the party, with the
 *           birthday pony and its best friends (as many as the room holds); they walk in at set-up and back out to the door when it is over
 *   shore   Fishing Day only: the water's edge nearest the town
 * A birthday picks from square / green / field / home, a wedding from green / field / square, each holiday from its own list (Holidays: venues).
 * The venue goes to the clients with the party (map.townInfo: party.venue, event.venue), so the notices, the calendar and the Town window can say where. */
const PartyVenues = {
  LIST: Object.freeze({
    square: { name: 'the town square', icon: '\u26F2' },
    green:  { name: 'the green', icon: '\u{1F333}' },
    field:  { name: 'the meadow', icon: '\u{1F33C}' },
    home:   { name: 'home', icon: '\u{1F3E0}' },
    shore:  { name: 'the shore', icon: '\u{1F30A}' }
  }),
  HOME_GUESTS: 6,                                                          // the most ponies a home party holds (the birthday ponies count)
  name: v => (PartyVenues.LIST[v] || PartyVenues.LIST.square).name,
  icon: v => (PartyVenues.LIST[v] || PartyVenues.LIST.square).icon,
  /** "at the town square", "in the meadow", "at Sunny's home" (who: whose home). */
  where(v, who) { return v === 'home' ? (who ? `at ${who}'s home` : 'at home') : v === 'field' ? 'in the meadow' : v === 'green' ? 'on the green' : v === 'shore' ? 'on the shore' : 'in the town square'; },
  /** The same pick from a list every time for the same seed text. */
  pick(list, seed) { let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return list[h % list.length]; }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** A spot for a party at this venue in town t: { x, y, r, venue } (home: + grid, w, h, out), or null if the town has no such place. */
  _venueSpot(t, venue, owner) {
    if (venue === 'home') return this._venueHome(owner);
    if (venue === 'green') return Object.assign(this._eventSpot(t), { venue });
    if (venue === 'field') { const s = this._venueField(t); return s ? Object.assign(s, { venue }) : null; }
    return Object.assign(this._venueSquare(t), { venue: 'square' });
  },
  /** The town square: in Meadowbrook a clear circle on the plaza, near its middle; elsewhere the party spot at the town's middle. */
  _venueSquare(t) {
    const Q = typeof Village !== 'undefined' && t.id === 'meadows' && Village.square;
    if (Q) {
      const cx = (Q.x0 + Q.x1 + 1) / 2, cy = (Q.y0 + Q.y1 + 1) / 2;
      for (const r of [5, 4.2, 3.4, 2.6]) for (let d = 0; d <= 8; d += 0.5) for (let i = 0; i < (d ? 16 : 1); i++) {
        const a = i / 16 * Math.PI * 2, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (x - r < Q.x0 || x + r > Q.x1 + 1 || y - r < Q.y0 || y + r > Q.y1 + 1 || circleBlocked(this.map, x, y, r)) continue;
        return { x, y, r };
      }
    }
    return this._partySpot(t);
  },
  /** A meadow outside the town: open grass, no road, no house, no field within it, as big as can be found. */
  _venueField(t) {
    const map = this.map, base = Math.max(8, Math.min(30, t.r || 12));
    const grassy = (x, y) => map.tile(Math.floor(x), Math.floor(y)) === TILE.GRASS && !(typeof Roads !== 'undefined' && Roads.at(map, Math.floor(x), Math.floor(y)));
    for (const r of [5.4, 4.6, 3.8]) for (let d = base + 3; d <= base + 26; d += 1.5) for (let i = 0; i < 24; i++) {
      const a = (i + (d % 2) * 0.5) / 24 * Math.PI * 2, x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d;
      if (circleBlocked(map, x, y, r) || map.layers.rings.barrierAt(Math.floor(x), Math.floor(y))) continue;
      if (![[0, 0], [r * 0.7, 0], [-r * 0.7, 0], [0, r * 0.7], [0, -r * 0.7]].every(([ox, oy]) => grassy(x + ox, y + oy))) continue;
      let built = false;
      for (let ty = Math.floor(y - r); ty <= y + r && !built; ty++) for (let tx = Math.floor(x - r); tx <= x + r && !built; tx++) if (map.built[tileKey(tx, ty)]) built = true;
      if (built) continue;
      if (typeof BuildingSites !== 'undefined' && BuildingSites.list.some(q => x + r >= q.x0 - 1 && x - r <= q.x1 + 1 && y + r >= q.y0 - 1 && y - r <= q.y1 + 2)) continue;
      return { x, y, r };
    }
    return null;
  },
  /** The home of a player (a pony's owner): its room, the middle of its floor and half its size, and the door outside. Null if they have none. */
  _venueHome(owner) {
    if (!owner || !this.interiors || typeof BuildingSites === 'undefined') return null;
    const key = this.playerKeys[owner] || 'seat:' + owner, idx = this.interiors.homeOf(key), site = idx >= 0 && BuildingSites.list[idx];
    if (!site) return null;
    const grid = this.interiors.gridFor(owner, site), room = this.grids.get(grid), L = room && room.grid === grid && room.plan && room.plan.layout;
    if (!L || !L.w || !L.h || !L.solid) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const ex = Array.isArray(L.exit) ? L.exit : L.exit && [Math.floor(L.exit.x), Math.floor(L.exit.y)];            // (not the doormat)
    const M = typeof HomeWings !== 'undefined' ? HomeWings.main() : { x0: 0, y0: 0, x1: L.w - 1, y1: L.h - 1 };   // (the house itself, not the rooms built onto it: homeWings.js)
    for (let y = Math.max(0, M.y0); y <= Math.min(L.h - 1, M.y1); y++) for (let x = Math.max(0, M.x0); x <= Math.min(L.w - 1, M.x1); x++) { const i = y * L.w + x; if (!L.solid[i] && !(L.walls && L.walls[i]) && !(ex && ex[0] === x && ex[1] === y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
    if (!(x1 - x0 >= 3 && y1 - y0 >= 3)) return null;
    const out = BuildingSites.doorFront(site);
    return { venue: 'home', grid, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, r: 2.6, w: (x1 - x0 + 1) / 2, h: (y1 - y0 + 1) / 2, out: { x: out.x, y: out.y }, owner };
  },
  /** Which venue a party picks today (kind: 'birthday' | 'wedding' | a holiday id; list: the holiday's own venues). */
  _venuePick(kind, t, seed, owner, list) {
    let opts = list || (kind === 'wedding' ? ['green', 'field', 'square'] : ['square', 'green', 'field']);
    const home = kind === 'birthday' && this._venueHome(owner);
    if (home && !Object.values(this._parties()).some(P => P.grid === home.grid)) opts = opts.concat('home');   // (not while a party is on in that home)
    if (this.partyVenue && opts.includes(this.partyVenue)) return this.partyVenue;          // (a test or the dev tools can choose)
    return PartyVenues.pick(opts, seed);
  },
  /** Put a pony into a home party's room (from outside), or back out of it to the door. */
  _venueEnter(a, P) { a.grid = P.grid; a.partyOut = { x: P.out.x, y: P.out.y }; const e = this.grids.get(P.grid).entryPoint(); a.x = e.x; a.y = e.y; a.vx = a.vy = 0; a.nav = null; },
  _venueExit(a) {
    const o = a.partyOut; delete a.partyOut;
    if (!o) return;
    delete a.grid; a.x = o.x + (this._chatRand() - 0.5) * 1.2; a.y = o.y + 0.4 + this._chatRand() * 0.6; a.vx = a.vy = 0; a.nav = null;
  }
});
