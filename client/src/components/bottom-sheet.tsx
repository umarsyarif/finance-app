import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { XIcon } from 'lucide-react';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { openSheetEntry } from '@/lib/sheet-history';
import { createSheetMotion, type SheetMotion } from '@/lib/sheet-motion';

interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string; // for screen readers; the title when omitted
  dirty?: boolean; // it holds unsaved input: ask before the user closes it
  children: React.ReactNode;
}

// The app's one bottom sheet: drag it by its header, or by its content when that is scrolled to the top. Closing
// animates first and calls onOpenChange(false) at the end, because a sheet can be caught on its way down.
export function BottomSheet({ open, onOpenChange, title, description = title, dirty = false, children }: BottomSheetProps) {
  // Stays on the page until the closing animation ends
  const [present, setPresent] = useState(open);
  const [asking, setAsking] = useState(false); // "Discard changes?" is open
  // Every opening gets fresh content, also when the previous one is still on its way down
  const [opening, setOpening] = useState({ open, count: 0 });
  if (opening.open !== open) {
    setOpening({ open, count: opening.count + 1 });
    setAsking(false);
    if (open) setPresent(true);
  }
  // Parents clear the title and content as they close the sheet; it leaves with what it had
  const shown = useRef({ title, description, children, key: 0 });
  if (open) shown.current = { title, description, children, key: opening.count };
  const latest = useRef({ open, onOpenChange, dirty, asking });
  latest.current = { open, onOpenChange, dirty, asking };

  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const motion = useRef<SheetMotion | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!panel || !backdrop.current) return;
    const gone = () => {
      setPresent(false);
      if (latest.current.open) latest.current.onOpenChange(false);
    };
    // Every close by the user comes through here. The parent, signing out and navigating never ask.
    const mayClose = () => {
      const unsaved = latest.current.open && latest.current.dirty;
      if (unsaved) setAsking(true);
      return !unsaved;
    };
    opener.current = document.activeElement as HTMLElement | null;
    const mine = createSheetMotion(panel, backdrop.current, gone, mayClose);
    motion.current = mine;
    let release!: () => void;
    const enterHistory = () => {
      release = openSheetEntry(() => {
        if (latest.current.asking) setAsking(false); // Back answers like Escape: keep editing
        else if (mayClose()) return gone(); // at once, iOS has already animated
        enterHistory();
      }, gone);
    };
    enterHistory();
    return () => {
      motion.current = null;
      mine.destroy();
      release();
    };
  }, [panel]);
  useLayoutEffect(() => {
    if (open) motion.current?.open();
    else motion.current?.close(true);
  }, [open, panel]);

  // A Select closes its list as the finger lands. By the time it lifts, the click would press what is under it,
  // and the mousedown just before that would focus a field.
  useEffect(() => {
    if (!panel) return;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    let closedList = false;
    window.addEventListener('pointerdown', (e) => {
      closedList = !!panel.querySelector('[role="combobox"][aria-expanded="true"]') && !(e.target as Element).closest('[role="listbox"], [role="alertdialog"]');
    }, options);
    const drop = (e: MouseEvent) => {
      if (!closedList || e.detail === 0) return; // 0: from the keyboard
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('mousedown', drop, options);
    window.addEventListener('click', drop, options);
    return () => listeners.abort();
  }, [panel]);

  // Radix gives a tap outside a non-modal popover to the sheet as well. It should close only the calendar.
  // Any popover trigger in a sheet that stays expanded would block taps outside.
  const popoverOpen = () => !!panel?.querySelector('[aria-haspopup="dialog"][aria-expanded="true"]');

  return (
    <Dialog.Root open={present} onOpenChange={() => motion.current?.close()}>
      <Dialog.Portal>
        <Dialog.Overlay ref={backdrop} data-sheet-backdrop className="fixed inset-0 z-50 touch-none bg-black/50" />
        <Dialog.Content
          ref={setPanel}
          onPointerDownOutside={(e) => { if (popoverOpen() || motion.current?.isOpening()) e.preventDefault(); }}
          onCloseAutoFocus={(e) => { e.preventDefault(); opener.current?.focus({ preventScroll: true }); }}
          // after: fills the gap below while the sheet is pulled above fully open
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92vh] max-w-[480px] flex-col rounded-t-[28px] border-t bg-background shadow-lg outline-none will-change-transform after:absolute after:inset-x-0 after:top-[calc(100%-2px)] after:h-screen after:bg-background"
        >
          <div data-sheet-header className="shrink-0 touch-none px-6 pb-3 pt-2.5">
            <div aria-hidden className="mx-auto mb-2 h-1 w-9 rounded-full bg-muted-foreground/40" />
            <Dialog.Title className="pr-8 text-[19px] font-bold text-foreground">{shown.current.title}</Dialog.Title>
            <Dialog.Description className="sr-only">{shown.current.description}</Dialog.Description>
          </div>
          <div key={shown.current.key} data-sheet-body className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 pb-8 pt-1">
            {shown.current.children}
          </div>
          {/* After the content, so that opening a form focuses its first field. Part of the header for dragging. */}
          <Dialog.Close data-sheet-header className="absolute right-0.5 top-3.5 flex size-11 touch-none items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring">
            <XIcon className="size-4" />
            <span className="sr-only">Close</span>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
      <ConfirmationModal
        isOpen={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => onOpenChange(false)}
        title="Discard changes?"
        description="What you entered will be lost."
        confirmText="Discard"
        cancelText="Keep editing"
        focusAfter={panel}
      />
    </Dialog.Root>
  );
}
