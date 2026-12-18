const SRC = "https://github.com/LucidZ/MarginalData/blob/main/scripts";

// "How this was made", shared by the two finished pages. `families` covers the
// seven-color sort the maps use, `palettes` the exact-color read.
export default function Method({ families, palettes }: { families?: boolean; palettes?: boolean }) {
  return (
    <section className="flc-section flc-method">
      <h2>How this was made</h2>
      <p>
        Flag artwork is the public-domain SVG set from{" "}
        <a href="https://flagcdn.com" target="_blank" rel="noreferrer">
          flagcdn.com
        </a>
        , rendered in a browser: the 193 UN members plus Vatican City and Palestine.
        {families &&
          " Every flag is stretched to 3:2 at 240 × 160 pixels, so square flags (Switzerland, Vatican City) get distorted. Nepal, the one flag that isn't a rectangle, is left out of the maps."}
      </p>
      {families && (
        <p>
          Each pixel goes to the nearest of seven color families, measured in CIELAB. Maroon counts as red, sky blue and navy
          as one blue, gold as yellow. Each flag counts once, so Tuvalu weighs as much as China.
        </p>
      )}
      {palettes && (
        <p>
          Exact palettes come from a separate 1,500-pixel render. Edge pixels where two colors blend are snapped back to the
          nearest color the flag's file actually declares (plus any undeclared color that fills a solid area, as translucent
          overlays and gradients do). Shades too close to tell apart (CIELAB distance under 4) are merged and specks under
          0.005% of the flag are dropped, so a flag drawn with gradients gets an approximate count. A flag's color set counts a
          color family if it covers more than 1% of the flag.
        </p>
      )}
      <p>
        Code:{" "}
        <a href={`${SRC}/render-flag-colors.mjs`} target="_blank" rel="noreferrer">
          render
        </a>
        ,{" "}
        <a href={`${SRC}/generate_flag_colors_data.py`} target="_blank" rel="noreferrer">
          analysis
        </a>
        .
      </p>
    </section>
  );
}
