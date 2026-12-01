'use strict';
/* CLIENT - the Session panel (and its small helpers) for hosted games: who is playing, the room code, when the game was last saved,
 * and the buttons to save now, remove a player, or end the session. A friend sees the same panel with a Leave button. */
class Toasts {
  constructor(root) { this.root = root; }
  show(text, kind = 'info', ms = 4200) {
    const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = text; this.root.appendChild(el);
    while (this.root.children.length > 4) this.root.removeChild(this.root.firstChild);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  }
}

class SessionUI {
  /** @param {{panel, body, closeButton, badge, endOverlay, adapter, toasts, confirm}} o  confirm: ConfirmUI */
  constructor(o) {
    Object.assign(this, o); this.since = 1e9; this.finished = false;
    this.banner = document.createElement('div'); this.banner.id = 'netBanner'; this.banner.hidden = true; document.body.appendChild(this.banner);          // "Waiting for the host..." while snapshots have stopped
    o.closeButton.addEventListener('click', () => this.close());
    o.body.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) this._act(b.dataset.act, b.dataset); });
    o.adapter.onSession(ev => this._onEvent(ev));
  }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.structure = null; this.render(); }
  close() { this.panel.hidden = true; }
  tick(ms) {
    if ((this.since += ms) < 1000) return;
    this.since = 0; this.updateBadge(); if (this.isOpen) this.render();
  }

  get isHost() { return this.adapter instanceof HostAdapter; }
  static mmss(ms) { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  updateBadge() {
    const info = this.adapter.getSessionInfo(); if (!info) return;
    const n = info.players.length, saved = info.lastSavedAt ? ' &middot; saved ' + LobbyUI.ago(info.lastSavedAt) : '';
    this.badge.innerHTML = info.online ? `<i></i>${info.code} &middot; ${n}/${CONFIG.sim.maxPlayers}${this.isHost ? saved : ''}` : `<i class="off"></i>offline${saved}`;
    this.badge.hidden = false;
  }

  render() {
    const info = this.adapter.getSessionInfo(), host = this.isHost, E = LobbyUI.escape;
    const key = JSON.stringify([host, info.online, info.code, info.persistent, info.worldName, info.hostName, info.you, info.players.map(p => [p.id, p.name, p.slot, p.host, p.cid]), (info.homes || []).map(h => [h.site, h.owner, h.online])]);
    if (key === this.structure && this.body.firstChild) { this._live(info); return; }      // nothing structural changed: only the ticking text moves
    this.structure = key;
    const players = info.players.map(p => {
      const you = host ? p.host : p.id === info.you, ping = p.rtt != null ? Math.round(p.rtt) + ' ms' : (you ? '' : '...');
      return `<div class="splayer"><i style="background:${CONFIG.sim.slotColors[p.slot]}"></i><span class="sn">${E(p.name)}</span><em>${p.host ? 'host' : ''}${you ? (p.host ? ', you' : 'you') : ''}</em><span class="sping" data-ping="${p.id}">${ping}</span>` +
        `${host && !p.host && p.cid ? `<button data-act="kick" data-cid="${p.cid}" data-name="${E(p.name)}">Remove</button>` : ''}</div>`;
    }).join('');
    let html = '';
    if (info.online) html += `<div class="scodeRow"><span class="scode">${info.code}</span>${host ? '<button data-act="copylink">Copy invite link</button>' : ''}<button data-act="copycode">Copy code</button></div>` +
      `<div class="shint">${host ? 'Up to 3 friends can join with this code.' : `Playing in ${E(info.hostName || 'the host')}'s game.`}</div>`;
    else html += `<div class="soffline">${host ? 'Offline: friends cannot join right now.' : 'You are disconnected.'}</div>${host ? '<button class="sbig" data-act="online">Invite friends online</button>' : ''}`;
    html += `<div class="sheader">Players (${info.players.length}/${CONFIG.sim.maxPlayers})</div><div class="splayers">${players}</div>`;
    if (host && info.homes && info.homes.length) {
      html += '<div class="sheader">Homes</div><div class="splayers">' + info.homes.map(h =>
        `<div class="splayer"><span class="sn">${E(h.name)}</span><em>${h.owner ? E(h.owner) + (h.online ? '' : ', away') : 'empty'}</em>` +
        `${h.owner && !h.online ? `<button data-act="clearhome" data-key="${E(h.key)}" data-name="${E(h.owner)}">Clear</button>` : ''}</div>`).join('') +
        '</div><div class="sdim">Every player is given a home. Clearing the home of someone who is away frees it for a new player (their room is emptied).</div>';
    }
    if (host) {
      html += `<div class="sheader">${E(info.worldName)}</div><div class="ssave"><div data-live="saved"></div><div class="sdim" data-live="next"></div></div>` +
        `<div class="sdim">Everyone's character is saved to <b>your</b> browser's database: when they leave, on every auto-save, and when you end the session.</div>` +
        (info.persistent ? '' : '<div class="swarn">This browser cannot keep saves after you close the page.</div>') +
        '<div class="srowbtns"><button data-act="save">Save now</button><button class="danger" data-act="end">End session &amp; save</button></div>';
    } else {
      html += `<div class="sdim"><span data-live="rtt"></span>The host keeps your character, and this device keeps a copy: <span data-live="copy"></span> When you come back with this device the host checks it is the same character.</div>` +
        '<div class="srowbtns"><button class="danger" data-act="leave">Leave game</button></div>';
    }
    this.body.innerHTML = html;
    this._live(info);
  }

  /** The text that changes every second, updated in place: the buttons around it are never rebuilt (a rebuild in the middle of a tap loses the tap). */
  _live(info) {
    const set = (name, text) => { const el = this.body.querySelector('[data-live="' + name + '"]'); if (el && el.textContent !== text) el.textContent = text; };
    set('saved', info.saving ? 'Saving...' : info.lastSavedAt ? 'Last saved ' + LobbyUI.ago(info.lastSavedAt) : 'Not saved yet');
    set('next', 'Next auto-save in ' + SessionUI.mmss((info.nextAutoSaveAt || 0) - Date.now()) + ' (every ' + CONFIG.net.autosaveMinutes + ' min)');
    set('copy', info.copyAt ? (info.copyOk ? 'copy saved ' + LobbyUI.ago(info.copyAt) + '.' : 'could not be kept (no room on this device).') : 'waiting for the first copy.');
    set('rtt', info.rtt != null ? 'Your delay to the host: ' + Math.round(info.rtt) + ' ms. ' : '');
    for (const p of info.players) { const el = this.body.querySelector('[data-ping="' + p.id + '"]'); if (el) { const text = p.rtt != null ? Math.round(p.rtt) + ' ms' : (p.host || p.id === info.you ? '' : '...'); if (el.textContent !== text) el.textContent = text; } }
  }

  _act(act, data) {
    const a = this.adapter;
    if (act === 'copycode' || act === 'copylink') {
      const text = act === 'copycode' ? a.getSessionInfo().code : a.shareLink();
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => this.toasts.show(act === 'copycode' ? 'Code copied' : 'Invite link copied', 'ok'), () => window.prompt('Copy this:', text));
    } else if (act === 'save') a.saveAll('manual');
    else if (act === 'clearhome') this.confirm.askCustom({ title: `Clear ${data.name}'s home?`, text: `${data.name} is away. Their home is emptied (chests and bins) and given up. Their character stays saved; they are given a new home if one is free when they come back.`, goLabel: 'Clear home', keepLabel: 'Keep', onGo: () => a.clearHome(data.key).then(ok => this.toasts.show(ok ? 'Home cleared' : 'They are playing right now', ok ? 'ok' : 'bad')) });
    else if (act === 'kick') this.confirm.askCustom({ title: `Remove ${data.name}?`, text: `${data.name} will be disconnected. Their character is saved first, and they can rejoin with the code.`, goLabel: 'Remove', keepLabel: 'Keep', onGo: () => a.kick(data.cid, 'Removed by the host') });
    else if (act === 'online') a.startOnline().then(() => this.render(), e => this.toasts.show(RemoteAdapter.explain(e.reason, e) , 'bad'));
    else if (act === 'end') this.confirm.askCustom({ title: 'End the session?', text: 'Everyone is disconnected. The world and every player\'s character are saved to your browser first.', goLabel: 'End & save', keepLabel: 'Keep playing', onGo: () => this._endHost() });
    else if (act === 'leave') this.confirm.askCustom({ title: 'Leave the game?', text: 'The host keeps your character. You can come back with the same code while the host is online.', goLabel: 'Leave', keepLabel: 'Stay', onGo: () => { a.disconnect(); this._ended('You left the game. The host keeps your character.'); } });
  }

  async _endHost() { await this.adapter.endSession(); this._ended('Session ended. The world and every player\'s character were saved to your browser.'); }

  _onEvent(ev) {
    const T = this.toasts;
    if (ev.type === 'joined') T.show(ev.name + (ev.fresh ? ' started a new character' : ev.restored ? ' rejoined' : ' joined') + ' the game', 'ok');
    else if (ev.type === 'left') T.show(ev.name + (ev.why === 'kicked' ? ' was removed' : ' left') + '. Their character was saved', 'info');
    else if (ev.type === 'saved') { if (ev.reason !== 'created' && ev.reason !== 'background') T.show(ev.reason === 'autosave' ? 'Game auto-saved' : 'Game saved', 'ok', 2200); }
    else if (ev.type === 'saveFailed') T.show('Could not save: ' + ev.error, 'bad', 7000);
    else if (ev.type === 'relayLost') T.show('Lost the connection to the relay. Your game carries on and was saved. Friends were disconnected: they are rejoining, and you are taking room ' + (ev.code || '') + ' back...', 'bad', 9000);
    else if (ev.type === 'online') T.show(ev.restored ? 'Back online in room ' + ev.code + ': friends can rejoin' : 'Room ' + ev.code + ' is open', 'ok');
    else if (ev.type === 'relayGaveUp') T.show('Could not get back online. Open the Session panel and press Go online for a new room.', 'bad', 9000);
    else if (ev.type === 'congested') T.show('Your connection is too slow to keep up: friends may see the game lag until it clears', 'bad', 6000);
    else if (ev.type === 'stalled') { this.banner.textContent = 'Waiting for the host...'; this.banner.hidden = false; }
    else if (ev.type === 'resumed') this.banner.hidden = true;
    else if (ev.type === 'ended' && !this.isHost) { this.banner.hidden = true; if (ev.retry) this._reconnect(ev); else this._ended(ev.text); }
    if (this.isOpen) this.render();
    this.updateBadge();
  }

  _ended(text) {
    if (this.finished) return; this.finished = true;
    this.endOverlay.querySelector('h2').textContent = 'Session over';
    this.endOverlay.querySelector('#endText').textContent = text; this.endOverlay.hidden = false;
    this.endOverlay.querySelector('#endBack').textContent = 'Back to the lobby';
    this.endOverlay.querySelector('#endBack').onclick = () => { location.href = location.pathname; };
  }

  /** The connection was lost by accident (a network drop, a host that went away): do not strand the player on a dead screen. Wait until this page's own server answers again (a reload
   *  while offline would only show the browser's error page), then reload straight into joining the same room again (the lobby keeps trying for a couple of minutes: it is the host that may be
   *  the one reconnecting). The host kept the character, so they come back as they were. */
  _reconnect(ev) {
    if (this.finished) return; this.finished = true;
    const code = this.adapter.code, started = Date.now(), card = this.endOverlay, back = card.querySelector('#endBack');
    card.querySelector('h2').textContent = 'Connection lost';
    const say = text => { card.querySelector('#endText').textContent = text; };
    say(ev.text + ' Reconnecting to room ' + code + '...'); card.hidden = false;
    back.textContent = 'Give up'; let stop = false;
    back.onclick = () => { stop = true; try { sessionStorage.removeItem('ponyscapes.rejoin'); } catch (e) { /* none kept */ } location.href = location.pathname; };
    const attempt = async () => {
      if (stop) return;
      if (Date.now() - started > 150000) { say('Could not get back into the game. Check your connection and the host, then use the room code ' + code + ' to join again.'); back.textContent = 'Back to the lobby'; return; }
      try {
        const r = await fetch(location.pathname + '?probe=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
        if (r.ok) { try { sessionStorage.setItem('ponyscapes.rejoin', JSON.stringify({ code, since: started })); } catch (e) { /* the lobby will just ask */ } location.replace(location.pathname + '?join=' + code + '&rejoin=1'); return; }
      } catch (e) { /* still offline */ }
      say(ev.text + ' Waiting for your connection to come back (' + Math.round((Date.now() - started) / 1000) + ' s)...'); setTimeout(attempt, 2500);
    };
    setTimeout(attempt, 1200);
  }
}
