'use strict';
/* CLIENT - tap one of your own ponies and a small bar appears above the tool bar: its name, Follow / Stay, a star (make it your main pony) and the job buttons (workSystem.js), and 🏠 Live here when you stand in a town (townSystem.js) (the server does it: serverOwned.js _ponyCmd). It closes after a few
 * seconds, when you walk away from the pony or when the pony is gone. The same buttons are on every pony's card in the Pony Book. */
class PonyCommandUI {
  constructor({ game, bus }) {
    this.game = game; this.id = null; this.until = 0;
    const el = this.root = document.createElement('div');
    el.id = 'ponyCmd'; el.hidden = true;
    el.innerHTML = '<span class="pcName"></span><button data-mode="follow" tabindex="-1">\u{1F43E} Follow</button><button data-mode="stay" tabindex="-1">\u{1F6D1} Stay</button><button data-mode="main" tabindex="-1" title="Make it your main pony: it always goes where you go">\u2B50</button><span class="pcJobs"><button data-job="wood" tabindex="-1" title="Woodcutter">\u{1FA93}</button><button data-job="gather" tabindex="-1" title="Gatherer">\u{1F9FA}</button><button data-job="apples" tabindex="-1" title="Apple Picker: picks apples into the Granary">\u{1F34E}</button><button data-job="rocks" tabindex="-1" title="Rock Gatherer: gathers stones and clay">\u{1FAA8}</button><button data-job="farm" tabindex="-1" title="Farmer">\u{1F955}</button><button data-job="build" tabindex="-1" title="Builder">\u{1F528}</button><button data-job="guard" tabindex="-1" title="Guard: keeps watch all night and fights off raiding bats">\u{1F6E1}\uFE0F</button><button data-job="helper" tabindex="-1" title="Helper: does whatever the town needs most">\u{1F9ED}</button><button data-job="balloons" tabindex="-1" title="Balloon Maker: makes balloons at the Craft Stockpile">\u{1F388}</button><button data-job="sew" tabindex="-1" title="Dressmaker: sews dresses at the Craft Stockpile">\u{1F9F5}</button></span><button data-mode="home" tabindex="-1" hidden>\u{1F3E0}</button><button data-mode="undress" tabindex="-1" hidden title="Take its dress off (back into your bag)">\u{1F457}\u2715</button><button data-mode="close" tabindex="-1" aria-label="Close">×</button>';
    document.body.appendChild(el);
    this.name = el.querySelector('.pcName');
    el.addEventListener('click', e => {
      const j = e.target.closest('button[data-job]');
      if (j && this.id) { const pet = this.pet(); this.game.ponyJob(this.id, pet && pet.job === j.dataset.job ? '' : j.dataset.job); this.until = performance.now() + 2500; return; }   // (a job: tap it again to stop)
      const b = e.target.closest('button[data-mode]'); if (!b || !this.id) return;
      if (b.dataset.mode === 'main') this.game.makeMainPonyOf(this.id);
      else if (b.dataset.mode === 'undress') this.game.net.sendCommand({ type: 'undressPony', animal: this.id });
      else if (b.dataset.mode === 'home') { const pet = this.pet(), here = this.townHere(); if (pet && here) this.game.townCmd('townJoin', { animal: this.id, town: pet.town === here.id ? '' : here.id, house: '' }); }   // (live in the town you stand in; tap again to move out)
      else if (b.dataset.mode !== 'close') this.game.ponyCmd(this.id, b.dataset.mode);
      this.until = performance.now() + (b.dataset.mode === 'close' ? 0 : 2500);                    // (a moment to see the answer, then it goes)
    });
    el.addEventListener('pointerdown', e => e.stopPropagation());                                   // (a tap on the bar is not a tap on the world behind it)
    bus.on('ponyCommand', id => { this.id = id; this.until = performance.now() + 8000; this.update(); });
    game.events.on('petsChanged', () => this.update());
  }
  /** The town you are standing in, or null. */
  townHere() { const me = this.game.local; return me && this.game.map ? Towns.at(this.game.map, me.x, me.y) : null; }
  /** The pet record of the pony being commanded, or null. */
  pet() { return this.id ? this.game.pets.find(p => p.id === this.id) || null : null; }
  update() {
    const pet = this.pet(), me = this.game.local;
    const away = pet && me ? Math.hypot(pet.x - me.x, pet.y - me.y) > 14 : false;
    const on = !!pet && !pet.stalled && !pet.away && performance.now() < this.until && !away;
    if (this.root.hidden !== !on) this.root.hidden = !on;                                          // (this runs with every pets list: no DOM write when nothing changed)
    if (!on) { if (!pet || performance.now() >= this.until) this.id = null; return; }
    this.name.textContent = (pet.birthday && pet.birthday.today ? '\u{1F382} ' : '') + (pet.look ? PonyLook.describe(pet.look).name : AnimalDefs[pet.type].name) + (pet.job ? ' · ' + WorkJobs[pet.job].name.toLowerCase() : pet.follow ? ' · following' : pet.stay ? ' · staying' : '');
    for (const b of this.root.querySelectorAll('[data-job]')) { b.classList.toggle('on', pet.job === b.dataset.job); b.disabled = !!pet.main; }
    this.root.querySelector('[data-mode=follow]').classList.toggle('on', !!pet.follow);
    this.root.querySelector('[data-mode=stay]').classList.toggle('on', !!pet.stay);
    const main = this.root.querySelector('[data-mode=main]'); main.classList.toggle('on', !!pet.main); main.disabled = !!pet.main;
    const here = this.townHere(), home = this.root.querySelector('[data-mode=home]'), lives = !!here && pet.town === here.id;
    home.hidden = !here || !!pet.main;
    this.root.querySelector('[data-mode=undress]').hidden = !pet.outfit;
    if (here) { home.classList.toggle('on', lives); home.textContent = lives ? '\u{1F3E0} Lives here' : '\u{1F3E0} Live here'; home.title = lives ? `Lives in ${here.name}: tap to move it out` : `Move it into ${here.name} (a free bed, or it camps)`; }
  }
}
