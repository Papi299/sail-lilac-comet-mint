import { cloneElement, createContext, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

/**
 * TEST DOUBLE — imported by history-route-lifecycle.test.ts only, in place of
 * `@/components/ui/alert-dialog` (the app never imports this file).
 *
 * That test mounts the real page on a minimal DOM double, which cannot host
 * Radix UI's dialog (portal, focus trap, scroll lock, aria-hidden). This keeps
 * the parts and the behaviour the page relies on, inline: the trigger opens;
 * Cancel closes; the action runs its own onClick, then closes unless that
 * handler called preventDefault() (Radix's composeEventHandlers rule); the
 * content exists only while open; `onCloseAutoFocus` runs once after it
 * closes. Focus itself, Escape and layout are checked in a real browser (the
 * review kit).
 */

type DialogState = { open: boolean; setOpen: (open: boolean) => void };
const DialogContext = createContext<DialogState | null>(null);

function useDialog(): DialogState {
  const state = useContext(DialogContext);
  if (!state) throw new Error("dialog double: a part outside AlertDialog");
  return state;
}

export function AlertDialog({
  open,
  onOpenChange,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const isOpen = open ?? uncontrolled;
  const setOpen = (next: boolean) => {
    if (open === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };
  return <DialogContext.Provider value={{ open: isOpen, setOpen }}>{children}</DialogContext.Provider>;
}

export function AlertDialogTrigger({
  children,
}: {
  asChild?: boolean;
  children: ReactElement<{ onClick?: (event: unknown) => void }>;
}) {
  const { setOpen } = useDialog();
  return cloneElement(children, {
    "aria-haspopup": "dialog",
    onClick: (event: unknown) => {
      children.props.onClick?.(event);
      setOpen(true);
    },
  } as Record<string, unknown>);
}

export function AlertDialogContent({
  onCloseAutoFocus,
  children,
}: {
  onCloseAutoFocus?: (event: { preventDefault: () => void }) => void;
  children: ReactNode;
  className?: string;
}) {
  const { open } = useDialog();
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) onCloseAutoFocus?.({ preventDefault: () => {} });
    wasOpen.current = open;
  }, [open, onCloseAutoFocus]);
  return open ? <div role="alertdialog">{children}</div> : null;
}

export function AlertDialogHeader({ children }: { children: ReactNode; className?: string }) {
  return <div>{children}</div>;
}

export function AlertDialogFooter({ children }: { children: ReactNode; className?: string }) {
  return <div>{children}</div>;
}

export function AlertDialogTitle({ children }: { children: ReactNode; className?: string }) {
  return <h2>{children}</h2>;
}

export function AlertDialogDescription({ children }: { children: ReactNode; className?: string }) {
  return <p>{children}</p>;
}

export function AlertDialogAction({
  onClick,
  children,
}: {
  onClick?: (event: unknown) => void;
  children: ReactNode;
  className?: string;
}) {
  const { setOpen } = useDialog();
  return (
    <button
      type="button"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(false);
      }}
    >
      {children}
    </button>
  );
}

export function AlertDialogCancel({ children }: { children: ReactNode; className?: string }) {
  const { setOpen } = useDialog();
  return (
    <button type="button" onClick={() => setOpen(false)}>
      {children}
    </button>
  );
}
