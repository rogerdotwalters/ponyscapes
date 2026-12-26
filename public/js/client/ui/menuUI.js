'use strict';
/* CLIENT - the Menu: a small window in the middle of the screen. At the top the room and its code (or "offline" and a button to go online); then Inventory,
 * Character (tools, clothes, bag), Pony Book, Town, Journal, Map and Options; at the bottom Save, Load and Exit.
 * Options (the Controls window) holds Controls, Sound, Soundtrack, Graphics and, for the host, Dev settings. */
const MENU_SECTIONS = [
  { id: 'inventory', label: 'Bag',      icon: '\u{1F392}' },
  { id: 'gear',      label: 'Me',       icon: '\u{1F984}' },
  { id: 'ponies',    label: 'Ponies',   icon: '\u{1F4D6}' },
  { id: 'town',      label: 'Town',     icon: '\u{1F3D8}\uFE0F' },                       // the Town window: ponies' jobs and homes, towns, building projects, storage (townUI.js)
  { id: 'plan',      label: 'Plan',     icon: '\u{1F4D0}' },                            // the Town Plan: drag your buildings to new places (townPlanUI.js)
  { id: 'stickers',  label: 'Stickers', icon: '\u{1F4D2}' },                            // the sticker book: animals met, colours caught, things done (stickers.js)
  { id: 'journal',   label: 'Quests',   icon: '\u{1F4DC}' },
  { id: 'puzzles',   label: 'Puzzles',  icon: '\u{1F31F}' },                            // the daily spelling and counting puzzles (challengeUI.js): only from here, not a button on the screen
  { id: 'map',       label: 'Map',      icon: '\u{1F5FA}\uFE0F' },
  { id: 'options',   label: 'Settings', icon: '\u2699\uFE0F' }
];

class MenuUI {
  /** @param {{panel, body, title, closeButton, game, onPick:(sectionId)=>void, onAction:(act)=>void}} opts  act: 'online' | 'save' | 'load' | 'exit' */
  constructor({ panel, body, title, closeButton, game, onPick, onAction }) {
    this.panel = panel; this.body = body; this.title = title; this.game = game; this.onPick = onPick; this.onAction = onAction;
    closeButton.addEventListener('click', () => this.close());
    body.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.section) this.onPick(b.dataset.section);
      else if (b.dataset.act) this.onAction(b.dataset.act);
    });
  }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.refresh(); }
  close() { this.panel.hidden = true; }

  /** The room line: "Room · ABCDE" when the game is open to friends, "Offline" (with a Go online button for the host) when it is not. */
  _room() {
    const s = this.game.session, info = s && s.getSessionInfo(), host = s instanceof HostAdapter;
    if (info && info.online) return { text: `\u{1F465} Room ${info.code}`, online: true, host };
    return { text: '\u2630 Menu', online: false, host, canGo: !!s && host };
  }

  refresh() {
    const room = this._room(), hasSession = !!this.game.session;
    this.title.textContent = room.text;
    this.body.innerHTML =
      (room.canGo ? '<div class="menuOnline"><button data-act="online" tabindex="-1">\u{1F465} Play with friends</button><small class="menuHelp">Up to 3 friends join with a room code</small></div>' : '') +
      '<div class="menuList">' + MENU_SECTIONS.map(s => `<button data-section="${s.id}" tabindex="-1"><span class="mIcon">${s.icon}</span><span class="mLabel">${s.label}</span></button>`).join('') + '</div>' +
      '<div class="menuFoot">' +
        `<button data-act="save" tabindex="-1"${hasSession ? '' : ' disabled'}>\u{1F4BE} Save</button>` +
        `<button data-act="load" tabindex="-1"${hasSession ? '' : ' disabled'}>\u{1F4C2} Load</button>` +
        '<button data-act="exit" class="danger" tabindex="-1">\u{1F6AA} Exit</button></div>';
  }
}
