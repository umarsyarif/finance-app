import '@testing-library/jest-dom'
import { beforeEach } from 'vitest'
import { pageCommitted } from '@/lib/page-transition'

// A test must not inherit a navigation or double-tap guard (lib/page-transition.ts) from the one before it
beforeEach(() => {
  pageCommitted()
  delete document.documentElement.dataset.tapGuard
})

// jsdom lacks these; Radix Select needs them
Element.prototype.hasPointerCapture = () => false;
Element.prototype.scrollIntoView = () => {};
// Nor this. Reduced motion, so that bottom sheets open and close at once
window.matchMedia ??= ((query: string) => ({ matches: query.includes('reduced-motion'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
// Nor the methods of <dialog>
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
