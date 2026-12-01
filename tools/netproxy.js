'use strict';
/* TOOLS - a TCP proxy in front of the relay so a test can break the network the way a real one breaks: cut() destroys the connections (both ends see them vanish, no goodbye),
 * stall() holds the bytes in both directions without closing anything (a half-dead link), and stall(role, false) lets them through again. WebSocket connections are tracked by the
 * role in their URL ('host' / 'client'), so a test can lose just the host's or just the friends'. Used by tools/test-multiplayer.js. */
const net = require('net');
function startProxy(targetPort, listenPort) {
  const conns = [];
  const server = net.createServer(client => {
    const up = net.connect(targetPort, '127.0.0.1'), c = { client, up, role: null, stalled: false, dead: false, held: [] };
    conns.push(c);
    let first = true;
    client.on('data', d => { if (first) { first = false; const m = /GET \/ws\?[^ ]*role=(\w+)/.exec(d.toString('latin1', 0, 400)); if (m) c.role = m[1]; } if (!c.stalled) up.write(d); else c.held.push(['up', d]); });
    up.on('data', d => { if (!c.stalled) client.write(d); else c.held.push(['client', d]); });
    const bye = () => { c.dead = true; client.destroy(); up.destroy(); };
    client.on('error', bye); up.on('error', bye); client.on('close', bye); up.on('close', bye);
  });
  server.listen(listenPort, '127.0.0.1');
  const live = role => conns.filter(c => !c.dead && c.role && (!role || c.role === role));
  return {
    port: listenPort,
    sockets: role => live(role).length,
    cut: role => { for (const c of live(role)) { c.dead = true; c.client.destroy(); c.up.destroy(); } },
    stall: (role, on = true) => { for (const c of live(role)) { c.stalled = on; if (!on) { for (const [to, d] of c.held) (to === 'up' ? c.up : c.client).write(d); c.held = []; } } },
    close: () => { for (const c of conns) { c.client.destroy(); c.up.destroy(); } server.close(); }
  };
}
module.exports = { startProxy };
