'use strict';
/* TOOLS - pony adventures and the main characters' stories (shared/adventureSystem.js, data/adventures.js):  node tools/test-adventures.js
 * every main character tells a story in three chapters, each with friends who make sense; talking to them starts the next chapter; only one
 * adventure runs at a time; the leader takes you to other lands through the gateways and waits while you lag; find / shoo / use / choose all
 * work (the creatures never hurt you and never come back); the party walks home, the reward is shared and the next chapter opens; stopping or
 * leaving sends everyone home; it all survives a save; the card and the dialogue say the right short things. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(5); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  S.visits = { t: 1e9, cur: null, asked: {} };                                  // (no visitors on their own: visitors.js has its own test)
  GameSettings.setClock(S.tick, 10 * 24 + 9);
  globalThis.npc = id => S.npcs.npcs['n_' + id];
  globalThis.standBy = n => { P.x = n.x + 1; P.y = n.y; };
  /* a player who keeps up: walks after the leader, into the things to find, picks the first answer */
  globalThis.play = (maxSecs, opts = {}) => {
    for (let i = 0; i < maxSecs * 20; i++) {
      const st = S.adventures.stateFor(); if (!st.on) return i / 20;
      if (opts.stopAt && st.step && st.step.do === opts.stopAt && !st.pause) return -1;
      let tx = null, ty = null; const lead = S.npcs.npcs[st.lead];
      if (st.step && st.step.do === 'find' && !st.pause) { const o = st.objs.filter(o => !o.done).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0]; if (o) { tx = o.x; ty = o.y; } }
      else if (st.step && st.step.do === 'choose' && st.choice < 0 && !st.pause) S.adventures.choose(A, opts.answer || 0);
      if (tx === null) { tx = lead.x - 1.5; ty = lead.y; }
      const d = Math.hypot(tx - P.x, ty - P.y), v = 3.2 / 20; if (d > 0.05) { P.x += (tx - P.x) / d * Math.min(v, d); P.y += (ty - P.y) / d * Math.min(v, d); }
      S.step();
    }
    return null;
  };`);

test('every main character has a story of three chapters, and every pony, place, item and picture in it exists', () => {
  const r = JSON.parse(run(`JSON.stringify((() => { const bad = [], counts = {};
    for (const g of Adventures.givers()) counts[g] = Adventures.story(g).map(a => a.chapter).join('');
    for (const a of Adventures.all()) {
      if (!Npcs.get(a.giver)) bad.push(a.id + ' giver');
      for (const [i] of a.reward.items || []) if (!ItemDefs[i]) bad.push(a.id + ' item ' + i);
      const party = new Set([a.giver]);
      for (const s of a.steps) {
        if (s.do === 'meet') party.add(s.who);
        for (const w of [s.who, s.by].concat((s.options || []).map(o => o.by))) if (w && !Npcs.get(w)) bad.push(a.id + ' pony ' + w);
        for (const w of [s.by].concat((s.options || []).map(o => o.by))) if (w && !party.has(w)) bad.push(a.id + ' ' + w + ' speaks before joining');
        if (s.do === 'go' && !['meadows', 'orchard', 'mushroom', 'forest', 'village'].includes(s.to) && !Npcs.get(s.to)) bad.push(a.id + ' place ' + s.to);
        if (s.look && !Adventures.LOOKS[s.look]) bad.push(a.id + ' look ' + s.look);
        if (s.do === 'shoo' && !AnimalDefs[s.foe]) bad.push(a.id + ' foe ' + s.foe);
        for (const o of s.options || []) if (o.gift && !ItemDefs[o.gift[0]]) bad.push(a.id + ' gift');
      }
      if (party.size < 2) bad.push(a.id + ' has only one pony');
      if (a.steps[a.steps.length - 1].do !== 'home') bad.push(a.id + ' does not end at home');
    }
    return { bad, counts, n: Adventures.all().length }; })())`));
  assert.deepStrictEqual(r.bad, []);
  assert.strictEqual(Object.keys(r.counts).length, 14);                     // (13 main characters, and Spike)
  for (const [g, c] of Object.entries(r.counts)) assert.strictEqual(c, '123', g);
});

test('talking to a main character starts the first chapter of their story; only one adventure at a time', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    const C = npc('celestia'); standBy(C);
    const farAway = (() => { P.x += 30; const ok = S.adventures.start(A, C.id); P.x -= 30; return ok; })();
    const ok = S.adventures.start(A, C.id), id = S.adventures.cur.id;
    standBy(npc('trixie')); const second = S.adventures.start(A, 'n_trixie');
    const note = S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text).pop();
    standBy(C); S.step(); S.step();
    return { farAway, ok, id, second, note, adv: C.adv, st: S.adventures.stateFor() }; })())`));
  assert.strictEqual(r.farAway, false, 'you must be beside them');
  assert.ok(r.ok); assert.strictEqual(r.id, 'sunstones');
  assert.strictEqual(r.second, false); assert.match(r.note, /already on an adventure/);
  assert.ok(r.adv, 'Celestia is out of her day');
  assert.strictEqual(r.st.on, true); assert.strictEqual(r.st.chapter, 1); assert.strictEqual(r.st.of, 3); assert.strictEqual(r.st.story, 'The Sun\u2019s Song');
});

test('the leader waits for you when you fall behind, and calls to you', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    play(60, { stopAt: 'go' });                                                    // (Luna has joined: now they set off)
    const L = npc('celestia'); P.x = L.x - 25; P.y = L.y;
    const x0 = L.x, y0 = L.y; for (let i = 0; i < 20 * 10; i++) S.step();
    const st = S.adventures.stateFor();
    return { moved: Math.hypot(L.x - x0, L.y - y0), waiting: st.waiting, step: st.step.do, party: st.party, say: L.say }; })())`));
  assert.strictEqual(r.step, 'go');
  assert.ok(r.moved < 1, 'stayed put: ' + r.moved);
  assert.strictEqual(r.waiting, true);
  assert.deepStrictEqual(r.party, ['n_celestia', 'n_luna']);
});

test('they lead you through the gateway into the Mushroom Kingdom; grumpy creatures there never hurt you and never come back', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    P.x = npc('celestia').x - 1; P.y = npc('celestia').y;
    const t = play(300, { stopAt: 'shoo' }); const L = npc('celestia');
    const zone = S.map.layers.zones.at(L.x, L.y).index, foes = S.adventures.cur.foes.map(id => S.animals.animals[id]);
    const harmless = foes.every(a => a && a.adv && a.level === 1);
    const hp0 = P.hp; for (let i = 0; i < 20 * 3; i++) { P.x = foes[0].x; P.y = foes[0].y; S.step(); }
    const respawn = S.animals.respawns.length;
    const t2 = play(120, { stopAt: 'use' }); const back = S.animals.respawns.length - respawn;
    return { t, zone, harmless, hurt: hp0 - P.hp, t2, back, got: S.adventures.stateFor().step.do }; })())`));
  assert.strictEqual(r.t, -1, 'reached the shoo step');
  assert.strictEqual(r.zone, 3, 'in the Mushroom Kingdom');
  assert.ok(r.harmless);
  assert.ok(r.hurt <= 0, 'not hurt: ' + r.hurt);
  assert.strictEqual(r.t2, -1); assert.strictEqual(r.back, 0, 'no respawns');
});

test('only the one who started can choose; the answer gets a reply; home again shares the reward and opens part 2', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    const B = S.addPlayer(); S.players[B].x = P.x; S.players[B].y = P.y;
    play(60, { stopAt: 'choose' });
    S.adventures.choose(B, 1); const byOther = S.adventures.cur.choice;
    S.adventures.choose(A, 0); const luna = npc('luna').say;
    const coins0 = S.inventories[A].count('gold_coin'), apples0 = S.inventories[A].count('golden_apple');
    const t = play(400);
    const done = Object.assign({}, S.adventures.done), freed = !npc('celestia').adv && !npc('luna').adv || S.adventures.leaving.length > 0;
    return { byOther, luna, t, done, coins: S.inventories[A].count('gold_coin') - coins0, apples: S.inventories[A].count('golden_apple') - apples0,
      next: Adventures.next('celestia', S.adventures.done).id, freed, finale: S.pendingEvents.filter(e => e.type === 'advDone').length }; })())`));
  assert.strictEqual(r.byOther, -1, 'another player cannot answer');
  assert.match(r.luna, /scared of the dark/);
  assert.ok(r.t > 0, 'finished');
  assert.deepStrictEqual(r.done, { sunstones: 1 });
  assert.strictEqual(r.coins, 50); assert.strictEqual(r.apples, 1);
  assert.strictEqual(r.next, 'sleepy_sun');
  assert.ok(r.freed);
  assert.ok(r.finale >= 1);
});

test('a friend who lives in another land comes to meet the party (no long walk there and back)', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    for (let i = 0; i < 20 * 60; i++) S.step();
    const C = npc('cheerilee'); standBy(C); S.adventures.start(A, C.id);
    const t = play(60, { stopAt: 'go' }), st = S.adventures.stateFor();
    return { t, party: st.party.length, near: st.party.every(id => Math.hypot(S.npcs.npcs[id].x - C.x, S.npcs.npcs[id].y - C.y) < 12) }; })())`));
  assert.strictEqual(r.t, -1); assert.strictEqual(r.party, 4); assert.ok(r.near);
});

test('Stop sends everyone home with nothing given; a player leaving ends it too', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    S.adventures.stop(A); const a = S.adventures.cur === null, held = ['cheerilee', 'apple_bloom', 'scootaloo', 'sweetie_belle'].filter(id => npc(id).adv && !S.adventures.leaving.some(l => l.id === 'n_' + id));
    for (let i = 0; i < 20 * 200; i++) S.step();
    const D = npc('derpy'); standBy(D); S.adventures.start(A, D.id); const started = !!S.adventures.cur;
    S.leaveHuman ? S.leaveHuman(A) : S.adventures.forget(A);
    return { a, held, started, after: S.adventures.cur, done: S.adventures.done }; })())`));
  assert.ok(r.a); assert.deepStrictEqual(r.held, []);
  assert.ok(r.started); assert.strictEqual(r.after, null);
  assert.deepStrictEqual(r.done, { sunstones: 1 }, 'nothing counted');
});

test('the stories told so far survive a save', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    S.adventures.done.night_lanterns = 2;
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld ? SaveData.exportWorld(S) : SaveData.export(S)));
    const S2 = new GameServer(5, { world: SaveData.sanitizeWorld(data.world || data) });
    return S2.adventures.done; })())`));
  assert.deepStrictEqual(r, { sunstones: 1, night_lanterns: 2 });
});

test('a finished story can be played again (a chapter at random, smaller reward), and each day one pony is keen', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    const S3 = new GameServer(5); for (const a of Adventures.story('luna')) S3.adventures.done[a.id] = 1;
    const again = S3.adventures.chapterFor('luna'), story = Adventures.story('luna').map(a => a.id);
    S3.adventures.today = null; S3.adventures.update(S3.tick);
    return { again: story.includes(again.id), next: Adventures.next('luna', S3.adventures.done), today: S3.adventures.today.giver, keen: !!Adventures.next(S3.adventures.today.giver, S3.adventures.done) }; })())`));
  assert.ok(r.again); assert.strictEqual(r.next, null);
  assert.ok(r.today && r.today !== 'luna' && r.keen, 'a pony whose story is not over: ' + r.today);
});

test('the card and the dialogue use few, kind words', () => {
  const { ctx } = require('./headless')();
  const fs = require('fs'), path = require('path');
  const vm = require('vm');
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public/js/client/ui/adventureUI.js'), 'utf8') + ';globalThis.AdventureUI = AdventureUI;', ctx);
  const line = (a, mine) => JSON.parse(vm.runInContext(`JSON.stringify(AdventureUI.line(${JSON.stringify(a)}, ${mine}))`, ctx));
  assert.deepStrictEqual(line({ giver: 'celestia', step: { do: 'go' } }, true), ['\u{1F43E}', 'Follow Celestia!']);
  assert.deepStrictEqual(line({ giver: 'celestia', step: { do: 'go' }, waiting: true }, true), ['\u{1F44B}', 'Celestia is waiting for you!']);
  assert.strictEqual(line({ giver: 'celestia', step: { do: 'find', look: 'sunstone' } }, true)[1], 'Find the sunstones!');
  assert.strictEqual(line({ giver: 'luna', step: { do: 'shoo', foe: 'slime' } }, true)[1], 'Shoo the slimes!');
  assert.strictEqual(line({ giver: 'celestia', step: { do: 'meet', who: 'luna' } }, true)[1], 'Go with Celestia to find Luna');
  assert.match(line({ giver: 'celestia', step: { do: 'choose', q: 'Pick?' } }, false)[1], /your friend is choosing/);
});

test('Spike is away until he comes to find you; he walks up, says hello, has a star; his story starts by him; he goes away after', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    S.adventures.stop();
    for (let i = 0; i < 20 * 30 && S.adventures.cur; i++) S.step();
    if (!S.players[A]) { globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; }      // (the test before this one sent the first player away)
    const sp = npc('spike'); S.spike = { t: 99999, visit: null }; S._spikeTick();
    const hiddenAtFirst = !S.npcs.states()[sp.id] && !S.npcs.visible()[sp.id];
    P.x = 10.5; P.y = 10.5;
    const came = S._spikeCome(A);
    const shown = !!S.npcs.states()[sp.id], said = sp.say, star = S.adventures.stateFor().spike;
    for (let i = 0; i < 20 * 6; i++) { S._spikeTick(); S.npcs.update(S.tick, [P]); }
    const close = Math.hypot(sp.x - P.x, sp.y - P.y);
    standBy(sp); const started = S.adventures.start(A, sp.id), giver = S.adventures.cur && S.adventures.cur.def.giver;
    S.adventures.stop(); for (let i = 0; i < 20 * 30 && S.adventures.cur; i++) S.step();
    S.spike.visit.stay = 0; S._spikeTick();
    for (let i = 0; i < Math.ceil(10 / TICK_DT); i++) { S._spikeTick(); S.npcs.update(S.tick, [P]); }      // (he has up to 8 s to walk off)
    return { hiddenAtFirst, came, shown, said, star, close, started, giver, goneAfter: !S.npcs.states()[sp.id], next: S.spike.t };
  })())`));
  assert.ok(r.hiddenAtFirst, 'Spike is hidden while he is away');
  assert.ok(r.came && r.shown && /Spike/.test(r.said) && r.star, 'he comes, is seen, says hello, with a star: ' + JSON.stringify(r));
  assert.ok(r.close < 3, 'he walks up close to you: ' + r.close);
  assert.ok(r.started && r.giver === 'spike', 'talking to him starts his adventure');
  assert.ok(r.goneAfter && r.next > 60, 'after a while he waves bye and goes, and comes again later');
});

console.log(`${passed} passed`);
