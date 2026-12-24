// What people use here, counted with Umami (the site's cookieless analytics; it only runs on marginaldata.com).
// Names only, never what was searched or where a ride goes. Each name is sent at most once per page load, so the counts
// read as "visits that did this" and stay inside Umami's monthly allowance.
import { useEffect } from "react";

const sent = new Set<string>();

export function count(what: string) {
  if (sent.has(what) || !window.umami) return;
  sent.add(what);
  window.umami.track(`BikeNet: ${what}`);
}

const MARKS: Record<number, string> = { 30: "stayed 30 s", 120: "stayed 2 min", 300: "stayed 5 min" };

/** Counts the seconds the page is in view, and reports the marks above. Also what gives Umami a visit length: it
 *  measures from a visit's first event to its last, and this page is a single page view. */
export function useStayCount() {
  useEffect(() => {
    let s = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      s++;
      if (MARKS[s]) count(MARKS[s]);
    }, 1000);
    return () => clearInterval(id);
  }, []);
}
