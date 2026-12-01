'use strict';
/* NETWORK - a FRIEND's end of an online game. It looks to the game exactly like LocalAdapter, but everything goes through the relay to
 * the host's browser, which runs the real simulation. This side only:
 *   - introduces itself (name + this device's secret player key, so the host can give back the character it saved last time),
 *   - batches inputs (15 messages a second instead of 30: the relay is billed per message),
 *   - rebuilds the full snapshots the game understands from the host's compact ones. */
class RemoteAdapter extends NetAdapter {
  /** @param {{base?:string, code:string, name:string, key:string}} options */
  constructor(options) {
    super();
    this.o = options; this.callback = null; this.backlog = []; this.conn = null; this.id = null;
    this.inputs = []; this.flushTimer = null; this.pingTimer = null;
    this.decoder = new AnimalDeltaDecoder(); this.playerDecoder = new PlayerDeltaDecoder(); this.npcDecoder = new PlayerDeltaDecoder(); this.trees = {}; this.forage = {}; this.boats = {}; this.drops = {}; this.parts = new RelayProtocol.Reassembler();
    this.roster = []; this.rtt = null; this.code = RelayProtocol.normalizeCode(options.code); this.listeners = [];
    this.pending = null; this.welcomed = false; this.ended = false;
    this.lastSnapshotAt = 0; this.jitterMs = 0; this.interpDelay = RemoteAdapter.MIN_DELAY;      // adaptive interpolation delay (see _trackJitter)
  }

  static get RETRY() { return ['closed', 'timeout', 'host_left']; }     // ways a session ends by accident (a network drop, a host that went away): the game then tries to rejoin by itself
  static get MIN_DELAY() { return 5; }                                  // ticks: the smallest buffer behind the host (a steady connection)
  static get MAX_DELAY() { return 12; }                                 // ticks: the most we will ever hold back for a bad one (0.4 s)

  static explain(reason, detail = {}) {
    return ({
      room_full: 'That game is full (4 players).', no_host: 'No game is being hosted with that code. Check the code, and that the host is still online.', room_taken: 'That room code is already in use.',
      unreachable: 'Could not reach the relay server. Check your connection (and the relay address in the lobby).', timeout: 'The host did not answer in time.',
      host_left: 'The host left the game.', kicked: detail.text || 'You were removed by the host.', ended: 'The host ended the session.', host_ended: 'The host ended the session. Your character was saved.',
      character_mismatch: 'The character on this device is not the one the host has saved for you.', character_missing: 'The host has no character saved for you in this world.', no_home: 'Every home in this world is taken.',
      closed: 'The connection was lost.', replaced: 'You joined this game again from another connection.', local: 'You left the game.', version: 'This game version does not match the host. Reload the page and try again.', bad_request: 'Could not join that game.'
    })[reason] || detail.text || 'Could not join the game.';
  }

  async connect() {
    this.ck = await RelayConnection.tokenOf(this.o.key);                   // (a hash of the player key: lets the relay replace this player's own dead connection at once)
    CONFIG.net.interpDelayTicks = RemoteAdapter.MIN_DELAY;                // snapshots arrive over the internet: buffer a little more (and more still if they turn out to be jittery: _trackJitter)
    const base = this.o.base || RelayConnection.baseUrl();
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      const fail = reason => { if (this.pending) { const p = this.pending; this.pending = null; const err = new Error(RemoteAdapter.explain(reason.reason || reason, reason)); err.reason = reason.reason || reason; p.reject(err); } };
      this.conn = new RelayConnection({
        url: RelayConnection.urlFor(base, { room: this.code, role: 'client', name: this.o.name, ck: this.ck }),
        onFrame: raw => this._onFrame(raw),
        onRelay: msg => { if (msg.ev === 'joined') this._sendJson({ t: 'hello', v: RelayProtocol.VERSION, name: this.o.name, key: this.o.key, appearance: this.o.appearance, claims: ClientSaves.claims(), fresh: this.o.fresh === true }); },
        onEnd: (reason, detail) => {
          if (this.pending) fail(reason === 'error' ? { reason: detail.code, text: detail.text } : reason);
          else this._finish(reason, detail);
        }
      });
      this.conn.open().catch(e => fail(e.reason || 'unreachable'));
      setTimeout(() => fail('timeout'), 20000);
    });
  }

  _sendJson(obj) { this.conn.send(JSON.stringify(obj)); }

  sendInput(input) { this.inputs.push(input); if (this.inputs.length >= 6) this._flush(); }
  sendCommand(command) { this._flush(); this._sendJson({ t: 'cmd', cmd: command }); }     // (flush first: commands must not overtake the movement before them)
  onSnapshot(cb) { this.callback = cb; const waiting = this.backlog; this.backlog = []; for (const s of waiting) cb(s); }
  _flush() { if (this.inputs.length) { this._sendJson({ t: 'inputs', list: this.inputs }); this.inputs = []; } }

  _onFrame(raw) {
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    if (msg.t === 'part') { const whole = this.parts.push(msg); if (!whole) return; try { msg = JSON.parse(whole); } catch (e) { return; } }
    switch (msg.t) {
      case 'welcome': this._onWelcome(msg); break;
      case 'denied': if (this.pending) { const p = this.pending; this.pending = null; const err = new Error(msg.text || RemoteAdapter.explain(msg.reason)); err.reason = msg.reason; err.detail = msg; p.reject(err); this.conn.close(); } break;
      case 'snapshot': this._onSnapshot(msg); break;
      case 'charsave': this._onCharacterSave(msg); break;
      case 'roster': this.roster = msg.players; this._emit({ type: 'roster' }); break;
      case 'ping': this._sendJson({ t: 'pong', ts: msg.ts }); break;
      case 'pong': if (typeof msg.ts === 'number') this.rtt = Math.max(0, Date.now() - msg.ts); break;
      case 'session_end': this._finish('host_ended', {}); break;
    }
  }

  _onWelcome(msg) {
    if (!this.pending || this.welcomed) return;
    this.welcomed = true; this.character = msg.character || null; this.id = msg.id; this.roster = (msg.session && msg.session.players) || []; this.hostName = (this.roster.find(p => p.host) || {}).name || 'Host';
    this.npcDecoder.players = JSON.parse(JSON.stringify(msg.npcs || {}));
    this.decoder.reset(msg.animals); this.trees = msg.trees || {}; this.forage = msg.forage || {}; this.boats = msg.boats || {}; this.drops = msg.drops || {};
    this.flushTimer = setInterval(() => this._flush(), 66);
    this.lastSnapshotAt = performance.now(); this.watchAt = this.lastSnapshotAt; this.stalled = false;
    this.watchTimer = setInterval(() => this._watch(), 1000);
    this.pingTimer = setInterval(() => this._sendJson({ t: 'ping', ts: Date.now() }), CONFIG.net.hostPingMs);
    const p = this.pending; this.pending = null; delete msg.t; p.resolve(msg);
  }

  /** The host just saved my character: keep my own copy on this device (clientSaves.js). */
  _onCharacterSave(msg) {
    if (!this.welcomed || typeof msg.world !== 'string' || !SaveData.sanitizeCharacter(msg.data)) return;
    this.saved = ClientSaves.put({ world: msg.world, worldName: msg.worldName, hostName: msg.hostName, cid: msg.cid, name: msg.name, savedAt: msg.savedAt, data: msg.data });
    this.copyAt = Date.now(); this._emit({ type: 'copySaved', ok: this.saved });
  }

  _onSnapshot(msg) {
    if (!this.welcomed) return;
    delete msg.t;
    this._trackJitter();
    msg.treesSame = !msg.trees; msg.forageSame = !msg.forage;                                     // (the host sends these long lists only when they change: tell the game so it does not re-apply an identical copy 15 times a second)
    msg.players = this.playerDecoder.decode(msg.players);
    msg.animals = this.decoder.decode(msg.animals);
    if (msg.npcs) msg.npcs = this.npcDecoder.decode(msg.npcs);                                   // (absent = nobody moved: the game keeps the last ones)
    if (msg.boats) this.boats = msg.boats;  msg.boats = this.boats;
    if (msg.drops) this.drops = msg.drops;  msg.drops = this.drops;
    if (msg.trees) this.trees = msg.trees;    msg.trees = this.trees;       // (the game treats a missing list as "everything regrew": always hand it the latest full one)
    if (msg.forage) this.forage = msg.forage; msg.forage = this.forage;
    if (this.callback) this.callback(msg); else this.backlog.push(msg);
  }

  /** Measures how unevenly snapshots arrive and sizes the interpolation buffer to match: a steady link keeps the small delay, a jittery one
   *  holds back more so a late snapshot is absorbed instead of freezing everybody and then jumping. Grows fast, shrinks slowly. */
  _trackJitter() {
    const now = performance.now(), expected = CONFIG.net.snapshotEvery * TICK_MS;
    if (this.lastSnapshotAt) {
      const dev = Math.abs(now - this.lastSnapshotAt - expected);
      this.jitterMs = dev > this.jitterMs ? this.jitterMs + (dev - this.jitterMs) * 0.5 : this.jitterMs * 0.99;       // a spike registers at once, then fades over ~5 s
      const want = Math.min(RemoteAdapter.MAX_DELAY, Math.max(RemoteAdapter.MIN_DELAY, CONFIG.net.snapshotEvery + 1 + Math.ceil(2 * this.jitterMs / TICK_MS)));
      this.interpDelay += want > this.interpDelay ? Math.min(1, want - this.interpDelay) : -Math.min(0.05, this.interpDelay - want);
      CONFIG.net.interpDelayTicks = this.interpDelay;
    }
    this.lastSnapshotAt = now;
  }

  /** The relay answers our keep-alive pings by itself, so a dead or frozen HOST looks like a healthy connection: the only sign is that snapshots stop. Say so after 4 s, and treat it as a lost
   *  connection (the game tries to rejoin) after 25 s. (A page that was frozen or throttled in the background wakes up with old timestamps: that is not the host's fault.) */
  _watch() {
    if (this.ended || !this.welcomed) return;
    const now = performance.now(), gap = now - this.watchAt; this.watchAt = now;
    if (gap > 3000) { this.lastSnapshotAt = now; return; }
    const quiet = now - this.lastSnapshotAt;
    if (quiet > 4000 && !this.stalled) { this.stalled = true; this._emit({ type: 'stalled' }); }
    else if (quiet <= 4000 && this.stalled) { this.stalled = false; this._emit({ type: 'resumed' }); }
    if (quiet > 25000) { this._finish('timeout', {}); try { this.conn.close(); } catch (e) { /* gone */ } }          // (finish FIRST: closing the connection would otherwise end the session as "you left")
  }

  _finish(reason, detail) {
    if (this.ended) return;
    this.ended = true; clearInterval(this.flushTimer); clearInterval(this.pingTimer); clearInterval(this.watchTimer);
    this._emit({ type: 'ended', reason, text: RemoteAdapter.explain(reason, detail), retry: this.welcomed && RemoteAdapter.RETRY.includes(reason) });      // (retry: a connection that was lost, not a session that was ended on purpose)
  }

  disconnect() {
    if (this.ended) return;
    try { this._flush(); this._sendJson({ t: 'bye' }); } catch (e) { /* socket already gone */ }
    clearInterval(this.flushTimer); clearInterval(this.pingTimer); clearInterval(this.watchTimer); this.ended = true;
    if (this.conn) this.conn.close();                                // (frames already sent are delivered before the close)
  }

  onSession(cb) { this.listeners.push(cb); }
  _emit(event) { for (const cb of this.listeners) { try { cb(event); } catch (e) { console.warn(e); } } }
  getSessionInfo() { return { role: 'client', online: !this.ended, code: this.code, players: this.roster.map(p => Object.assign({ rtt: p.id === this.id ? this.rtt : null }, p)), you: this.id, rtt: this.rtt, hostName: this.hostName, copyAt: this.copyAt || 0, copyOk: this.saved !== false, character: this.character }; }
}
