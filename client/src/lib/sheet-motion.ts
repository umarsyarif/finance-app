import { rubberBand, shouldClose, springAt, unRubberBand } from '@/lib/spring';

const SLOP = 6; // px before a touch is a drag
const REST = 0.5; // px from the target that counts as arrived
const VELOCITY_WINDOW = 100; // ms before the release that decide its speed
const DOUBLE_TAP = 300; // ms after opening in which a tap outside can only be the rest of a double tap
const FRAME = 16; // ms

type Drag = {
  id: number;
  x: number;
  y: number;
  mode: 'drag' | 'native' | null; // null: not decided yet
  caught: boolean; // the sheet was moving
  onHeader: boolean;
  from: number;
  slop: number;
  samples: { t: number; y: number }[];
};

export type SheetMotion = ReturnType<typeof createSheetMotion>;

// Moves a bottom sheet: springs and the finger. Writes straight to the elements, because React would be too slow.
// `onClosed` runs when it has arrived at the bottom; `mayClose` is asked before the user closes it.
// The panel holds a [data-sheet-header] and a [data-sheet-body].
export function createSheetMotion(panel: HTMLElement, backdrop: HTMLElement, onClosed: () => void, mayClose: () => boolean) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const createdAt = performance.now();
  let height = panel.offsetHeight;
  let y = 0; // 0 = open, height = closed
  let speed = 0; // px/s, while animating
  let frame = 0;
  let closing = false;
  let final = false; // the parent closed it: the finger has no say any more
  let touch: Drag | null = null;

  const setY = (value: number) => {
    y = value;
    panel.style.transform = `translate3d(0px, ${y}px, 0px)`;
    backdrop.style.opacity = String(Math.min(1, Math.max(0, 1 - y / (height || 1))));
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    speed = 0;
  };

  const animateTo = (target: 'open' | 'closed', velocity: number) => {
    stop();
    closing = target === 'closed';
    // Otherwise a second tap on Save, as the sheet leaves, would save twice
    panel.querySelector('[data-sheet-body]')?.toggleAttribute('inert', closing);
    if (closing) {
      height = panel.offsetHeight;
      (document.activeElement as HTMLElement | null)?.blur(); // the keyboard leaves together with the sheet
    }
    const from = y;
    const to = closing ? height : 0;
    const arrive = () => {
      stop();
      setY(to);
      if (closing) onClosed();
    };
    if (reducedMotion.matches) return arrive();
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now - FRAME; // counted from the first frame: rendering a large form must not eat the animation
      const s = springAt(from, to, velocity, (now - start) / 1000);
      // Done the first time it reaches or crosses the target, so it never bounces
      if (Math.abs(s.value - to) < REST || (s.value - to) * (from - to) <= 0) return arrive();
      setY(s.value);
      speed = s.velocity;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const fingerIn = (e: TouchEvent) => [...e.changedTouches].find((t) => t.identifier === touch?.id);

  const contentAtTop = (target: Element) => {
    for (let el: Element | null = target; el && el !== panel; el = el.parentElement) if (el.scrollTop > 0) return false;
    return true;
  };

  const onStart = (e: TouchEvent) => {
    if (final || (touch && e.touches.length > 1)) return; // a second finger changes nothing
    const { identifier, clientX, clientY } = e.changedTouches[0];
    const target = e.target as Element;
    // Catch it where it is. In the last few px of opening it counts as open, so the content can already be scrolled.
    const caught = closing || Math.abs(y) > SLOP;
    if (caught) stop();
    height = panel.offsetHeight;
    touch = {
      id: identifier, x: clientX, y: clientY, mode: null, caught,
      onHeader: !!target.closest('[data-sheet-header]'), from: y, slop: 0, samples: [{ t: e.timeStamp, y }],
    };
    // Once removed from the page (a skeleton giving way to the form), it is the only one to hear the end
    target.addEventListener('touchend', onEnd as EventListener, { signal: listeners.signal });
    target.addEventListener('touchcancel', onEnd as EventListener, { signal: listeners.signal });
  };

  const onMove = (e: TouchEvent) => {
    const finger = fingerIn(e);
    if (!touch || !finger) return;
    const dx = finger.clientX - touch.x;
    const dy = finger.clientY - touch.y;
    if (!touch.mode) {
      if (Math.hypot(dx, dy) < SLOP) return;
      const drag = touch.onHeader || touch.caught || (dy > Math.abs(dx) && contentAtTop(e.target as Element));
      touch.mode = drag ? 'drag' : 'native';
      if (drag) {
        stop();
        touch.from = y < 0 ? -unRubberBand(-y, height) : y;
        touch.slop = Math.max(-SLOP, Math.min(SLOP, dy)); // no jump as the drag starts...
        touch.samples[0].y -= touch.slop; // ...and still the finger's real speed
      }
    }
    if (touch.mode === 'native') return;
    if (e.cancelable) e.preventDefault();
    const pulled = touch.from + dy - touch.slop;
    setY(pulled < 0 ? -rubberBand(-pulled, height) : pulled);
    touch.samples.push({ t: e.timeStamp, y });
  };

  const onEnd = (e: TouchEvent) => {
    if (!touch || !fingerIn(e)) return;
    const { mode, caught, samples } = touch;
    touch = null;
    if (mode !== 'drag') {
      // Only a tap: carry on. Also after a touchcancel, as in the version tried on the phone.
      if (caught) animateTo(closing ? 'closed' : 'open', 0);
      return;
    }
    if (e.type === 'touchcancel') return animateTo('open', 0); // iOS took the touch, e.g. for its edge swipe
    const recent = samples.filter((s) => e.timeStamp - s.t <= VELOCITY_WINDOW);
    const first = recent[0];
    const last = recent.at(-1);
    const velocity = last && last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0;
    animateTo(shouldClose(y, velocity, height) && mayClose() ? 'closed' : 'open', velocity);
  };

  panel.addEventListener('touchstart', onStart, { passive: true, signal: listeners.signal });
  panel.addEventListener('touchmove', onMove, { passive: false, signal: listeners.signal });
  panel.addEventListener('touchend', onEnd, { signal: listeners.signal });
  panel.addEventListener('touchcancel', onEnd, { signal: listeners.signal });
  setY(height);

  return {
    open() {
      final = false;
      animateTo('open', speed);
    },
    // From where it is. `byParent`: for good, it cannot be caught any more.
    close(byParent = false) {
      final ||= byParent;
      if (closing && frame) return;
      if (!byParent && !mayClose()) return;
      touch = null;
      animateTo('closed', speed);
    },
    isOpening: () => (frame !== 0 && !closing) || performance.now() - createdAt < DOUBLE_TAP,
    destroy() {
      stop();
      listeners.abort();
    },
  };
}
