import { Link } from "react-router-dom";
import { MarketingFooter, MarketingNav } from "../components/Marketing";
import { SOCIALS, SOCIAL_HANDLE, SUPPORT_EMAIL } from "../lib/site";
import { COMPANY_NAME, FOUNDER, LAUNCHED, founderPhoto, founderStory } from "../lib/trust";
import "../styles/home.css";
import "../styles/help.css";
import "../styles/trust.css";

/*
 * Who is behind GridIronVault. Everything here is a fact the site already stands on (who runs it, the company, when it
 * opened, how to reach it); the coach's picture, his own words about why he built it and his personal pages come from
 * FOUNDER in src/lib/trust.ts and stay out of the page until they are filled in.
 */
export function About() {
  const photo = founderPhoto(FOUNDER);
  const story = founderStory(FOUNDER);
  return (
    <div className="marketing">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <MarketingNav />
      <main id="main">
        <section className="help-hero" aria-labelledby="about-h">
          <p className="home-eyebrow">About</p>
          <h1 id="about-h">
            Built by a coach. <span>Run by a small company.</span>
          </h1>
          <p>
            GridIronVault is a playbook studio for football coaches, built around flag football: draw the play, print the wristband,
            teach it to your team.
          </p>
        </section>

        <div className="help-body">
          <article className="help-card about-founder" aria-labelledby="about-who-h">
            {photo && <img className="about-photo" src={photo} alt={FOUNDER.photoAlt} width={160} height={160} />}
            <div className="about-text">
              <p className="home-eyebrow">The coach behind it</p>
              <h2 id="about-who-h">{FOUNDER.name}</h2>
              <p className="about-role">
                {FOUNDER.role}, {COMPANY_NAME}
              </p>
              <p>
                {FOUNDER.name}, a coach, builds and runs GridIronVault through {COMPANY_NAME}, a Tennessee company. The site opened on{" "}
                {LAUNCHED}, so it is young. If something doesn't work the way a coach would expect, tell us; that is how it gets better.
              </p>
              {story.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </article>

          <aside className="help-side about-side" aria-label="Contact and links">
            <div className="help-card">
              <h2>Write to us</h2>
              <p>
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
              </p>
              <p>
                Or send a note from <Link to="/help">Help &amp; feedback</Link>, including what you'd like us to build next.
              </p>
            </div>
            <div className="help-card">
              <h2>Follow along</h2>
              <p>Plays, tips and what's new, at {SOCIAL_HANDLE}.</p>
              <ul className="about-links">
                {[...FOUNDER.links, ...SOCIALS].map(([label, url]) => (
                  <li key={url}>
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      {label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div className="help-card">
              <h2>The company</h2>
              <p>
                GridIronVault is a product of {COMPANY_NAME}, a Tennessee company. How we handle your data is in the{" "}
                <Link to="/privacy">Privacy Policy</Link>; the rules of using the site are in the <Link to="/terms">Terms of Use</Link>.
              </p>
            </div>
          </aside>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
