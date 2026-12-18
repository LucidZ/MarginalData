import { useEffect, useRef, useState, type ReactNode } from "react";
import { ATLAS_URL, COLS, H, W, type FlagData } from "./data";

export interface Pt {
  x: number;
  y: number;
}

// A pinned spot plus an optional mouse-hover spot; readouts follow the hover
// and fall back to the pin. Taps and clicks move the pin.
export interface PinState {
  pin: Pt;
  hover: Pt | null;
  pt: Pt;
  pinned: boolean;
  setPin: (p: Pt) => void;
  setHover: (p: Pt | null) => void;
}

export function usePin(initial: Pt): PinState {
  const [pin, setPin] = useState(initial);
  const [hover, setHover] = useState<Pt | null>(null);
  return { pin, hover, pt: hover ?? pin, pinned: hover === null, setPin, setHover };
}

const clamp = (v: number) => Math.min(0.9999, Math.max(0, v));
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Canvas painted at the flag grid's own size (240x160), scaled up by CSS.
export function PaintedCanvas({ paint, className }: { paint: (ctx: CanvasRenderingContext2D) => void; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) paint(ctx);
  }, [paint]);
  return <canvas ref={ref} width={W} height={H} className={className} />;
}

export function Stage({
  paint,
  pins,
  label,
  children,
  plate,
}: {
  paint?: (ctx: CanvasRenderingContext2D) => void;
  pins: PinState;
  label: string;
  children?: ReactNode;
  plate?: string;
}) {
  const pos = (e: React.MouseEvent<HTMLDivElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  return (
    <div
      className="flc-stage"
      tabIndex={0}
      role="application"
      aria-label={`${label} Click or tap to pin a spot; arrow keys move the pin.`}
      style={plate ? { background: plate } : undefined}
      onPointerMove={(e) => e.pointerType === "mouse" && pins.setHover(pos(e))}
      onPointerLeave={() => pins.setHover(null)}
      onClick={(e) => {
        pins.setPin(pos(e));
        pins.setHover(null);
      }}
      onKeyDown={(e) => {
        const d = KEYS[e.key];
        if (!d) return;
        e.preventDefault();
        const step = e.shiftKey ? 12 : 3;
        pins.setHover(null);
        pins.setPin({ x: clamp(pins.pin.x + (d[0] * step) / W), y: clamp(pins.pin.y + (d[1] * step) / H) });
      }}
    >
      {paint && <PaintedCanvas paint={paint} />}
      {children}
      <span className="flc-pin" style={{ left: `${pins.pin.x * 100}%`, top: `${pins.pin.y * 100}%` }} />
      {pins.hover && <span className="flc-ring" style={{ left: `${pins.hover.x * 100}%`, top: `${pins.hover.y * 100}%` }} />}
    </div>
  );
}

// One flag cut out of the atlas, `tw` pixels wide (3:2).
export function Thumb({ d, i, tw = 36, className = "flc-thumb" }: { d: FlagData; i: number; tw?: number; className?: string }) {
  const th = (tw * 2) / 3;
  const at = d.slot[i]; // atlas position: i counts only the flags kept, the atlas has all of them
  return (
    <span
      className={className}
      role="img"
      aria-label={d.flags[i].name}
      style={{
        width: tw,
        height: th,
        backgroundImage: `url(${ATLAS_URL})`,
        backgroundSize: `${COLS * tw}px auto`,
        backgroundPosition: `-${(at % COLS) * tw}px -${Math.floor(at / COLS) * th}px`,
      }}
    />
  );
}

// Grid of flag thumbnails; hovering or tapping one names it in the caption.
export function FlagList({ d, items, empty = "None." }: { d: FlagData; items: { i: number; note?: string }[]; empty?: string }) {
  const [cap, setCap] = useState<string | null>(null);
  if (!items.length) return <p className="flc-empty">{empty}</p>;
  return (
    <div onMouseLeave={() => setCap(null)}>
      <div className="flc-flags">
        {items.map(({ i, note }) => {
          const text = note ? `${d.flags[i].name}: ${note}` : d.flags[i].name;
          return (
            <button key={`${i}-${note ?? ""}`} className="flc-flagbtn" title={text} onMouseEnter={() => setCap(text)} onFocus={() => setCap(text)} onClick={() => setCap(text)}>
              <Thumb d={d} i={i} />
            </button>
          );
        })}
      </div>
      <p className="flc-cap">{cap ?? "Hover or tap a flag for its name."}</p>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flc-seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}
