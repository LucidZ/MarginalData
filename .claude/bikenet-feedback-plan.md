# BoulderBikeNet: fixes from first no-context user test (plan, 2026-12-19)

The tester was a web developer who saw `/2026/BoulderBikeNet` cold. Her biggest problem: she didn't know what she was looking at. The page reads as a route planner (From/To dominate the card), but it's meant to be a **network comparison tool first and a route planner second**.

Each phase below is sized for one clean context. Run them in order: 1 → 2 → 3 → 4. Each phase gets its own commit, pushed to the branch, **not merged**. At the end of each phase, update `.claude/boulder-bikenet-spec.md` (new section) and the memory file `project_boulder_bikenet.md`.

## Decisions already made (Lucas, 2026-12-19)

| Question | Decision |
|---|---|
| Framing | **Network-first.** One Today / With-the-plan switch at the top of the card, used before any route. It switches the green suggestions on/off and shows a network number. Once a ride is plotted, the same switch also shows the ride's numbers. From/To moves below it. |
| Opening scene | **Static, grow on switch.** The page opens with the plan already drawn (20 mi). The 0→N grow animation plays only when the reader flips Today→Plan. |
| Waypoints | **Drag-to-reshape only.** Drag the route line to add a via point (draggable, removable). No "Add stop" search boxes. |
| Street View | **Only the drag-a-person opens Street View, in a popup window.** Map clicks and line clicks no longer open it. The link opens a sized popup window on desktop and says so. |

Standing preferences that apply (see memory): reader copy ≈ one sentence ([[feedback_one_sentence_explanations]]); marks encode role: fill = subject, dashed = reference, gold/green = callout ([[feedback_role_based_encoding]]); light mode only; no tour or welcome popup (Lucas: "a crutch", the page must explain itself); complexity creep is a standing worry, so cut rather than add. Use the existing `tests/bikenet-*.mjs` Playwright scaffold; don't write new ad-hoc scroll/click helpers.

## Feedback → phase

| # | Feedback | Phase |
|---|---|---|
| 1 | Opening scene of paths growing felt off/glitchy without context | 3 |
| 2 | Closing Street View confusing: didn't realize she'd gone to another site/tab | 1 |
| 3 | Didn't realize she could click the plan row to see the route with the plan | 3 |
| 4 | Clicking random spots set Street View; less sensible than dragging the person | 1 |
| 5 | Wanted to add stops | 4 (drag via points only, per decision) |
| 6 | Wanted to click-drag the path to add waypoints | 4 |
| 7 | "Plan built" wording confusing | 2 |
| 8 | Dashed "Your route today" swatch looks like a clickable "…" | 3 |
| 9 | Legend should name the plan, with an icon for more detail, not just "Suggested" | 2 |

## Phase 0: branch + safety tag (do at the start of phase 1)

- Current state: branch `bikenet-minimal` at `6392f7a`, pushed. Tag it `bikenet-route-first` and push the tag, so this framing can be restored (the page has flipped between network-first and route-first before).
- Work on a new branch `bikenet-network-first` off `bikenet-minimal`.
- Dev server for this worktree runs on **:5181** (:5173 is another worktree).

## Phase 1: Street View (items 2, 4)

Files: `App.tsx` (map click handler ~L328–344, `inspect` ~L281), `routeLayers.ts` (route line click ~L114), `networkLayers.ts` (line clicks ~L248, 316, 344), `StreetViewPanel.tsx`, `streetview.ts`, `About.tsx`.

1. **No Street View from clicks.** Map clicks only drop pins (until there are two), and after that they do nothing. Route and network line clicks stop calling `inspect`. Keep the hover tooltips (street class), since they help. Where a network line click also *selects* a recommendation (⚙ "Show every recommendation" view), keep the selection and drop only the photo. After this, `inspect` may have no callers left; delete it if so.
2. **The person is the only way in.** No change to `streetViewPeg.ts` behaviour.
3. **Popup window, labelled.** In `StreetViewPanel`, the link calls `window.open(url, "bbn-streetview", "popup,width=1000,height=720")` on desktop. That gives a separate window; closing it puts the reader back on the page. On phone (`(pointer: coarse)` or the existing `phone` flag), keep a plain new-tab link. Link text: "Open in Google Street View ↗". Under it, one small line: "Opens in a new window. Close it to come back here." Once the link has been clicked, swap that line for "Street View is open in another window." Reuse the named window, so a second person-drop replaces the first popup instead of opening another.
4. `About.tsx`: replace "click any line or spot to open it in Google Street View" with "Drag the person (bottom right) onto a street to see it in Google Street View."
5. Tests: update `tests/bikenet-peg-check.mjs` and `tests/bikenet-photo-check.mjs`. Assert that a map click after two pins opens no card, that a route-line click opens no card, and that a peg drop opens the card with the popup wording.

## Phase 2: name the plan + legend (items 7, 9)

Files: `style.ts` (new constants), `App.tsx` (legend ~L585–610), `RoutePanel.tsx`, `About.tsx`, `Explainer.tsx`.

1. **One name everywhere.** Add `PLAN_NAME` in `style.ts`. Proposed: **"BikeNetKit's plan"** for the default (Grow). Under ⚙ with Fix or Link chosen, use `"BikeNetKit's plan (Fix)"` and the like. *Lucas to confirm the name at the start of this phase.* Alternatives: "The suggested plan", "GrowBikeNet's plan" (accurate but jargon for lay readers).
2. **Retire "With the plan built"** in `RoutePanel.tsx` (row label ~L175), `About.tsx` and the comments. The switch rows become **"Today"** and **"With BikeNetKit's plan"**.
3. **Legend plan row:** `[green swatch] BikeNetKit's plan: next 20 mi ⓘ`, with the slider under it as now. The ⓘ opens the "how it works" card for the current method (the `explain(tool)` path the ⚙ panel already uses). The row's **checkbox goes away**: in phase 3 the switch decides whether green shows, and two controls for one thing would conflict. Keep the Protected / Painted checkboxes. Keep the 12-18 no-jitter layout (nowrap, fixed 4ch miles slot).
4. Keep the ride card's "<tool>'s suggestions, not the City of Boulder's plan." line. It's still needed.
5. Tests: update the string assertions in `bikenet-plan-check.mjs`, `bikenet-shell-check.mjs` and `bikenet-page-check.mjs`.

If phase 3 is run straight after, phases 2 and 3 can share a context. Commit them separately.

## Phase 3: network-first switch + opening scene (items 1, 3, 8). The big one.

Files: `App.tsx`, `RoutePanel.tsx` (`PickRows` ~L153–178, legend ~L240–250), `App.css`, `Explainer.tsx` (`EXPLAIN_MI`, intro animation), `networkLayers.ts` (green visibility).

### 3a. Pick the network number first (stop and show Lucas)
The switch rows need one number each, before any route exists. Compute both candidates and show Lucas the values before building UI:
- **Protected miles:** today `protected_m.bike` (≈126 mi) vs today + the plan's miles.
- **Connectedness:** the share of protected path in the biggest connected piece, today vs with the plan. `network.json.link_base` says 39.6% / 195 pieces today, but that comes from the Link tool's network. Compute it client-side instead, with union-find over the graph's protected edges plus `planMask`, so both rows use the same method. If the graph's "today" figure differs from 39.6, trust the graph and note the difference in the spec.

Recommendation: connectedness. Grow is an interconnectedness method, and "+20 mi" alone says nothing about why those 20 miles. Lucas decides. Keep it to one number per row, one line.

### 3b. The switch
- Replace `PickRows` with a `PlanSwitch` component (RoutePanel.tsx or its own file). It is always visible on the main card, directly under the title/lede and **above** From/To.
  - No route yet: each row shows its network number.
  - Route plotted: each row adds the ride's protected % and class bar (current `PickRows` content). The plan row keeps showing its gain before it's picked.
- `planOn` becomes page-wide and **defaults to true** (the page opens on the plan). Today = green suggestions hidden, route drawn as today's. Plan = green shown, plan route drawn, today's route dashed where it strays ≥200 m (existing `TODAY_OFF_MIN_M`).
- Drop the `showSuggested` state. The switch replaces it (the phase 2 legend checkbox is already gone). In Today mode the legend's plan row can grey out rather than vanish, so the key doesn't jump.
- Under the switch, before From/To, add a one-line prompt: **"How would your ride change?"** From/To, "Try an example" and "Use my location" stay as they are.
- `Headline` ("It improves at X mi: show that") stays, under the ride rows.

### 3c. Lede: say what the colours are
Bring back a colour-anchored lede, one sentence, e.g.: "Blue is Boulder's protected bike network today; green is where BikeNetKit, open-source planning tools from Copenhagen, would build the next 20 miles." The "consistently ranked among the most bike-friendly cities" intro stays in ⓘ About. *This reverses the 12-18 `0ed16d6` change (lede = About intro verbatim), so get Lucas's OK on the wording.* It also explains the opening map without any animation. The "20" follows the slider.

### 3d. Opening scene
- Remove the on-load grow-in: `view.mi` starts at `EXPLAIN_MI` (20), and the `reducedMotion() ? … : mi: 0` init plus the load-time intro path go. Keep `stopIntro` if 3e reuses it.
- **Grow on switch:** flipping Today→Plan animates the plan from 0 to the current miles (the same rAF tick as today's intro, ~1.5 s), with the legend miles counting up. Skip it under reduced motion. Any slider move, pin drop or explainer stops it and lands on the full miles, as now.

### 3e. Dashed "today" swatch (item 8)
Delete the separate "Your route today" legend line under the split table. Instead, the **Today row of the switch** shows a short line sample when the dashes are on the map (plan on + `todayShown`). Draw it as an inline SVG ≥28 px wide, using the map's stroke weight and dash pattern (`#111`, weight 3, long dashes), so it reads as a line, not "…". The plan row gets a matching solid sample of the route colours. The switch then doubles as the route's legend.

### 3f. Phone
The sheet's peek height must fit the title + switch (two rows), with From/To reachable at half. Check `stops` and the re-frame logic (`88449a6`), and run `tests/bikenet-phone-frame-check.mjs`.

### 3g. Tests
Update `bikenet-plan-check.mjs`, `bikenet-ghost-check.mjs`, `bikenet-shell-check.mjs` and `bikenet-phone-frame-check.mjs`. New assertions:
- On load, green is drawn at 20 mi without animating, and the switch is on Plan.
- Flipping to Today hides green; flipping back animates up from 0.
- The network numbers render with no pins.
- With a route, the Today row shows the dashed sample only when the dashes are on the map.

**Acceptance:** put the page in front of someone new again, with no context, after this phase. That's the real test.

## Phase 4: drag the route to add via points (items 5, 6)

Files: `routing.ts` (`BikeGraph.route`, `improvesAt`, `metresOff`), `App.tsx` (pins state, `today`/`planned` memos, swap/clear), `routeLayers.ts`, `RoutePanel.tsx` (Clear/Swap).

1. **State:** keep `pins: [A, B]` and add `vias: LatLng[]` (ordered). Clear removes the vias; Swap reverses them. Changing A or B through search keeps them (simplest), unless it looks wrong in testing.
2. **Routing:** add `BikeGraph.routeVia(points, pref, mask): Routes & { legs: number[] }`. It runs `route` per leg and joins them per profile: `steps` concatenated, and `m` / `cost` / `by` / `planned` summed. `s` comes from the first leg and `t` from the last, and `legs` holds the step index where each leg starts, so a drag knows which leg it hit. Today and Plan are **both** forced through every via point, which keeps the comparison fair per leg. `improvesAt` uses `routes.s/t` with one A*, so it must cost each leg and sum. `metresOff` works on steps and needs no change.
3. **Drag gesture (desktop):** in `routeLayers.ts`, draw one invisible wide hit line (weight ~16, opacity 0) over the route. On mousedown on it: disable map dragging, show a via marker that follows the pointer, and work out the leg index from the nearest step. On mouseup: insert the via at that leg and reroute. A hover tooltip on the line says "Drag to change the route". Phase 1 removed the route-line click → Street View, so this gesture is free.
4. **Via markers:** small white circles with a dark ring, smaller than the A/B pins. They can be dragged (reroute on dragend, as the A/B pins do). Click to remove one (tooltip "Click to remove"). Watch the swallow-the-release-click problem the Street View person hit (`6392f7a` needed a 400 ms swallow) so that dropping a via doesn't also drop a pin.
5. **Phone:** drag-on-line fights map panning. MVP = no via points on phone (no gesture shown). Revisit only if Lucas asks.
6. Tests: new `tests/bikenet-via-check.mjs`. Drag the route mid-line and check a via appears, the route passes through it, and both Today and Plan routes change. Click the via and check it's removed and the route goes back to the original. Check Swap reverses the vias.

## Wording sweep (end of phase 3 or 4)
Grep the page for "plan built", "Suggested paths", "click any line" and "Clicked spot", and check About matches the new controls (switch, person, drag the route).
