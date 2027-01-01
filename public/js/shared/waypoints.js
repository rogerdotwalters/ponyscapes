'use strict';
/* SHARED (pure) - waypoints: the places worth walking to. Each kind of place can be switched on or off on the Map (client/ui/waypointOverlay.js then
 * draws a line to each one that is on, on screen; the Map shows every place, and the ones switched on glow):
 *   quest      where the step of every quest under way points (the villager to hand things to, a place to visit, a puzzle node, the Cave Bear's cave
 *              and cubs); a town warned of a SHAPESHIFTER attack, or under one (shapeshifterSystem.js), until it is over
 *   home       your home
 *   meadows    Meadowbrook (the village and the town round it)
 *   kingdom    the Apple Kingdom
 *   treasure   the X of a treasure map, a cave mouth a scroll marked
 *   towns      the other towns (ones players founded) and the Travelling Merchant's wagon
 *   stables    your two nearest stables
 * collect(game) reads a ClientGame (questLog, npcs, worldMap, treasureMaps, questMarks) and gives [{ id, group, x, y, label, sub, color, glyph, icon }]
 * (glyph: a plain mark; icon: a picture for the Map and the switches). */
const Waypoints = {
  GROUPS: Object.freeze(['quest', 'home', 'meadows', 'kingdom', 'treasure', 'towns', 'stables']),
  /** What the Map's switches show: a picture and a short name for each group. */
  INFO: Object.freeze({
    quest: { icon: '\u2B50', name: 'Quests' }, home: { icon: '\u{1F3E0}', name: 'Home' }, village: { icon: '\u26F2', name: 'Village' },
    meadows: { icon: '\u{1F33C}', name: 'Meadowbrook' }, kingdom: { icon: '\u{1F451}', name: 'Kingdoms' }, treasure: { icon: '\u{1F48E}', name: 'Treasure' },
    towns: { icon: '\u{1F3D8}\uFE0F', name: 'Towns' }, stables: { icon: '\u{1F434}', name: 'Stables' }
  }),
  DEFAULTS: Object.freeze({ quest: true, home: false, meadows: true, kingdom: true, treasure: false, towns: false, stables: false }),
  COLORS: Object.freeze({ quest: '#ffd24a', interest: '#ff7a6a', treasure: '#ff7a6a', home: '#7fd1ff', kingdom: '#e5483a', village: '#ffb347', meadows: '#9be36b', towns: '#e3a92b', stables: '#e0a868' }),
  /** The Apple Kingdom's town, if the world has one (townSystem.js). */
  kingdom(game) { const t = ((game.worldMap || game.map || {}).towns || {}).apple_kingdom; return t ? { x: t.x, y: t.y, name: t.name || 'Apple Kingdom' } : null; },
  TOWN: Object.freeze({ x: 20.5, y: 20.5, name: 'Village' }),           // the village square: the map always points the way back
  /** How close counts as "arrived" (tiles): the line and the label go away. */
  ARRIVED: 2.5,

  /** Where a villager of this kind is (their dot in the snapshot), else their favourite spot. */
  npcSpot(game, type) {
    for (const id in game.npcs || {}) if (game.npcs[id].type === type) return { x: game.npcs[id].x, y: game.npcs[id].y };
    const def = Npcs.get(type);
    const h = def && npcHome(def, game.map && game.map.terrain);
    return h ? { x: h.x, y: h.y } : null;
  },
  homeSpot() { const H = Village.home; return { x: (H.x0 + H.x1 + 1) / 2, y: (H.y0 + H.y1 + 1) / 2 }; },

  /** Where this step of this quest points, as { x, y, near } (near: how close is "there"), or null. */
  questSpot(game, q, step) {
    const map = game.worldMap;
    switch (step.type) {
      case 'deliver': { const n = Waypoints.npcSpot(game, q.giver); return n && Object.assign({ follow: true }, n); }   // (a pony who walks about: a straight guide, not a road route)
      case 'talk': { const n = Waypoints.npcSpot(game, step.npc); return n && Object.assign({ follow: true }, n); }
      case 'minigame': return { x: Village.roundup.gate.x, y: Village.roundup.gate.y, near: 3 };                // (the Round-Up: the gate of the old fence)
      case 'puzzle': { const n = PuzzleNodes.get(step.node); return n ? { x: n.x, y: n.y } : null; }
      case 'visit': { const spot = QuestWhere.ofStep(map, step); return spot && Object.assign({ near: step.radius || 3 }, spot); }
      case 'event': {
        const ring = step.ring | 0;
        if (step.event === 'cubs') {                                                  // the nearest lost cub you have tracked, else the cave the trail starts at
          const me = game.local || { x: 0, y: 0 };
          let best = null;
          for (const m of game.questMarks || []) if (m.ring === ring) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (!best || d < best.d) best = { d, x: m.x + 0.5, y: m.y + 0.5 }; }
          if (best) return { x: best.x, y: best.y, follow: true };
        }
        return QuestWhere.resolve(map, 'cave:' + ring);
      }
    }
    return null;
  },

  /** Every stable and barn built on the map, as [{ x, y }]: a walk over every built tile, so kept until something is built or taken down (map.builtRev: buildSystem.js). */
  stablesOf(map) {
    const built = map.built || {}, c = map._stables;
    if (c && c.built === built && c.rev === (map.builtRev || 0)) return c.list;
    const list = [];
    for (const key in built) { const tile = built[key]; if (tile && (tile.c === 'stable' || tile.c === 'barn')) list.push({ x: keyTileX(key) + 0.5, y: keyTileY(key) + 0.5 }); }
    map._stables = { built, rev: map.builtRev || 0, list };
    return list;
  },
  /** Every waypoint there is right now (all three groups; the caller filters by what is switched on). */
  collect(game) {
    const out = [], C = Waypoints.COLORS, me = game.local;
    if (!me || !game.worldMap) return out;
    for (const q of QuestDefs.all()) {
      const cur = QuestLog.current(game.questLog, q);
      if (!cur) continue;
      const spot = Waypoints.questSpot(game, q, cur.step);
      if (spot) out.push({ id: 'q:' + q.id, group: 'quest', x: spot.x, y: spot.y, near: spot.near, follow: !!spot.follow, label: q.title, sub: cur.step.text + QuestLog.countText(cur.step, cur.progress), color: C.quest, glyph: cur.step.type === 'talk' || cur.step.type === 'deliver' ? '?' : '!', icon: cur.step.type === 'talk' || cur.step.type === 'deliver' ? '\u2753' : '\u2757' });
    }
    const adv = game.adventure;                                                                       // a pony adventure: an arrow to the leader while you are far from them, else to what to do
    if (adv && adv.on && !game.grid) {
      const lead = game.npcs && game.npcs[adv.lead], far = lead && Math.hypot(lead.x - me.x, lead.y - me.y) > 10, at = far || !adv.goal ? lead : adv.goal;
      if (at) out.push({ id: 'adv', group: 'quest', x: at.x, y: at.y, near: 3, follow: at === lead, label: adv.icon + ' ' + adv.title, sub: far ? 'your friends are waiting' : 'Part ' + adv.chapter, color: '#ff9ad5', glyph: '\u2605', icon: adv.icon });
    }
    for (const t of Object.values(game.worldMap.townInfo || {})) {                                   // a shapeshifter attack: an arrow to the town, like a quest's
      if (!t.shift) continue;
      out.push({ id: 'shift:' + t.id, group: 'quest', x: t.x, y: t.y, near: 8, label: 'Shapeshifters: ' + t.name, sub: t.shift.phase === 'live' ? 'attacking now: unmask the stranger ponies' : 'they attack at ' + t.shift.at + ':00 tonight', color: '#c27bff', glyph: '\u26A0', icon: '\u26A0\uFE0F' });
    }
    for (const t of Object.values(game.worldMap.townInfo || {})) if (t.wagon) out.push({ id: 'wagon:' + t.id, group: 'towns', x: t.wagon.x, y: t.wagon.y, near: 3, label: 'Merchant', sub: 'in ' + t.name + ' until ' + t.wagon.until + ':00', color: '#e2a93b', glyph: '\u{1F3AA}', icon: '\u{1F3AA}' });   // (merchantSystem.js)
    for (const m of game.treasureMaps || []) out.push({ id: 'x:' + m.key, group: 'treasure', x: m.tx + 0.5, y: m.ty + 0.5, label: m.kind === 'dungeon' ? 'Cave' : 'Treasure', sub: '', color: C.treasure, glyph: m.kind === 'dungeon' ? '\u25D3' : '\u2716', icon: m.kind === 'dungeon' ? '\u{1F573}\uFE0F' : '\u274C' });
    const stables = Waypoints.stablesOf(game.worldMap).map(s => ({ x: s.x, y: s.y, d: Math.hypot(s.x - me.x, s.y - me.y) }));
    stables.sort((a, b) => a.d - b.d);
    for (const s of stables.slice(0, 2)) out.push({ id: `s:${s.x},${s.y}`, group: 'stables', x: s.x, y: s.y, label: 'Stable', sub: '', color: C.stables, glyph: '\u25A0', icon: '\u{1F434}' });
    const T = Waypoints.TOWN, towns = game.worldMap.towns || {};
    if (!towns.meadows) out.push({ id: 'town', group: 'meadows', x: T.x, y: T.y, near: 6, label: 'Meadowbrook', sub: 'the village square', color: C.meadows, glyph: '\u273F', icon: '\u{1F33C}' });   // (a world without towns yet: the village square)
    for (const t of Object.values((game.worldMap.towns) || {})) {                                 // the towns (townSystem.js): Meadowbrook, the Apple Kingdom, towns players founded
      if (t.id === 'apple_kingdom') { out.push({ id: 'kingdom', group: 'kingdom', x: t.x, y: t.y, near: 6, label: t.name || 'Apple Kingdom', sub: 'the Apple family\'s kingdom', color: C.kingdom, glyph: '\u265B', icon: '\u{1F34E}' }); continue; }
      const K = typeof Kingdoms !== 'undefined' && Kingdoms.has && Kingdoms.has(t.id) ? Kingdoms.get(t.id) : null;
      if (K) { out.push({ id: 'kingdom:' + t.id, group: 'kingdom', x: t.x, y: t.y, near: 6, label: t.name || K.name, sub: K.blurb || 'a kingdom', color: K.banner, glyph: '\u265B', icon: K.icon }); continue; }
      if (t.id === 'meadows') { out.push({ id: 'meadows', group: 'meadows', x: t.x, y: t.y, near: 6, label: t.name || 'Meadowbrook', sub: 'your town', color: C.meadows, glyph: '\u273F', icon: '\u{1F33C}' }); continue; }
      out.push({ id: 'town:' + t.id, group: 'towns', x: t.x, y: t.y, near: 6, label: t.name, sub: 'a town', color: C.towns, glyph: '\u2691', icon: '\u{1F3D8}\uFE0F' });
    }
    const home = Waypoints.homeSpot();
    out.push({ id: 'home', group: 'home', x: home.x, y: home.y, label: 'Home', sub: '', color: C.home, glyph: '\u2302', icon: '\u{1F3E0}' });
    return out;
  }
};
