/**
 * Windows over the screen (sheets and dialogs): the focus goes in, Tab stays inside, Escape and the phone's
 * Back button close the one on top, and when it closes the focus returns to where it was.
 */
const open = [];
const FOCUS = 'button, input, select, textarea, a[href]';

function onkeydown(e) {
  const top = open.at(-1);
  if (!top) return;
  if (e.key === 'Escape') return top.close?.();
  if (e.key !== 'Tab' || top.aside) return;
  const all = [...top.box.querySelectorAll(FOCUS)].filter(x => !x.disabled && x.offsetParent);
  if (!all.length) return;
  // (also when the button that had the focus was turned off)
  const a = document.activeElement, inside = top.box.contains(a) && a !== top.box;
  if (e.shiftKey && (!inside || a === all[0])) { e.preventDefault(); all.at(-1).focus(); }
  else if (!e.shiftKey && (!top.box.contains(a) || a === all.at(-1))) { e.preventDefault(); all[0].focus(); }
}

/* Back on a phone: one step of history stands for the open windows, so Back uses it up instead of leaving the app */
const touch = matchMedia('(pointer: coarse)');
let step = false, own = false;
function hold() { if (!step && touch.matches) { history.pushState({ dialog: 1 }, ''); step = true; } }
function onpopstate() {
  if (own) { own = false; if (open.length) hold(); return; }
  if (!step) return;
  step = false;
  open.at(-1)?.close?.();
  setTimeout(() => { if (open.length) hold(); });
}
function release() { if (!open.length && step) { step = false; own = true; history.back(); } }

/** use:dialog={{ close, first, aside }} (first: the focus goes to the first button, not to the window itself; aside: a panel beside the work, the focus stays there) */
export function dialog(box, { close, first = false, aside = false } = {}) {
  const before = document.activeElement, me = { box, close, aside };
  if (!open.length) { addEventListener('keydown', onkeydown); addEventListener('popstate', onpopstate); }
  open.push(me); hold();
  if (!aside) (first ? box.querySelector('button') : box)?.focus({ preventScroll: true });
  return {
    update(p) { me.close = p?.close; },
    destroy() {
      open.splice(open.indexOf(me), 1);
      if (!open.length) removeEventListener('keydown', onkeydown);
      setTimeout(release);                       // (not when another window opens right away)
      if (!aside && before?.isConnected) before.focus?.({ preventScroll: true });
    },
  };
}

/** use:outside={close}: a click beside the window closes it. Not one that began inside (marking text with the mouse) */
export function outside(node, close) {
  let down = false;
  const ondown = e => { down = e.target === node; }, onclick = e => { if (down && e.target === node) close?.(); down = false; };
  node.addEventListener('pointerdown', ondown); node.addEventListener('click', onclick);
  return { update(f) { close = f; }, destroy() { node.removeEventListener('pointerdown', ondown); node.removeEventListener('click', onclick); } };
}
