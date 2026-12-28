// Where the phone's bottom sheet stops, measured from what's in it. One rule: with more below, a stop's edge runs
// through the middle of a line, so it reads as cut off; with nothing more, it ends cleanly under the content.

export interface Stops {
  min: number; // the title row
  peek: number; // the answer: the map stays the main thing
  half: number;
  full: number;
}

export const NO_STOPS: Stops = { min: 68, peek: 170, half: 170, full: 170 }; // until it's measured

const END = 14; // clear space under the last line: .bbn-panel-body's bottom padding
const NEARLY = 48; // too little left below a stop to be worth another
const FULL_GAP = 56; // of the map, left above a full sheet
// Of the page under the site header
const PEEK_MAX = 0.5;
const HALF_MAX = 0.62;

/** A "how it works" card's height: Back and Next are pinned to its edge, so it isn't measured. */
export const cardHeight = (rootH: number) => Math.round(rootH * 0.5);

/** The stops for a view of the sheet, in px. `panel` holds the handle and .bbn-panel-body; `rootH` is the page's
 *  height under the site header. */
export function sheetStops(panel: HTMLElement, rootH: number, view: "main" | "network" | "about" | "card"): Stops {
  const body = panel.querySelector<HTMLElement>(".bbn-panel-body")!;
  // Layout offsets, so scrolling, the switch's slide and the sheet's own animation don't count
  const top = (el: HTMLElement) => {
    let y = 0;
    for (let e: HTMLElement | null = el; e && e !== panel; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
    return y;
  };
  const bottom = (el: HTMLElement) => top(el) + el.offsetHeight;
  const middle = (el: HTMLElement) => top(el) + el.offsetHeight / 2;
  const find = (sel: string) => body.querySelector<HTMLElement>(sel);

  const min = bottom(find(".bbn-title")!) + 10;
  const tallest = Math.max(rootH - FULL_GAP, min);
  if (view === "card") return { min, peek: cardHeight(rootH), half: cardHeight(rootH), full: tallest };

  const end = Math.round(bottom(body.lastElementChild as HTMLElement) + END);
  // The middle of every line under the title. Rows count as one line, text by its line height.
  const lines = [...body.querySelectorAll<HTMLElement>("p, tr, .bbn-pick-row, .bbn-pref-head")].flatMap((el) => {
    const h = el.offsetHeight, y = top(el);
    const n = el.tagName === "P" ? Math.max(1, Math.round(h / (parseFloat(getComputedStyle(el).lineHeight) || h))) : 1;
    return Array.from({ length: n }, (_, i) => y + ((i + 0.5) * h) / n);
  });
  // The plan button's slot: its own offset moves while it's pinned
  const rows = find(".bbn-pick"), note = find(".bbn-use + p");
  if (rows && note) lines.push((bottom(rows) + top(note)) / 2);
  /** The tallest edge up to `max`, or the end if that's only a line or two further */
  const edge = (max: number) => {
    if (end <= Math.min(max + NEARLY, tallest)) return end;
    const under = lines.filter((y) => y > min + 20 && y <= max);
    return Math.round(under.length ? Math.max(...under) : max);
  };

  const full = edge(tallest);
  if (view === "main") {
    // With a ride: the switch, then the split's first row half in view
    const dist = find(".bbn-split-dist");
    return { min, peek: edge(Math.min(dist ? middle(dist) : end, rootH * PEEK_MAX)), half: edge(rootH * HALF_MAX), full };
  }
  // Every method in view, then the line under them half in view. ⓘ: as much of the text as leaves a map.
  const half = edge(Math.min(note ? middle(note) : end, rootH * HALF_MAX));
  return { min, peek: half, half, full };
}
