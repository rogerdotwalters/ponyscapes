/*
 * The Morning Report: at 7:00 each town's yesterday — what its ponies made, who ate and who went hungry,
 * who arrived, what happened — in a scroll that pops up once a day (townOrders.js _morningReport).
 */
const TownReport = {
  /** One town's report as HTML. */
  html(r) {
    const lines = [], made = Object.entries(r.made || {}).map(([g, n]) => `${(TownGoods[g] || {}).icon || ''} ${(TownGoods[g] || { name: g }).name.toLowerCase()} <b>${n}</b>`).join(', ');
    lines.push(`<div class="mrline">\u{1F6E0} Made: ${made || '<i>nothing</i>'}</div>`);
    lines.push(`<div class="mrline">\u{1F35E} Lunch: ${r.ate} ate${r.missed ? `, <b class="tbad">${r.missed} went hungry</b>` : ''}</div>`);
    if (r.arrived && r.arrived.length) lines.push(`<div class="mrline">\u{1F434} Arrived: ${r.arrived.map(TownReport.esc).join(', ')}</div>`);
    for (const n of r.notes || []) lines.push(`<div class="mrline">\u2022 ${TownReport.esc(n)}</div>`);
    if (r.low && r.low.length) lines.push(`<div class="mrline tbad">\u26A0 Running low: ${r.low.join(', ')}</div>`);
    lines.push(`<div class="mrline">\u{1F642} ${r.happy}% happy</div>`);
    return lines.join('');
  },
  esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
};

class MorningReportUI {
  constructor(game) {
    this.game = game;
    game.events.on('morningReport', e => this.show(e));
    game.events.on('adventureChanged', () => { if (this.held && !(game.adventure && game.adventure.on)) { const e = this.held; this.held = null; this.show(e); } });   // (held during a quest: shown when it is over)
  }
  show(e) {
    if (!e.towns || !e.towns.length) return;
    if (this.game.adventure && this.game.adventure.on) { this.held = e; return; }
    this.close();
    const el = document.createElement('div');
    el.className = 'mreport';
    el.innerHTML = `<div class="mrhead">\u{1F4DC} Morning Report <small>day ${e.day}</small><button class="mrclose" title="Close">\u2715</button></div>` +
      e.towns.map(r => `<div class="mrtown"><b>${TownReport.esc(r.name)}</b>${TownReport.html(r)}</div>`).join('') +
      '<div class="mrfoot">Set what each town keeps in store under <b>Town \u2192 Towns \u2192 Orders</b>.</div>';
    el.querySelector('.mrclose').addEventListener('click', () => this.close());
    document.body.appendChild(el);
    this.el = el;
  }
  close() { if (this.el) { this.el.remove(); this.el = null; } }
}
