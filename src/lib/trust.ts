/**
 * Trust signals for the public pages (a site audit's "trust signals and social proof" finding, 2026-12-17): real numbers, the
 * coach behind the site, coaches' own words, outside mentions and ratings from a review site.
 *
 * The rule for every piece here is the same: it shows only when it is true and there is enough of it, and says nothing
 * otherwise. Nothing is made up and nothing is rounded up. The lists below start empty on purpose; the owner adds a
 * testimonial, a mention or a rating to them only after it is real (a coach said yes, the review page exists and says so),
 * and the page picks it up on the next deploy.
 * Everything that decides what shows is a pure function, so the server tests and the pages read it the same way.
 */

/** The company behind GridIronVault, exactly as filed with the Tennessee Secretary of State (the Privacy and Terms pages say the same). */
export const COMPANY_NAME = "Vaultline Sports LLC";
/** The day the site opened, as the partners page says it. */
export const LAUNCHED = "October 30, 2026";

/* --------------------------------------------------------------- numbers */

/** What `GET /api/stats` answers: real counts from the account database, owner accounts and library copies left out. */
export type SiteStats = {
  /** Coaches who saved or changed a play of their own in the last seven days. */
  coaches: number;
  /** Plays coaches have saved that they made themselves (not copies of the starters or the Ready-to-Go playbook). */
  plays: number;
};

/**
 * A number goes on the home page only once it is at least this big. "2 coaches this week" would say the opposite of what
 * the line is for, and leaving a number off is always honest. Change a number here, nowhere else.
 */
export const STATS_FLOOR: Readonly<Record<keyof SiteStats, number>> = { coaches: 10, plays: 100 };

/** The server's answer checked: whole, finite, non-negative numbers or nothing at all. */
export function cleanStats(raw: unknown): SiteStats | null {
  if (!raw || typeof raw !== "object") return null;
  const { coaches, plays } = raw as Record<string, unknown>;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e9;
  return ok(coaches) && ok(plays) ? { coaches, plays } : null;
}

const WORDS = new Intl.NumberFormat("en-US");

/** The lines the usage strip shows: the number on its own so the page can set it big, then the words after it. */
export function usageLines(stats: SiteStats | null): { value: string; text: string }[] {
  if (!stats) return [];
  const lines: { value: string; text: string }[] = [];
  if (stats.coaches >= STATS_FLOOR.coaches) lines.push({ value: WORDS.format(stats.coaches), text: "coaches saved plays here this week" });
  if (stats.plays >= STATS_FLOOR.plays) lines.push({ value: WORDS.format(stats.plays), text: "plays saved by coaches" });
  return lines;
}

/* ---------------------------------------------------------- testimonials */

export type Testimonial = {
  /** What the coach said, in their words, one or two sentences. Name the thing they did ("drew 14 plays and printed wristbands the same night"). */
  quote: string;
  /** How they want to be named: a first name, or a first name and last initial. */
  name: string;
  /** Their role or league, as they gave it: "Head coach, 10U flag, Knoxville rec league". */
  role: string;
  /** A picture of the coach under /public (for example "/voices/dana.webp"), only if they sent one for this. */
  photo?: string;
  /** The coach said yes to being quoted with this name and role. Leave the entry out until they have. */
  permission: true;
};

/** Coaches' own words for the home page. Empty until the first coach says yes. */
export const TESTIMONIALS: readonly Testimonial[] = [];

const MAX_VOICES = 3;

/** The testimonials that are complete and cleared, at most three. A half-filled one is skipped, never patched up. */
export function shownTestimonials(list: readonly Testimonial[]): Testimonial[] {
  return list
    .filter((t) => t.permission === true && t.quote.trim() && t.name.trim() && t.role.trim())
    .slice(0, MAX_VOICES)
    .map((t) => ({ ...t, photo: t.photo && t.photo.startsWith("/") ? t.photo : undefined }));
}

/* ------------------------------------------------------------- as seen in */

export type Mention = {
  /** Who it was: "Product Hunt", "Flag Football Coach newsletter". */
  label: string;
  /** Where the mention lives, https only. */
  href: string;
  /** The day it ran, YYYY-MM-DD. The page prints the month and year, so a stale mention reads as one. */
  date: string;
  /** A line they wrote about us, if there is one. Their words only. */
  quote?: string;
};

/** Outside mentions for the home page. Empty until one exists. */
export const MENTIONS: readonly Mention[] = [];

const MAX_MENTIONS = 6;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "December 2026" for a date, or "" for one that isn't a real day. */
export function monthYear(day: string): string {
  if (!DAY.test(day)) return "";
  const at = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The mentions that are complete and dated, newest first, at most six. */
export function shownMentions(list: readonly Mention[]): Mention[] {
  return list
    .filter((m) => m.label.trim() && /^https:\/\//.test(m.href) && monthYear(m.date))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_MENTIONS);
}

/* ------------------------------------------------------------ reviewed on */

export type Review = {
  /** The review site coaches use, as it is named there: "Product Hunt", "Capterra". */
  label: string;
  /** The product's own page on that site, https only, so a visitor can check the rating. */
  href: string;
  /** The average shown on that page, 1 to 5. */
  rating: number;
  /** How many reviews that average is out of, as that page shows it. */
  count: number;
  /** The day the rating was read off that page, YYYY-MM-DD. The page prints the month and year, so an old reading reads as one. */
  date: string;
};

/** Ratings from a review site, for the home page. Empty until real coaches have reviewed the product there. */
export const REVIEWS: readonly Review[] = [];

/**
 * A rating shows only when at least this many reviews stand behind it ("5.0 from 1 review" says the opposite of what the
 * line is for). Change the number here, nowhere else.
 */
export const REVIEW_FLOOR = 5;

const MAX_REVIEWS = 3;

/** The ratings that are complete, dated, linked and backed by enough reviews, newest first, at most three. */
export function shownReviews(list: readonly Review[]): Review[] {
  return list
    .filter(
      (r) =>
        r.label.trim() &&
        /^https:\/\//.test(r.href) &&
        monthYear(r.date) &&
        Number.isFinite(r.rating) &&
        r.rating >= 1 &&
        r.rating <= 5 &&
        Number.isInteger(r.count) &&
        r.count >= REVIEW_FLOOR,
    )
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_REVIEWS);
}

/** "4.8 out of 5 from 12 reviews": the rating to one decimal, never rounded up to look better. */
export function ratingWords(r: Pick<Review, "rating" | "count">): string {
  const tenths = Math.floor(r.rating * 10 + 1e-9) / 10;
  return `${tenths.toFixed(1)} out of 5 from ${WORDS.format(r.count)} reviews`;
}

/* -------------------------------------------------------------- the founder */

export type Founder = {
  name: string;
  role: string;
  /** A picture under /public ("/about/wes.webp"). Empty hides the picture; nothing stands in for it. */
  photo: string;
  /** Describes the picture for a screen reader. */
  photoAlt: string;
  /** Why it was built, in his own words, one paragraph each. Empty hides the section. About 150 words reads well. */
  story: readonly string[];
  /** His own pages (a personal X or LinkedIn), as [label, address]. The company's accounts are in site.ts and always show. */
  links: ReadonlyArray<readonly [label: string, url: string]>;
};

export const FOUNDER: Founder = {
  name: "Wes",
  role: "Coach and founder",
  photo: "",
  photoAlt: "",
  story: [],
  links: [],
};

/** The picture, only if it is a path on this site. */
export function founderPhoto(f: Pick<Founder, "photo">): string {
  return f.photo.startsWith("/") ? f.photo : "";
}

/** Paragraphs that have words in them. */
export function founderStory(f: Pick<Founder, "story">): string[] {
  return f.story.map((p) => p.trim()).filter(Boolean);
}
