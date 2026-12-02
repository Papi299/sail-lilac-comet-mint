import { createContext, useContext, type ReactNode } from "react";

/**
 * TEST DOUBLE — imported by history-route-lifecycle.test.ts only, in place of
 * `@/components/ui/select` and `@/components/ui/switch` (the app never imports
 * this file).
 *
 * That test mounts the real page on a minimal DOM double, which cannot host
 * Radix UI's Select (portal, DocumentFragment, pointer capture) or Switch
 * (ResizeObserver, `closest`). This keeps what the page relies on, inline: a
 * controlled value; the trigger shows the placeholder exactly when the value
 * is "" (Radix's rule) and otherwise the chosen option's value; every option is
 * a button that reports its value; the switch is a button with role "switch"
 * that reports the opposite of `checked`. What Radix itself renders (the
 * option's label in the trigger) is checked in a real browser (the review kit).
 */

type SelectState = { value: string; onValueChange: (value: string) => void };
const SelectContext = createContext<SelectState | null>(null);

function useSelect(): SelectState {
  const state = useContext(SelectContext);
  if (!state) throw new Error("select double: a part outside Select");
  return state;
}

export function Select({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) {
  return <SelectContext.Provider value={{ value, onValueChange }}>{children}</SelectContext.Provider>;
}

export function SelectTrigger({ id, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <div id={id} data-select-trigger="">
      {children}
    </div>
  );
}

export function SelectValue({ placeholder }: { placeholder?: string }) {
  const { value } = useSelect();
  return value === "" ? <span data-placeholder="">{placeholder}</span> : <span data-selected-value={value} />;
}

export function SelectContent({ children }: { children: ReactNode; className?: string; position?: string }) {
  return <div role="listbox">{children}</div>;
}

export function SelectItem({ value, children }: { value: string; children: ReactNode; className?: string }) {
  const { value: selected, onValueChange } = useSelect();
  return (
    <button type="button" role="option" aria-selected={selected === value} data-value={value} onClick={() => onValueChange(value)}>
      {children}
    </button>
  );
}

export function Switch({
  checked,
  disabled,
  onCheckedChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onCheckedChange?.(!checked)} />
  );
}
