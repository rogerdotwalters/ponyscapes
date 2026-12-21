'use strict';
/* CLIENT - dragging an item about the screen: out of the Bag, along the item bar, onto a pony. One ghost icon follows the pointer; where it is let
 * go decides what happens (the caller's onDrop). A mouse drags as soon as it moves; a finger on the bar too, but in the Bag (which scrolls) a
 * finger first rests on the item for a moment (longPress ms), so a swipe still scrolls the Bag. A press that never became a drag is a tap (onTap). */
const DRAG_START_PX = 8;

const DragItem = {
  active: false,
  /** Start watching a pointerdown. o: { icon: item id, count, canDrag, longPress (ms, touch only), onTap(), onStart(), onMove(x, y), onDrop(x, y), onCancel() } */
  begin(e, o) {
    const st = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, drag: false, ghost: null, timer: 0, dead: false, touch: e.pointerType !== 'mouse' };
    const waitHold = !!(o.longPress && st.touch);
    const noScroll = ev => { if (st.drag) ev.preventDefault(); };                 // (once dragging, a finger must not scroll the page or the Bag)
    const start = () => {
      if (st.drag || st.dead || !o.canDrag) return;
      st.drag = true; DragItem.active = true;
      const g = st.ghost = document.createElement('div'); g.className = 'invGhost';
      g.innerHTML = `<img alt="" src="${ItemIcons.url(o.icon)}">` + (o.count > 1 ? `<span>${o.count}</span>` : '');
      g.style.left = st.cx + 'px'; g.style.top = st.cy + 'px';
      document.body.appendChild(g); document.body.classList.add('itemDragging');
      if (o.onStart) o.onStart();
      if (st.touch && navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* (no buzz) */ }
    };
    if (waitHold) st.timer = setTimeout(start, o.longPress);
    const move = ev => {
      if (ev.pointerId !== st.id) return;
      st.cx = ev.clientX; st.cy = ev.clientY;
      if (!st.drag) {
        if (Math.hypot(st.cx - st.x, st.cy - st.y) < DRAG_START_PX) return;
        if (waitHold) { clearTimeout(st.timer); st.dead = true; finish(); return; }   // (a swipe before the hold: it is scrolling the Bag)
        start();
        if (!st.drag) return;
      }
      st.ghost.style.left = st.cx + 'px'; st.ghost.style.top = st.cy + 'px';
      if (o.onMove) o.onMove(st.cx, st.cy);
    };
    const finish = () => {
      clearTimeout(st.timer);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchmove', noScroll);
      if (st.ghost) st.ghost.remove();
      document.body.classList.remove('itemDragging'); DragItem.active = false;
    };
    const up = ev => {
      if (ev.pointerId !== st.id) return;
      const was = st.drag; finish();
      if (was) { if (ev.type === 'pointerup') o.onDrop(ev.clientX, ev.clientY); else if (o.onCancel) o.onCancel(); }
      else if (!st.dead && ev.type === 'pointerup' && o.onTap) o.onTap();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    window.addEventListener('touchmove', noScroll, { passive: false });
  },
  /** The item bar slot under a screen point (its index), or -1. */
  barAt(x, y) { const el = document.elementFromPoint(x, y), t = el && el.closest('.slot[data-bar]'); return t ? Number(t.dataset.bar) : -1; },
  /** Is the point over the game world (not a window, button or bar)? */
  overWorld(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {                                  // (a window being dragged out of is see-through: .dragging)
      if (el.closest('.dragging') || el.id === 'panelBackdrop') continue;              // (nor is the dim layer behind an open window)
      return el.id === 'game';
    }
    return false;
  }
};
