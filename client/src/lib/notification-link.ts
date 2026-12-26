// The link of a tapped notification, sent by the service worker (public/push-sw.js).
// It is kept until the app can open it: behind the Face ID lock at a cold start, or without a connection, no page is there.
let waiting: string | undefined;
let open: ((url: string) => void) | undefined;

const onMessage = ({ data }: MessageEvent) => {
  if (data?.type !== 'open-url' || !/^\/(?!\/)/.test(data.url)) return;
  if (open) open(data.url);
  else waiting = data.url;
};

/** Called once, before the app renders */
export function listenForNotificationLinks(): void {
  const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined; // none without https
  worker?.addEventListener('message', onMessage);
}

/** Hands over the links from now on, and first the one that is waiting. Returns how to stop. */
export function openNotificationLinks(fn: (url: string) => void): () => void {
  open = fn;
  if (waiting) fn(waiting);
  waiting = undefined;
  return () => { open = undefined; };
}
