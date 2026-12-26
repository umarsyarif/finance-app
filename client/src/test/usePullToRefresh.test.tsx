import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePullToRefresh, PULL_THRESHOLD } from '@/hooks/use-pull-to-refresh';

const touch = (type: string, x: number, y: number, target: EventTarget = document.body) => {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: { clientX: number; clientY: number }[] };
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
  target.dispatchEvent(event);
};

// Drag from (x, y) by (dx, dy) and release
const drag = async (dx: number, dy: number, target?: EventTarget) => {
  await act(async () => {
    touch('touchstart', 100, 100, target);
    touch('touchmove', 100 + dx / 2, 100 + dy / 2, target);
    touch('touchmove', 100 + dx, 100 + dy, target);
    touch('touchend', 0, 0, target);
  });
};

describe('usePullToRefresh', () => {
  beforeEach(() => {
    window.scrollY = 0;
    document.body.innerHTML = '';
  });

  it('refreshes after a downward pull past the threshold at the top of the page', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    renderHook(() => usePullToRefresh(onRefresh));
    await drag(0, PULL_THRESHOLD * 3);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('ignores a short pull', async () => {
    const onRefresh = vi.fn();
    renderHook(() => usePullToRefresh(onRefresh));
    await drag(0, PULL_THRESHOLD);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('ignores pulls when the page is scrolled down', async () => {
    const onRefresh = vi.fn();
    window.scrollY = 300;
    renderHook(() => usePullToRefresh(onRefresh));
    await drag(0, PULL_THRESHOLD * 3);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('ignores pulls when the given scroll container is scrolled down', async () => {
    const onRefresh = vi.fn();
    const scroller = document.createElement('div');
    scroller.scrollTop = 300;
    renderHook(() => usePullToRefresh(onRefresh, { current: scroller }));
    await drag(0, PULL_THRESHOLD * 3);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('drops a pull in progress when another page takes over the scrolling', async () => {
    const { result, rerender } = renderHook(({ ref }) => usePullToRefresh(vi.fn(), ref), { initialProps: { ref: { current: document.createElement('div') } } });
    await act(async () => { touch('touchstart', 100, 100); touch('touchmove', 100, 160); });
    expect(result.current.pull).toBeGreaterThan(0);
    rerender({ ref: { current: document.createElement('div') } });
    await act(async () => touch('touchend', 0, 0));
    expect(result.current.pull).toBe(0);
  });

  it('ignores mostly-horizontal swipes (wallet card carousel)', async () => {
    const onRefresh = vi.fn();
    renderHook(() => usePullToRefresh(onRefresh));
    await drag(PULL_THRESHOLD * 4, PULL_THRESHOLD * 3);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it.each(['dialog', 'alertdialog'])('ignores pulls while a %s is open, also on its backdrop', async (role) => {
    const onRefresh = vi.fn();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', role);
    const backdrop = document.createElement('div');
    document.body.append(backdrop, dialog);
    renderHook(() => usePullToRefresh(onRefresh));
    await drag(0, PULL_THRESHOLD * 3, dialog);
    await drag(0, PULL_THRESHOLD * 3, backdrop);
    expect(onRefresh).not.toHaveBeenCalled();
    dialog.remove();
    await drag(0, PULL_THRESHOLD * 3);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('reports the pull distance while dragging and resets after release', async () => {
    const { result } = renderHook(() => usePullToRefresh(vi.fn()));
    await act(async () => {
      touch('touchstart', 100, 100);
      touch('touchmove', 100, 160);
    });
    expect(result.current.pull).toBeGreaterThan(0);
    await act(async () => touch('touchend', 0, 0));
    expect(result.current.pull).toBe(0);
  });

  // iOS: the native rubber-band bounce must not run under our own pull, or fixed bars get stuck mid-screen
  it('cancels the native bounce while pulling down from the top, and only then', async () => {
    renderHook(() => usePullToRefresh(vi.fn()));
    const move = (y: number) => {
      const e = new Event('touchmove', { bubbles: true, cancelable: true }) as Event & { touches: unknown };
      Object.defineProperty(e, 'touches', { value: [{ clientX: 100, clientY: y }] });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    };
    let prevented: boolean[] = [];
    await act(async () => {
      touch('touchstart', 100, 100);
      prevented = [move(130), move(160)];
      touch('touchend', 0, 0);
    });
    expect(prevented).toEqual([true, true]);

    // Scrolling up (finger moving up) is normal scrolling: untouched
    await act(async () => {
      touch('touchstart', 100, 300);
      prevented = [move(250)];
      touch('touchend', 0, 0);
    });
    expect(prevented).toEqual([false]);
  });
});
