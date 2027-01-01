// iOS 26 bug, recorded on an iPhone with iOS 26.3 (unknown trigger): at times, after text was edited, a tap still
// sends mousedown and mouseup but never click, so every button is dead until the app is reopened. A browser sends
// click together with mouseup; if it has not come shortly after, this sends it.
export function replaceMissingClicks(): void {
  let press: { target: EventTarget | null; clicked: boolean } | null = null;
  // On window, like our click guards (bottom-sheet.tsx, page-transition.ts): a click they drop has still come,
  // and one sent from here passes them too
  window.addEventListener('mousedown', (e) => { press = { target: e.target, clicked: false }; }, true);
  window.addEventListener('click', (e) => { if (press && e.isTrusted) press.clicked = true; }, true);
  window.addEventListener('mouseup', (e) => {
    const mine = press;
    const { target, clientX, clientY } = e;
    // Ctrl-click opens the context menu on a Mac, without a click
    if (!mine || mine.target !== target || !(target instanceof Element) || e.button !== 0 || e.ctrlKey) return;
    setTimeout(() => {
      if (mine.clicked || !target.isConnected || target.closest(':disabled')) return;
      // detail: 1, as 0 (also what el.click() sends) stands for the keyboard
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1, clientX, clientY, view: window }));
    }, 50);
  }, true);
}
