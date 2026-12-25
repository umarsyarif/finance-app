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
