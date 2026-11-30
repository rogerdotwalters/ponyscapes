'use strict';
/* CLIENT - the TOOL WHEEL: the five character tools in one big row in the middle of the lower screen, so stepping through them from a controller
 * is easy to follow from the sofa. It shows while a Wii Remote's shift button is held (the + pad then steps left / right through the tools) and for
 * a moment after a controller changed the tool (D-pad, a tap of the shift button). The keyboard, mouse and touch never bring it up: the tool bar
 * is right there for them. It only shows the choice; the choosing is ClientGame.selectSlot / cycleSlot, as everywhere else. */
const TOOL_WHEEL_FLASH_MS = 1300;

class ToolWheelUI {
  constructor({ game, pad, bus }) {
    this.game = game; this.pad = pad; this.until = 0; this.key = '';
    const el = this.el = document.createElement('div');
    el.id = 'toolWheel'; el.hidden = true; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="twRow"></div><div class="twName"></div><div class="twHint"></div>';
    document.body.appendChild(el);
    this.row = el.querySelector('.twRow'); this.name = el.querySelector('.twName'); this.hint = el.querySelector('.twHint');
    game.events.on('selectedSlotChanged', () => { if (pad.connected && pad.active) this.until = performance.now() + TOOL_WHEEL_FLASH_MS; this.key = ''; });
    game.events.on('gearChanged', () => { this.key = ''; });
    bus.on('padActive', on => { if (!on) this.until = 0; });
  }

  /** Once per frame. */
  update() {
    const show = this.pad.connected && this.pad.active && (this.pad.wiiShift || performance.now() < this.until) && !this.pad.menuMode;
    if (this.el.hidden === show) { this.el.hidden = !show; this.el.classList.toggle('held', !!this.pad.wiiShift); }
    if (show) this._render();
  }

  _render() {
    const g = this.game, gear = g.gear || {}, inHand = g.hand >= 0 ? g.inventory.getSlot(g.hand) : null;
    const key = ToolSlots.map(n => gear[n] || '').join(',') + '|' + g.selectedSlot + '|' + (inHand ? inHand.id : '') + '|' + this.pad.family;
    this.el.classList.toggle('held', !!this.pad.wiiShift);
    if (key === this.key) return;
    this.key = key;
    this.row.innerHTML = ToolSlots.map((slot, i) => {
      const item = gear[slot], on = i === g.selectedSlot && !inHand;
      const pic = item ? `<img alt="" src="${ItemIcons.url(item)}">` : `<span class="twEmpty">${TOOL_SLOT_NAMES[slot]}</span>`;
      return `<div class="twSlot${on ? ' on' : ''}${item ? '' : ' empty'}">${pic}<b>${i + 1}</b></div>`;
    }).join('');
    const cur = gear[ToolSlots[g.selectedSlot]];
    this.name.textContent = inHand ? `${ItemDefs[inHand.id] ? ItemDefs[inHand.id].name : inHand.id} (in hand)` : cur && ItemDefs[cur] ? `${ItemDefs[cur].name} · ${toolVerb(cur)}` : `${TOOL_SLOT_NAMES[ToolSlots[g.selectedSlot]]} slot: empty`;
    this.hint.textContent = `${this.pad.label('LEFT')} / ${this.pad.label('RIGHT')} step`;
  }
}
