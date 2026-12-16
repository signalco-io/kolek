import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import { Appearance } from "../../components/appearance";
import { Feedback } from "../../components/feedback";
import { Logo, Scenery } from "../../components/identity";
import { LegalLinks } from "../../components/legal-links";
import { SuggestionBadge } from "../../components/suggestion-badges";
import { covers, suggestionCategory } from "../../lib/catalog";
import { publicMetadata } from "../../lib/public-site";
import "./brand.css";

export const metadata: Metadata = publicMetadata(
  "/brand/",
  "Brand guide",
  "Download the Kolek logo and explore its colors, typography and project cover illustrations.",
);
const palette = [
  ["Ember", "#ED542B"],
  ["Ink", "#1D1D1B"],
  ["Stone", "#6E6E69"],
  ["Mist", "#F5F5F4"],
  ["Paper", "#FFFFFF"],
];

export default function Brand() {
  return (
    <main className="brand-page">
      <div className="spread">
        <Logo />
        <div className="inline">
          <Appearance />
          <Feedback />
          <a className="button" href="/">
            <ArrowLeft />
            Projects
          </a>
        </div>
      </div>
      <h1>Brand guide</h1>
      <p>
        Kolek keeps software projects and their history together. Use plain language, name the
        affected app and give people a clear next step.
      </p>
      <section>
        <h2>Mark and wordmark</h2>
        <div className="specimens">
          <div>
            <Logo />
          </div>
          <div>
            <Logo />
          </div>
        </div>
        <p>
          Keep one vertical stroke of space around the K. Use the mark alone for small icons and
          keep the wordmark in sentence case.
        </p>
        <div className="inline">
          <a className="button" download href="/brand/mark.svg">
            <Download />
            SVG mark
          </a>
          <a className="button" download href="/brand/mark.png">
            <Download />
            PNG mark
          </a>
        </div>
      </section>
      <section>
        <h2>Color</h2>
        <div className="palette">
          {palette.map(([title, color]) => (
            <div key={title}>
              <div style={{ background: color }} />
              <strong>{title}</strong>
              <small>{color}</small>
            </div>
          ))}
        </div>
        <p>
          Use Ember for the mark and small accents. Keep text and controls high contrast. Always
          pair status colors with a label. Follow the system theme by default. In dark mode use
          charcoal surfaces and light text with the same Ember accent.
        </p>
      </section>
      <section>
        <h2>Suggestion categories</h2>
        <div className="suggestion-badges">
          {suggestionCategory.options.map((category) => (
            <SuggestionBadge key={category} category={category} />
          ))}
        </div>
        <p>
          Pair each label with its icon. Show security suggestions first, from high to low. Use blue
          for improvements and teal for good practices.
        </p>
      </section>
      <section>
        <h2>Typography</h2>
        <div className="type">
          <span>Geist Sans</span>
          <p>Aa Bb Cc Dd Ee Ff Gg Hh Ii Jj Kk Ll Mm Nn Oo Pp Qq Rr Ss Tt Uu Vv Ww Xx Yy Zz</p>
          <p>0123456789 · v16.5.1</p>
        </div>
      </section>
      <section>
        <h2>Project covers</h2>
        <p>
          Use a landscape to distinguish each collection at a glance. Its color and scene stay
          independent of project health. Cards use smaller previews of the full landscapes available
          here. A reviewed app screenshot and favicon can replace the landscape and emblem. Stack
          and service labels use local monochrome icons from{" "}
          <a href="https://github.com/simple-icons/simple-icons">Simple Icons</a> when available.
          Use a <a href="https://lucide.dev/">Lucide</a> symbol for the service’s function or
          category when there’s no matching logo. Always show the name alongside the icon.
        </p>
        <div className="prints">
          {covers.map((id) => (
            <a href={`/covers/${id}.webp`} download key={id}>
              <Scenery cover={id} />
              <span className="spread">
                {id}
                <Download />
              </span>
            </a>
          ))}
        </div>
      </section>
      <footer className="public-links">
        <LegalLinks />
      </footer>
    </main>
  );
}
