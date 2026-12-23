'use strict';
/* CLIENT - Options > For me: the child's own big switches, the first tab of the Options window (controlsUI.js). Read to me and a slow voice
 * (readAloud.js), music and sounds on or off (audioCore.js volumes), and the helper friend (helperFriend.js). Each is a picture button that says ON or OFF. */
const KidSwitches = {
  build() {
    const el = document.createElement('div'); el.className = 'kidBox';
    const vol = k => Math.round((typeof GameAudio !== 'undefined' ? GameAudio.volume(k) : 1) * 100);
    el.innerHTML = '<div class="gtitle">\u{1F31F} For me</div>' +
      '<div class="kidSwitches">' +
      '<button type="button" class="kidSw" data-k="read"><span class="ki">\u{1F5E3}\uFE0F</span><b>Read to me</b><i></i></button>' +
      '<button type="button" class="kidSw" data-k="slow"><span class="ki">\u{1F422}</span><b>Slow voice</b><i></i></button>' +
      '<button type="button" class="kidSw" data-k="music"><span class="ki">\u{1F3B5}</span><b>Music</b><i></i></button>' +
      '<button type="button" class="kidSw" data-k="sfx"><span class="ki">\u{1F514}</span><b>Sounds</b><i></i></button>' +
      '<button type="button" class="kidSw" data-k="helper"><span class="ki">\u{1F9DA}</span><b>Helper friend</b><i></i></button>' +
      '</div><p class="kidHint">Press and hold on any words to hear them.</p>';
    const get = { read: () => ReadAloud.on, slow: () => ReadAloud.slow, music: () => vol('music') > 0, sfx: () => vol('sfx') > 0, helper: () => typeof HelperFriend === 'undefined' || HelperFriend.on };
    const set = {
      read: v => { ReadAloud.on = v; if (v) ReadAloud.say('I will read to you!', { now: true }); },
      slow: v => { ReadAloud.slow = v; ReadAloud.say(v ? 'I will talk slowly.' : 'I will talk at the usual speed.', { now: true }); },
      music: v => GameAudio.setVolume('music', v ? 0.8 : 0), sfx: v => GameAudio.setVolume('sfx', v ? 1 : 0),
      helper: v => { if (typeof HelperFriend !== 'undefined') HelperFriend.on = v; }
    };
    const paint = () => { for (const b of el.querySelectorAll('.kidSw')) { const on = get[b.dataset.k](); b.classList.toggle('on', on); b.querySelector('i').textContent = on ? 'ON' : 'OFF'; } };
    for (const b of el.querySelectorAll('.kidSw')) b.addEventListener('click', () => { const k = b.dataset.k; if ((k === 'music' || k === 'sfx') && typeof GameAudio === 'undefined') return; set[k](!get[k]()); paint(); });
    if (typeof ReadAloud === 'undefined' || !ReadAloud.supported) { el.querySelector('[data-k="read"]').hidden = el.querySelector('[data-k="slow"]').hidden = true; el.querySelector('.kidHint').hidden = true; }
    paint(); return el;
  }
};
