'use strict';
/* TOOLS - the relay's room rules (src/relayLogic.js) against an in-memory room:  node tools/test-relay.js
 * who may host / join, full rooms, and the recovery rules: a host or friend coming back replaces their own dead connection at once, and a silent socket is swept away. */
const assert = require('assert');
const { RelayLogic } = require('../public/js/shared/relayLogic.js');
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };

/** A room: sockets with attachments, what each was sent, what each was closed with, and how long each has been silent (idle[ws], settable by the test). */
function room() {
  const socks = [], r = { socks, idle: new Map(), sent: new Map(), closed: new Map() };
  r.io = {
    sockets: () => socks.filter(s => !r.closed.has(s.ws)).map(s => ({ ws: s.ws, att: s.att })),
    send: (ws, text) => r.sent.get(ws).push(JSON.parse(text.startsWith('{') ? text : '{"raw":' + JSON.stringify(text) + '}')),
    close: (ws, code, reason) => { if (!r.closed.has(ws)) r.closed.set(ws, { code, reason }); },
    setAtt: (ws, att) => { socks.find(s => s.ws === ws).att = att; },
    idleMs: ws => r.idle.get(ws) || 0
  };
  r.open = (opts) => { const ws = { id: socks.length }; socks.push({ ws, att: null }); r.sent.set(ws, []); RelayLogic.open(r.io, ws, opts); return ws; };
  r.att = ws => socks.find(s => s.ws === ws).att;
  r.events = ws => r.sent.get(ws).filter(m => m.t === 'relay').map(m => m.ev);
  r.close = ws => { const att = r.att(ws); r.closed.set(ws, r.closed.get(ws) || { code: 1000 }); RelayLogic.close(r.io, ws, att); };
  return r;
}
const HK = 'hosttoken1234', CK1 = 'clienttoken111', CK2 = 'clienttoken222';

test('a host opens a room; a second host without the token is refused', () => {
  const r = room(), h = r.open({ role: 'host', hk: HK });
  assert.deepStrictEqual(r.events(h), ['hosting']);
  const h2 = r.open({ role: 'host', hk: 'someoneelse99' });
  assert.deepStrictEqual(r.events(h2), ['error']); assert.strictEqual(r.closed.get(h2).code, RelayLogic.CODES.ROOM_TAKEN);
  assert(!r.closed.has(h), 'the first host is untouched');
});
test('the same host coming back replaces its dead connection at once, and its friends are told (they rejoin the new host)', () => {
  const r = room(), h = r.open({ role: 'host', hk: HK }), c = r.open({ role: 'client', name: 'A', ck: CK1 });
  const h2 = r.open({ role: 'host', hk: HK });
  assert.deepStrictEqual(r.events(h2), ['hosting']);
  assert.strictEqual(r.closed.get(h).code, RelayLogic.CODES.REPLACED);
  assert.strictEqual(r.closed.get(c).code, RelayLogic.CODES.HOST_LEFT); assert(r.events(c).includes('host_left'));
  r.close(h);                                                                                 // (the old host's close event arrives late: it must not bother anyone)
  assert(!r.events(c).includes('peer_leave') && !r.events(h2).includes('host_left'));
});
test('a host that has gone silent is replaced by anyone opening the room (even without the token); a live one is not', () => {
  const r = room(), h = r.open({ role: 'host', hk: HK });
  assert.strictEqual(r.closed.has(r.open({ role: 'host', hk: 'other-token-xx' })), true, 'refused while the host is live');
  r.idle.set(h, RelayLogic.STALE_MS + 1000);
  const h3 = r.open({ role: 'host', hk: 'other-token-yy' });
  assert.deepStrictEqual(r.events(h3), ['hosting']); assert.strictEqual(r.closed.get(h).code, RelayLogic.CODES.REPLACED);
});
test('friends get c1, c2, c3; the fourth is refused; a client with no host is refused', () => {
  const r = room(); assert.strictEqual(r.closed.get(r.open({ role: 'client' })).code, RelayLogic.CODES.NO_HOST);
  const h = r.open({ role: 'host' }), cs = [1, 2, 3].map(i => r.open({ role: 'client', name: 'P' + i, ck: 'tokentoken' + i }));
  assert.deepStrictEqual(cs.map(c => r.att(c).cid), ['c1', 'c2', 'c3']);
  assert.strictEqual(r.closed.get(r.open({ role: 'client', ck: 'tokentoken9' })).code, RelayLogic.CODES.ROOM_FULL);
  assert.deepStrictEqual(r.events(h), ['hosting', 'peer_join', 'peer_join', 'peer_join']);
});
test('the same friend reconnecting replaces their old connection: the host hears they left, they get a seat, nobody else is touched', () => {
  const r = room(), h = r.open({ role: 'host' }), a = r.open({ role: 'client', name: 'A', ck: CK1 }), b = r.open({ role: 'client', name: 'B', ck: CK2 });
  const a2 = r.open({ role: 'client', name: 'A', ck: CK1 });
  assert.strictEqual(r.closed.get(a).code, RelayLogic.CODES.REPLACED); assert(!r.closed.has(b));
  const hostGot = r.sent.get(h).filter(m => m.t === 'relay').map(m => m.ev + (m.cid ? ':' + m.cid : ''));
  assert.deepStrictEqual(hostGot, ['hosting', 'peer_join:c1', 'peer_join:c2', 'peer_leave:c1', 'peer_join:c1'], 'leave first, then the new join');
  assert.strictEqual(r.att(a2).cid, 'c1');
  r.close(a);                                                                                 // (the old socket's close event arrives late: it must not make the host drop the NEW c1)
  assert.strictEqual(r.sent.get(h).filter(m => m.ev === 'peer_leave').length, 1);
});
test('a full room sweeps dead seats: a friend who vanished does not lock the others out', () => {
  const r = room(), h = r.open({ role: 'host' }), cs = [1, 2, 3].map(i => r.open({ role: 'client', name: 'P' + i, ck: 'tokentoken' + i }));
  r.idle.set(cs[1], RelayLogic.STALE_MS + 5000);
  const d = r.open({ role: 'client', name: 'D', ck: 'tokentoken4' });
  assert.deepStrictEqual(r.events(d), ['joined']); assert.strictEqual(r.closed.get(cs[1]).code, RelayLogic.CODES.REPLACED);
  assert.strictEqual(r.att(d).cid, 'c2', 'the freed seat');
  assert(r.sent.get(h).some(m => m.ev === 'peer_leave' && m.cid === 'c2'));
});
test('tokens are only used when well formed; a junk token is ignored', () => {
  const r = room(), h = r.open({ role: 'host', hk: '<script>' });
  assert.strictEqual(r.att(h).hk, '');
  const h2 = r.open({ role: 'host', hk: '<script>' }); assert.strictEqual(r.closed.get(h2).code, RelayLogic.CODES.ROOM_TAKEN, 'an empty token never matches');
});
test('a host leaving still sends its friends home; a friend leaving tells the host', () => {
  const r = room(), h = r.open({ role: 'host' }), a = r.open({ role: 'client', ck: CK1 });
  r.close(a); assert(r.events(h).includes('peer_leave'));
  const b = r.open({ role: 'client', ck: CK2 }); r.close(h);
  assert(r.events(b).includes('host_left')); assert.strictEqual(r.closed.get(b).code, RelayLogic.CODES.HOST_LEFT);
});
console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
