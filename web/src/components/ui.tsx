import { useEffect, type ReactNode } from "react";
import type { Mood } from "../../../shared/types.ts";
import { cinderInner } from "../../../shared/cinder.ts";
import { cx } from "../lib.ts";

/** Cinder himself. `variant` picks one of the mood's faces. Gradient ids are prefixed per mood so two of him on one page don't share colours. */
export function Cinder({ mood, variant = 0, size = 200, className }: { mood: Mood; variant?: number; size?: number; className?: string }) {
  const inner = cinderInner(mood, variant).replaceAll('id="', `id="${mood}-`).replaceAll("url(#", `url(#${mood}-`);
  return <svg viewBox="0 0 240 260" width={size} height={(size * 260) / 240} role="img" aria-label={`Cinder, ${mood}`} className={className} style={{ overflow: "visible" }} dangerouslySetInnerHTML={{ __html: inner }} />;
}

/** The streak mark: a flame when today is done, a hollow one while it's still open. */
export function Flame({ lit, size = 18, className }: { lit: boolean; size?: number; className?: string }) {
  const d = "M12 22c-4.4 0-7.500-3-7.500-7.200 0-3.200 2-5.300 3.600-7.300.4 1.700 1.300 2.500 2.300 2.900C10 6.800 11 4 13.300 2c.3 3.500 5.200 6.300 5.200 12.300 0 4.400-2.700 7.700-6.500 7.700Z";
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={className}>
      <path d={d} fill={lit ? "var(--color-flame)" : "none"} stroke={lit ? "none" : "var(--color-faint)"} strokeWidth="1.8" strokeLinejoin="round" />
      {lit && <path d="M12 21c-2 0-3.400-1.400-3.400-3.300 0-1.900 1.500-3 3.400-5.500 1.300 2.300 3.400 3.300 3.400 5.500 0 1.900-1.400 3.300-3.400 3.300Z" fill="var(--color-gold)" />}
    </svg>
  );
}

export function Snow({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" />
    </svg>
  );
}

const ICONS = {
  gear: "M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400ZM19.400 13.500l1.600 1.300-1.800 3.100-2-.7a7.600 7.600 0 0 1-1.900 1.100l-.4 2.100h-3.600l-.4-2.100a7.600 7.600 0 0 1-1.900-1.100l-2 .7-1.800-3.100 1.600-1.300a7.700 7.700 0 0 1 0-2.200L3.200 10l1.800-3.100 2 .7a7.600 7.600 0 0 1 1.900-1.100l.4-2.100h3.600l.4 2.100c.7.300 1.300.6 1.900 1.100l2-.7 1.800 3.100-1.600 1.300c.1.700.1 1.500 0 2.200Z",
  back: "M15 5l-7 7 7 7",
  up: "M6 14l6-6 6 6",
  down: "M6 10l6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12.500l4.500 4.500L19 7.500",
  plus: "M12 5v14M5 12h14",
};
export function Icon({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** A round 44px icon button. */
export function IconButton({ name, label, onClick, disabled, className }: { name: keyof typeof ICONS; label: string; onClick?: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cx("grid size-11 shrink-0 place-items-center rounded-full bg-stone text-paper disabled:opacity-30", className)}>
      <Icon name={name} />
    </button>
  );
}

/** A sheet that rises from the bottom on phones and sits centred on wide screens. Closing it never loses anything: callers save on close. */
export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} className="sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-hearth p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-soot p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className={cx("min-h-9 rounded-full px-3 text-sm font-semibold", o.value === value ? "bg-paper text-soot" : "text-ash")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx("relative h-8 w-14 shrink-0 rounded-full transition-colors", on ? "bg-flame" : "bg-stone")}>
      <span className={cx("absolute top-1 size-6 rounded-full bg-paper transition-[left]", on ? "left-7" : "left-1")} />
    </button>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-xl font-bold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-ash">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
