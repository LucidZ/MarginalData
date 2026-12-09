# Candidate site palette: San Marino (2011 arms)

Status: **on trial in header + homepage** on branch `site-palette-san-marino` (2026-12-09); rest of site unchanged. Found while building the FlagColors
"San Marino, through time" section. Lucas likes it; it overlaps the greens + gold
MarginalData stories already lean on.

Source: the colours in the 2011 Wikimedia Commons drawing of the flag
(File:Flag_of_San_Marino.svg, public domain), which match flagcdn's `sm.svg`.
The 2011 law itself gives Pantone only (flag blue 2915 C, shield 291 C,
yellows 7406 C / 124 C, greens 7742 C / 576 C, brown 7559 C), no hex.
These hexes are one illustrator's reading of those Pantones, not official.

## The ramps (light → mid → dark)

| Hue   | Light     | Mid       | Dark      |
|-------|-----------|-----------|-----------|
| Gold  | `#f1bf31` | `#d99f31` | `#a48253` (bronze) |
| Green | `#94bb79` | `#658d5c` | `#466343` |
| Sky   | `#a0cfeb` | `#5eb6e4` | `#4c819a` |
| Neutral | `#f1f1f2` | `#bdbfc1` | `#000000` |

## Where it fits the current site

- Site chrome (`src/index.css`): navy `#1e3a5f` headings/links, gold `#d4af37`
  contact button, warm off-whites `#fcfcfb` / `#f9f9f7` in recent stories.
- Story greens today are deeper and more saturated: `#137a55` (VoterAge),
  `#0f6b30` (BoulderBikeNet), `#1a7a4a` (MarginalTax). Story golds: `#fab219`,
  `#d9a441`. San Marino's greens are sage, i.e. softer and greyer than these.
- Role-based encoding still applies ([[feedback_role_based_encoding]]): gold =
  callout only. Gold vs sage green separates well (CIELAB ΔE ≈ 55; ≈ 45 under
  simulated deuteranopia).

## Constraints found (checked 2026-12-09)

Contrast on white:
- Only **green-dark `#466343` (6.7:1)** passes AA for body text.
  sky-dark `#4c819a` is 4.3:1 (large text only); green-mid 3.8:1; bronze 3.6:1.
- Golds (1.7–2.4:1), sky (2.3:1), green-light (2.2:1) are fill-only: never text,
  thin lines, or small marks on white without an outline.

Colour blindness (deuteranopia sim):
- Gold stays yellow, sky stays blue: the gold/sky pair is the safest contrast (ΔE ≈ 95).
- Greens and bronze all go olive/khaki. Don't use bronze and a green as two
  different categories. Light gold vs light green narrows to ΔE ≈ 34 there.

## If adopted (suggested, not decided)

1. Brand first: header/links/buttons/OG cards. Links → green-dark `#466343`
   (passes AA) in place of navy, gold-mid as the accent.
2. New stories default to these ramps; **don't retrofit shipped stories**.
3. Use the three-step ramps as they are drawn: light = fill, mid = mark, dark = text/outline.
