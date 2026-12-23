'use strict';
/* SHARED - WHERE THINGS STAND AT A PARTY: the tables (with their food), the chairs round them, the games, the cake and the presents, and where the
 * ponies dance. The server seats its guests on the chairs and sends them to the games (partySystem.js); the client draws the same props
 * (render/partyProps.js), so both work it out from the party alone (PartyLayout.of): its spot, size and venue, and what kind of party it is.
 *   a birthday or a wedding outdoors  two long tables behind the cake, chairs on both sides, a ring toss, a piñata (and a beanbag toss on a big
 *                                     spot), presents by the cake (a birthday), the dance floor in front
 *   a birthday at home                one table in the middle of the room, chairs round it, the cake on it, a piñata in the corner, balloons
 *   a town event                      a picnic table or two that suit the day (Pizza Day's long table gets its chairs)
 * Every prop: { what: 'table' | 'chair' | 'game' | 'gifts' | 'balloons', x, y, ... }; a table: { along: 'x' | 'y', food, cloth }; a chair: { face }
 * (radians, toward its table); a game: { game: 'ringtoss' | 'pinata' | 'beanbag', spots: [[x, y], ...] (where a player stands to play) }. */
const PARTY_FOOD = Object.freeze(['cupcakes', 'sandwiches', 'fruit', 'punch', 'cookies', 'pie', 'candy', 'muffins']);
const PARTY_GAMES = Object.freeze({
  ringtoss: { name: 'Ring Toss', icon: '\u2B55', act: 'ring', prize: 'sugar_cookie', win: 'You tossed a ring right onto the peg!' },
  pinata:   { name: 'Pi\u00F1ata', icon: '\u{1F31F}', act: 'stick', prize: 'cupcake', win: 'Whack! The pi\u00F1ata burst and treats fell out!' },
  beanbag:  { name: 'Beanbag Toss', icon: '\u{1F3AF}', act: 'bag', prize: 'sugar_cookie', win: 'Plop! Your beanbag went right in the hole!' }
});
const PartyLayout = {
  _cache: new Map(),
  /** The props of a party (P: { x, y, r, venue, wedding, festival, event, w, h }): { props, chairs, games, food, cake, dance }. */
  of(P) {
    if (!P) return { props: [], chairs: [], games: [], food: [], cake: null, dance: null };
    const key = [P.x, P.y, P.r, P.venue || '', P.wedding ? 1 : 0, P.festival ? 1 : 0, P.event || '', P.w || 0, P.h || 0, P.homeParty ? 1 : 0, P.longTable ? 1 : 0].join('|');
    let L = PartyLayout._cache.get(key);
    if (!L) {
      L = P.event ? PartyLayout._event(P) : P.venue === 'home' ? PartyLayout._home(P) : PartyLayout._outdoor(P);
      L.chairs = L.props.filter(p => p.what === 'chair'); L.games = L.props.filter(p => p.what === 'game'); L.food = L.props.filter(p => p.what === 'table' && p.food);
      if (PartyLayout._cache.size > 24) PartyLayout._cache.clear();
      PartyLayout._cache.set(key, L);
    }
    return L;
  },
  /** A table of `n` pieces along x or y from (x, y), food on each, a chair on each side of every piece. */
  _table(out, x, y, along, n, foods, cloth, chairs = true) {
    for (let i = 0; i < n; i++) {
      const tx = along === 'x' ? x + i : x, ty = along === 'y' ? y + i : y, food = foods[i % foods.length];
      out.push({ what: 'table', x: tx, y: ty, along, food, cloth, end: n === 1 ? 2 : i === 0 ? -1 : i === n - 1 ? 1 : 0 });
      if (!chairs) continue;
      const ox = along === 'y' ? 0.78 : 0, oy = along === 'x' ? 0.78 : 0;
      out.push({ what: 'chair', x: tx - ox, y: ty - oy, face: Math.atan2(oy, ox) }, { what: 'chair', x: tx + ox, y: ty + oy, face: Math.atan2(-oy, -ox) });
    }
  },
  _game(out, x, y, game) {
    out.push({ what: 'game', game, x, y, spots: [[x + 1.1, y + 0.4], [x + 0.4, y + 1.1], [x + 1, y + 1]] });
  },
  /** Outdoors (the square, the green, a meadow): the bigger the spot, the more there is. */
  _outdoor(P) {
    const Z = Math.min(5.4, P.r || 5), x = P.x, y = P.y, out = [], cloth = P.wedding ? 'white' : P.festival ? 'gingham' : 'pink';
    const foods = P.festival ? ['pie', 'fruit', 'punch'] : P.wedding ? ['cupcakes', 'punch', 'fruit', 'cookies'] : PARTY_FOOD;
    const cake = P.wedding ? { x: x - 1.3, y: y + 0.5 } : { x, y };
    if (Z >= 4) {
      const n = Z >= 5 ? 3 : 2;
      PartyLayout._table(out, x - Z * 0.62, y - Z * 0.5 - n * 0.1, 'y', n, foods, cloth);
      PartyLayout._table(out, x - Z * 0.5 + 0.9, y - Z * 0.62, 'x', n, foods.slice(3).concat(foods.slice(0, 3)), cloth);
    } else if (Z >= 3) PartyLayout._table(out, x - Z * 0.66, y - 1, 'y', 2, foods, cloth);
    if (!P.festival) {
      if (Z >= 3) PartyLayout._game(out, x - Z * 0.2, y + Z * 0.7, 'ringtoss');
      if (Z >= 4) PartyLayout._game(out, x + Z * 0.7, y - Z * 0.2, 'pinata');
      if (Z >= 5) PartyLayout._game(out, x + Z * 0.62, y + Z * 0.62, 'beanbag');
      if (!P.wedding) out.push({ what: 'gifts', x: cake.x + 0.9, y: cake.y - 0.7 });
    }
    return { props: out, cake, dance: { x: x + Z * 0.22, y: y + Z * 0.22, r: Math.max(1.4, Z * 0.42) } };
  },
  /** In a home (P.w, P.h: half the room's floor): a table in the middle with the cake on it, chairs round it, a piñata in a corner, balloons. */
  _home(P) {
    const x = P.x, y = P.y, w = P.w || 3, h = P.h || 2.5, out = [];
    const n = P.longTable && w >= 3.4 ? 4 : 3, x0 = x - (n - 1) / 2;                       // (the Long Table: a longer table, more chairs: homeModules.js)
    PartyLayout._table(out, x0, y, 'x', n, n === 4 ? ['cupcakes', 'cake', 'sandwiches', 'punch'] : ['cupcakes', 'cake', 'punch'], 'pink');
    out.push({ what: 'chair', x: x0 - 0.85, y, face: 0 }, { what: 'chair', x: x0 + n - 0.15, y, face: Math.PI });
    PartyLayout._game(out, x + w - 1.6, y + h - 1.6, 'pinata');
    out[out.length - 1].spots = [[x + w - 1.6 - 0.9, y + h - 1.6 + 0.2], [x + w - 1.6 + 0.2, y + h - 1.6 - 0.9]];
    out.push({ what: 'balloons', x: x - w + 0.6, y: y + h - 0.6, seed: 1 }, { what: 'balloons', x: x + w - 0.6, y: y - h + 0.6, seed: 2 }, ...(P.homeParty ? [] : [{ what: 'gifts', x: x - w + 1.1, y: y + 0.1 }]));
    return { props: out, cake: { x, y, onTable: true }, dance: { x: x - 0.4, y: y + h - 1, r: 0.9 } };
  },
  /** A town event: picnic tables that suit the day. */
  _event(P) {
    const x = P.x, y = P.y, out = [], R = Math.min(8, (P.r || 4) + 0.3);
    if (R < 3) return { props: out, cake: null, dance: null };
    switch (P.event) {
      case 'ice_cream_day': PartyLayout._table(out, x + 2.3, y + 0.4, 'x', 1, ['icecream'], 'blue'); PartyLayout._table(out, x + 0.4, y + 2.3, 'y', 1, ['icecream'], 'blue'); break;
      case 'farm_day': PartyLayout._table(out, x - 2.4, y - 2.4, 'x', 2, ['fruit', 'sandwiches'], 'gingham'); break;
      case 'bunny_day': PartyLayout._table(out, x + 2.4, y - 0.6, 'y', 2, ['salad', 'cookies'], 'green'); break;
      case 'game_day': PartyLayout._table(out, x - 2.6, y + 2.6, 'x', 2, ['punch', 'cookies'], 'blue', false); break;
      case 'fishing_day': PartyLayout._table(out, x - 1.6, y + 1.2, 'x', 1, ['sandwiches'], 'gingham'); break;
      case 'skating_day': { const o = (P.rink || R * 0.7) + 1.2; PartyLayout._table(out, x + o * 0.7 + 1.1, y - o * 0.7 + 0.3, 'y', 1, ['cookies'], 'red'); break; }
      case 'pizza_day': for (let i = -2; i <= 2; i++) out.push({ what: 'chair', x: x + i * 0.8, y: y - i * 0.16 + 0.8, face: -Math.PI / 2 }, { what: 'chair', x: x + i * 0.8, y: y - i * 0.16 - 0.8, face: Math.PI / 2 }); break;
    }
    return { props: out, cake: null, dance: null };
  }
};
if (typeof module !== 'undefined') module.exports = { PartyLayout, PARTY_GAMES, PARTY_FOOD };
