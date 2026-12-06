import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type SelectionBarProps = {
  open: boolean;
  /** Names the region for screen readers, e.g. "Selected transactions". */
  label: string;
  children: React.ReactNode;
};

/**
 * The bar that appears when rows are ticked, pinned to the bottom of the
 * screen. Bottom rather than top because that's where your eyes already are
 * after ticking a row. On desktop it floats above the dock; on a phone it takes
 * the dock's place while it's open (see app.css), like a toolbar replacing a
 * tab bar, instead of stacking two floating pills. It's an ink-dark tray so it
 * stands apart from the cream page and the white card it floats over.
 *
 * Rendered into document.body on purpose. The route wrapper carries a
 * transform, which turns `position: fixed` into "pinned to the page" instead
 * of "pinned to the screen".
 */
export function SelectionBar({ open, label, children }: SelectionBarProps) {
  const reduceMotion = useReducedMotion();
  // document.body only exists in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <AnimatePresence initial={false}>
      {open && (
        <m.section
          aria-label={label}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-2xl flex-col gap-1 rounded-3xl border border-foreground/10 bg-foreground p-2 text-background shadow-2xl sm:inset-x-3 sm:bottom-[calc(env(safe-area-inset-bottom,0px)+5rem)]"
          data-slot="selection-bar"
          exit={{ opacity: 0, transform: reduceMotion ? 'none' : 'translateY(8px)' }}
          initial={{ opacity: 0, transform: reduceMotion ? 'none' : 'translateY(12px)' }}
          transition={{ duration: reduceMotion ? 0.08 : 0.16, ease: [0.23, 1, 0.32, 1] }}
        >
          {children}
        </m.section>
      )}
    </AnimatePresence>,
    document.body,
  );
}
