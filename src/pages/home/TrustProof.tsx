import { Link } from "react-router-dom";
import { useSiteStats } from "../../lib/useSiteStats";
import {
  COMPANY_NAME,
  FOUNDER,
  LAUNCHED,
  MENTIONS,
  REVIEWS,
  TESTIMONIALS,
  founderPhoto,
  monthYear,
  ratingWords,
  shownMentions,
  shownReviews,
  shownTestimonials,
  usageLines,
} from "../../lib/trust";
import type { Mention, Review, SiteStats, Testimonial } from "../../lib/trust";
import { SUPPORT_EMAIL } from "../../lib/site";
import "../../styles/trust.css";

/*
 * What the home page can say about who uses and stands behind GridIronVault (src/lib/trust.ts holds the data and the rules).
 * Each piece draws nothing until it has something true to say: a number under its floor, a quote nobody has cleared or a
 * mention that hasn't happened leaves no heading, no empty box and no placeholder behind.
 */

/**
 * The line under "Built for": this week's real numbers, then ratings from a review site, then any outside mentions. All
 * optional; nothing at all when none of them has anything to say.
 */
export function ProofBand({
  stats,
  mentions = MENTIONS,
  reviews = REVIEWS,
}: { stats?: SiteStats | null; mentions?: readonly Mention[]; reviews?: readonly Review[] } = {}) {
  const live = useSiteStats();
  const lines = usageLines(stats === undefined ? live : stats);
  const seen = shownMentions(mentions);
  const rated = shownReviews(reviews);
  if (!lines.length && !seen.length && !rated.length) return null;
  return (
    <section className="home-proof" aria-label="Who is using GridIronVault">
      {lines.length > 0 && (
        <ul className="home-proof-stats">
          {lines.map((l) => (
            <li key={l.text}>
              <b>{l.value}</b> {l.text}
            </li>
          ))}
        </ul>
      )}
      {rated.length > 0 && (
        <div className="home-proof-seen home-proof-rated">
          <p className="home-eyebrow">As reviewed on</p>
          <ul>
            {rated.map((r) => (
              <li key={r.href}>
                <a href={r.href} target="_blank" rel="noopener noreferrer">
                  {r.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <span>{ratingWords(r)}</span>
                <time dateTime={r.date}>{monthYear(r.date)}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
      {seen.length > 0 && (
        <div className="home-proof-seen">
          <p className="home-eyebrow">As seen in</p>
          <ul>
            {seen.map((m) => (
              <li key={m.href}>
                <a href={m.href} target="_blank" rel="noopener noreferrer">
                  {m.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <time dateTime={m.date}>{monthYear(m.date)}</time>
                {m.quote && <q>{m.quote}</q>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Up to three coaches, in their own words, above the plans on the home page and under the plan cards on /pricing. */
export function Testimonials({ list = TESTIMONIALS }: { list?: readonly Testimonial[] } = {}) {
  const voices = shownTestimonials(list);
  if (!voices.length) return null;
  return (
    <section className="home-voices" aria-labelledby="voices-h">
      <div className="home-band-head home-rv">
        <p className="home-eyebrow">From coaches</p>
        <h2 id="voices-h">What coaches say</h2>
      </div>
      <div className="home-voices-grid home-rv-kids">
        {voices.map((t) => (
          <figure key={`${t.name}-${t.quote.slice(0, 24)}`} className="home-voice">
            <blockquote>
              <p>“{t.quote.trim()}”</p>
            </blockquote>
            <figcaption>
              {t.photo && <img src={t.photo} alt="" width={44} height={44} loading="lazy" />}
              <span>
                <b>{t.name.trim()}</b>
                <small>{t.role.trim()}</small>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** Who is behind it, in a few lines, under the closing call; /about has the rest. */
export function FounderNote() {
  const photo = founderPhoto(FOUNDER);
  return (
    <section className="home-founder" aria-labelledby="founder-h">
      {photo && <img src={photo} alt={FOUNDER.photoAlt} width={112} height={112} loading="lazy" />}
      <div>
        <p className="home-eyebrow">Who is behind it</p>
        <h2 id="founder-h">Built by a coach</h2>
        <p>
          GridIronVault is built and run by {FOUNDER.name}, a coach, through {COMPANY_NAME} in Tennessee. It opened on {LAUNCHED}. If
          something doesn't work the way you'd expect on game day, write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <Link to="/about" className="home-founder-link">
          More about who is behind it →
        </Link>
      </div>
    </section>
  );
}
