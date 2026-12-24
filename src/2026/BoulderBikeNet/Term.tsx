import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ClassDef } from "./style";

/** A term with a definition behind it (dotted underline), instead of an ⓘ beside it: hover shows the
 *  definition on desktop, a click or tap pins it. The popover floats (fixed, portalled) so opening it
 *  never shifts the card or the map key, and nothing that scrolls can clip it.
 *  A span, not a button: buttons are inline-block, so a long label couldn't wrap across lines. */
export default function Term({ def, lead, children }: { def: ClassDef; lead?: ReactNode; children: ReactNode }) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const term = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = hover || pinned;

  // Below the term, or above it if there's no room; kept inside the window sideways.
  // Measured on the first (hidden) render, placed before paint.
  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const b = term.current!.getBoundingClientRect();
    const w = pop.current!.offsetWidth;
    const h = pop.current!.offsetHeight;
    const left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8));
    const top = b.bottom + 6 + h > window.innerHeight - 8 ? b.top - 6 - h : b.bottom + 6;
    setPos({ left, top });
  }, [open]);

  // A pinned definition closes on a click elsewhere, Esc, or any scroll (it would float off its term)
  useEffect(() => {
    if (!pinned) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!term.current?.contains(t) && !pop.current?.contains(t)) setPinned(false);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPinned(false);
      setHover(false); // the mouse may still be over the term
    };
    const close = () => setPinned(false);
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pinned]);

  const toggle = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault(); // inside a map-key <label>, a click would also flip its checkbox
    e.stopPropagation();
    setPinned((p) => !p);
  };

  return (
    <>
      <span ref={term} className="bbn-term" role="button" tabIndex={0} aria-expanded={pinned}
        aria-describedby={open ? id : undefined}
        onClick={toggle}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle(e)}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={() => setHover(false)}>
        {children}
      </span>
      {open &&
        createPortal(
          <div ref={pop} id={id} role="tooltip" className="bbn-term-pop"
            style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}>
            {def.img && (
              <figure>
                <img src={def.img.src} alt={def.img.alt} />
                <figcaption>{def.img.credit}</figcaption>
              </figure>
            )}
            {lead}
            {def.text}
          </div>,
          document.body,
        )}
    </>
  );
}
