/** The ⓘ view: who made this, why, and how far to trust it. How to use the page is left to the page itself, and each
 *  number or class explains itself where it shows (Term, the network pane). */
export default function About() {
  return (
    <div className="bbn-about">
      <p>
        I came across <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a> and was
        curious what its tools would suggest for Boulder. Once I'd run them, I wanted a more hands-on way to explore the
        recommendations, so I built this.
      </p>
      <p>
        To paraphrase a famous quote, all algorithms are wrong, but some are useful. This isn't the City's plan or the one
        true way forward, just what I hope is a useful way to look at them.
      </p>
      {/* The date is the OpenStreetMap download's: graph.json `osm_source` */}
      <p>
        There may be mistakes, in my work or in the map data (OpenStreetMap, November 2026). If you spot one or have an
        idea, <a href="/about#contact" target="_blank" rel="noopener noreferrer">send me a note</a>.
      </p>
      <p className="bbn-muted bbn-small">Your searches and routes stay in your browser.</p>
    </div>
  );
}
