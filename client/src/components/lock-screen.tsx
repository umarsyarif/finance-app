import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ScanFace } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Full-screen gate shown while the app is locked. A modal <dialog>: the browser puts it above everything, also open
// sheets, makes the rest of the page inert, and gives the focus back when it closes.
export function LockScreen({ onUnlock, onUsePassword, error, pending }: { onUnlock: (auto?: boolean) => void; onUsePassword: () => void; error: string | null; pending: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    onUnlock(true);
  }, [onUnlock]);

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.focus(); // not "Use password instead", which a key press would then trigger
    // An open sheet hears Escape before the page does
    const keepEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', keepEscape, true);
    return () => {
      window.removeEventListener('keydown', keepEscape, true);
      el.close();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={title}
      tabIndex={-1}
      // Android's Back asks once (cancel), then closes it anyway
      onCancel={(e) => e.preventDefault()}
      onClose={(e) => { if (e.currentTarget.isConnected && !e.currentTarget.open) e.currentTarget.showModal(); }}
      // To an open sheet this would be a tap outside it
      onPointerDown={(e) => e.stopPropagation()}
      // pointer-events: an open sheet turns them off for the whole page
      className="pointer-events-auto fixed inset-0 flex h-dvh max-h-none w-dvw max-w-none flex-col items-center justify-center gap-6 bg-background px-6 text-center text-foreground outline-none"
    >
      <img src="/favicon.svg" alt="" className="size-16" />
      <div className="space-y-1">
        <ScanFace aria-hidden className="mx-auto size-8 text-muted-foreground" />
        <h1 id={title} className="text-[19px] font-bold">Unlock with Face ID</h1>
        {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      </div>
      <Button className="h-[52px] w-full max-w-xs rounded-full text-[15px]" disabled={pending} onClick={() => onUnlock()}>Try again</Button>
      <button type="button" className="text-sm text-muted-foreground underline" onClick={onUsePassword}>Use password instead</button>
    </dialog>,
    document.body,
  );
}
