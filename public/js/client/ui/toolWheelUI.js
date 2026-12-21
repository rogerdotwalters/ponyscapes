'use strict';
/* CLIENT - the TOOL WHEEL: the item bar (itemBar.js) in one big row in the middle of the lower screen, so stepping through them from a controller
 * is easy to follow from the sofa. It shows for a moment after a controller changed the tool (D-pad left / right). The keyboard, mouse and touch
 * never bring it up: the tool bar is right there for them. It only shows the choice; the choosing is ClientGame.selectSlot / cycleSlot, as everywhere else. */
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
    game.events.on('gearChanged', () => { this.key = ''; }); game.events.on('itemBarChanged', () => { this.key = ''; });
    bus.on('padActive', on => { if (!on) this.until = 0; });
  }

  /** Once per frame. */
  update() {
    const show = this.pad.connected && this.pad.active && performance.now() < this.until && !this.pad.setupActive;
    if (this.el.hidden === show) this.el.hidden = !show;
    if (show) this._render();
  }

  _render() {
    const g = this.game, gear = g.gear || {}, inHand = g.hand >= 0 ? g.inventory.getSlot(g.hand) : null, lit = g.barIndex();
    const views = g.bar.map(e => ItemBar.view(e, gear, g.inventory));
    const key = JSON.stringify(views) + '|' + lit + '|' + (inHand ? inHand.id : '') + '|' + this.pad.family;
    if (key === this.key) return;
    this.key = key;
    this.row.innerHTML = views.map((v, i) => {
      if (!v || (!v.id && !v.tool)) return '';
      const pic = v.id ? `<img alt="" src="${ItemIcons.url(v.id)}">` : `<span class="twEmpty">${TOOL_SLOT_NAMES[v.tool]}</span>`;
      return `<div class="twSlot${i === lit ? ' on' : ''}${v.id && (v.tool || v.have) ? '' : ' empty'}">${pic}<b>${(i + 1) % 10}</b></div>`;
    }).join('');
    const held = g.heldItemId();
    this.name.textContent = inHand ? `${ItemDefs[inHand.id] ? ItemDefs[inHand.id].name : inHand.id}${inHand.count > 1 ? ' x' + inHand.count : ''}` : held && ItemDefs[held] ? `${ItemDefs[held].name} · ${toolVerb(held)}` : `${TOOL_SLOT_NAMES[ToolSlots[g.selectedSlot]]} slot: empty`;
    this.hint.innerHTML = `${padIcon('LEFT', this.pad)}${padIcon('RIGHT', this.pad)} step`;
  }
}
