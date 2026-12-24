/**
 * The app's public pages as plain HTML, for search engines and AI crawlers that read a page without running JavaScript.
 *
 * The public screens (/, /pricing, /concepts, …) are React, so the HTML Netlify serves for them has an empty
 * `<div id="root">`: no heading, no words and no links for a crawler that doesn't run the app (a site audit on
 * 2026-12-17 read them that way). The page-metadata edge function (netlify/edge-functions/page-metadata.ts) puts
 * `crawlPage(path)` inside that div: the page's one h1, what the page is in a few short sentences, links to where a coach
 * goes next, and the site's own links with the contact address. React replaces it on its first render, and
 * `html.js .crawl` in global.css hides it until then (public/handoff.js adds the class before the body is drawn), so a
 * coach with the app never sees it. A browser without JavaScript gets a readable page instead of a blank one.
 *
 * Every line is the React page's own words, shortened: a crawler must read what a coach reads. When a public page's
 * heading or lede changes, change it here too (tests/server/crawl-pages.server.ts holds the h1s, the concepts and the
 * starter count to the code they come from).
 *
 * Pure and import-light on purpose: the edge function (Deno) loads it, so only `.ts` imports of modules that are
 * themselves import-light.
 */
import { PUBLIC_PAGES, SITE } from "./pageMetadata.ts";
import { PUBLIC_TIERS, TRIAL_WORDS, plusTax } from "./plan.ts";
import { PRICING_FAQ } from "./pricingFaq.ts";
import { SUPPORT_EMAIL } from "./site.ts";
import { COMPANY_NAME, LAUNCHED } from "./trust.ts";

type Link = { href: string; text: string };
type Figure = { src: string; alt: string; width: number; height: number; caption: string };
type Section = { heading: string; paragraphs?: string[]; items?: string[]; questions?: { q: string; a: string }[] };
export type CrawlCopy = {
  /** The React page's h1, word for word. */
  h1: string;
  /** The opening: the first sentence says what the page is. */
  lede: string[];
  /** One picture of what the page is about, from public/shots, or public/clips, described for a reader who can't see it. */
  figure?: Figure;
  sections?: Section[];
  /** Two to five places a coach goes from here, each named for what is there. */
  next: Link[];
};

/** The Concept Library's five concepts, each with its line from lib/concepts.ts (`why`). */
export const CONCEPT_LINES: ReadonlyArray<readonly [name: string, why: string]> = [
  ["Smash", "A short hitch under a corner route puts one defender in a bind."],
  ["Flood", "Three receivers at three depths on one side, where a zone has only two defenders."],
  ["Mesh", "Two receivers cross so close together that the men covering them run into each other."],
  ["Four Verts", "Send every receiver straight up the field: more deep routes than the defense has deep defenders."],
  ["Stick", "A quick sit route next to a flat route. The flat defender can only take one."],
];

/** How many starter plays the library holds (lib/starters.ts STARTERS). */
export const STARTER_COUNT = 106;
/** How many of them are 11-man offense (lib/starters11.ts), and the 11-man formations they are drawn from. */
export const ELEVEN_STARTER_COUNT = 50;
export const ELEVEN_FORMATION_COUNT = 23;

const plans = PUBLIC_TIERS.map(
  (t) => `${t.name}: ${t.price} ${t.cadence}${plusTax(t.price)}. ${t.seats}. ${t.blurb}`,
);

export const CRAWL_PAGES: Record<string, CrawlCopy> = {
  "/": {
    h1: "Draw the play, print the wristbands, win the game",
    lede: [
      "GridIronVault is the playbook studio for football coaches.",
      "Draw a play on a real field. Run the Coverage check on any pass play to see who is open against Cover 1, 2, 3 and man.",
      "Then teach it in the 3D Film Room. Print the wristband, the call sheet or the binder page.",
      `Free to start: ${TRIAL_WORDS.long}`,
    ],
    figure: {
      src: "/shots/designer.webp",
      alt: "The GridIronVault Designer with a 5-on-5 play on a half field: receivers and a center on the line of scrimmage, the quarterback behind them, the first-read route in cyan and the drawing tools down the left side.",
      width: 960,
      height: 600,
      caption: "The Designer: draw a play on a real field with every route at its real depth.",
    },
    sections: [
      {
        heading: "How does it work?",
        paragraphs: ["Four steps, about five minutes."],
        items: [
          "Pick a field. Half field to start; full field, red zone and a blank sheet are one click away.",
          "Set your formation. Drop one on the ball, or one of your own sets, and flip it left or right.",
          "Draw the routes. Click a receiver and pick a route; it draws at real depth in his color.",
          "Teach it, print it, go. Teach it in the Film Room, then print the wristband and the call sheet.",
        ],
      },
    ],
    next: [
      { href: "/build", text: "Draw a play in the free play designer" },
      { href: "/starters", text: `Browse the ${STARTER_COUNT} starter plays` },
      { href: "/concepts", text: "Watch pass concepts taught step by step" },
      { href: "/pricing", text: "Compare the four plans and prices" },
      { href: "/guides/", text: "Read the flag football coaching guides" },
    ],
  },
  "/pricing": {
    h1: "Pick the plan that matches your staff",
    lede: [
      `Pricing for GridIronVault is ${PUBLIC_TIERS.length} plans for football coaches, starting with a free one.`,
      "Every plan draws plays with the same tools.",
      "What changes is how many plays you keep, how many coaches share them, and how clean it prints.",
      TRIAL_WORDS.long,
    ],
    sections: [
      { heading: "What does each plan cost?", items: plans },
      { heading: "Before you pay us anything", questions: PRICING_FAQ },
    ],
    next: [
      { href: "/build", text: "Try the play designer before you pick a plan" },
      { href: "/guides/gridironvault-vs-football-play-card/", text: "Compare GridIronVault with Football Play Card" },
      { href: "/guides/gridironvault-vs-firstdown-playbook/", text: "Compare GridIronVault with FirstDown PlayBook" },
      { href: "/help", text: "Ask a question about the plans" },
    ],
  },
  "/concepts": {
    h1: "Pass concepts, taught step by step",
    lede: [
      "The Concept Library is five pass concepts taught as Film Room lessons.",
      "Pick your game: 5-on-5, 7-on-7 or 11-man.",
      "Each lesson shows the look, the zones, the call, the snap, the read and each player's job.",
      "Smash, Flood and Mesh against Cover 3 are free to watch and free to share with your players.",
    ],
    figure: {
      src: "/shots/film-room.webp",
      alt: "The GridIronVault Concept Library with 5-on-5, 7-on-7 and 11-man tabs, showing Smash, Flood and Mesh drawn as diagrams with a short note on how each one works.",
      width: 960,
      height: 600,
      caption: "Every concept is drawn for the game you pick.",
    },
    sections: [{ heading: "Which concepts are in the library?", items: CONCEPT_LINES.map(([name, why]) => `${name}: ${why}`) }],
    next: [
      { href: "/guides/flag-football-plays-vs-zone/", text: "Flag football plays that beat zone coverage" },
      { href: "/guides/flag-football-plays-vs-man/", text: "Flag football plays that beat man coverage" },
      { href: "/build", text: "Draw your own play and teach it in the Film Room" },
      { href: "/tutorials", text: "Tutorials for the Film Room and every other screen" },
    ],
  },
  "/starters": {
    h1: "Starter plays",
    lede: [
      `Starter plays are ${STARTER_COUNT} plays drawn for GridIronVault.`,
      `The 11-man offense comes first: ${ELEVEN_STARTER_COUNT} runs, passes and options from ${ELEVEN_FORMATION_COUNT} formations.`,
      "The 5-on-5 flag set follows: the route tree, ten formations with three plays each, nine run concepts and five coverage shells.",
      "Copy any of them into your Vault and change whatever you want. They are yours after that.",
      "On the free Sideline plan, five sample flag starters open in full. Head Coach opens all of them.",
    ],
    figure: {
      src: "/shots/starters.webp",
      alt: "The GridIronVault Starter plays library: 50 11-man plays and 56 flag plays, with buttons for each game, pass and run filters and a formation list, above cards for Dallas Pro Iso, Power O, Toss Sweep and Play-Action Post, each with its diagram and a Copy button.",
      width: 960,
      height: 600,
      caption: "Pick a game, then search the plays or filter them by formation and type.",
    },
    next: [
      { href: "/build", text: "Draw your own play in the designer" },
      { href: "/guides/flag-football-formations/", text: "Flag football formations explained" },
      { href: "/guides/youth-flag-football-plays/", text: "Youth flag football plays with diagrams" },
      { href: "/guides/7v7-football-plays/", text: "7v7 football plays with diagrams" },
      { href: "/concepts", text: "Pass concepts taught step by step" },
    ],
  },
  "/tutorials": {
    h1: "Tutorials",
    lede: [
      "Tutorials are guided tours of every screen in GridIronVault: every button on it and what it does.",
      "Take a tour and each button lights up in turn.",
      "Or use the ? at the top of any screen for that screen's list.",
    ],
    figure: {
      src: "/clips/wristbands.jpg",
      alt: "The Wristbands tour in GridIronVault, step 2 of 17: the Print cards button is lit up with a note that says it builds the wristband PDF from your settings.",
      width: 960,
      height: 540,
      caption: "A tour lights up one button at a time and says what it does.",
    },
    next: [
      { href: "/build", text: "Open the play designer and take its tour" },
      { href: "/guides/flag-football-play-designer/", text: "How to draw a flag football play" },
      { href: "/guides/flag-football-wristband-maker/", text: "How to make QB wristbands" },
      { href: "/help", text: "Ask a question the tutorials don't answer" },
    ],
  },
  "/help": {
    h1: "Tell us what to build next.",
    lede: [
      "Help and feedback is where coaches ask a question or tell us what to change in GridIronVault.",
      "GridIronVault is built with coaches, not just for them.",
      "Tell us what slowed you down, what's missing, or what you'd change. Two sentences is plenty.",
      `To talk to a person about your account, plans, or getting your whole staff set up, email ${SUPPORT_EMAIL}.`,
    ],
    next: [
      { href: "/tutorials", text: "Learn every button in the tutorials" },
      { href: "/about", text: "Who is behind GridIronVault" },
      { href: "/guides/", text: "Flag football coaching guides" },
      { href: `mailto:${SUPPORT_EMAIL}`, text: `Email ${SUPPORT_EMAIL}` },
    ],
  },
  "/about": {
    h1: "Built by a coach. Run by a small company.",
    lede: [
      "GridIronVault is a playbook studio for football coaches, built around flag football.",
      "Draw the play, print the wristband, teach it to your team.",
      `A football coach builds it and runs it through ${COMPANY_NAME}, a Tennessee company.`,
      `The site opened on ${LAUNCHED}.`,
    ],
    next: [
      { href: "/guides/", text: "Flag football coaching guides" },
      { href: "/help", text: "Send us a question or an idea" },
      { href: `mailto:${SUPPORT_EMAIL}`, text: `Email ${SUPPORT_EMAIL}` },
      { href: "/pricing", text: "Plans and prices" },
    ],
  },
  "/privacy": {
    h1: "Your playbook stays yours.",
    lede: [
      "This Privacy Policy is a plain account of what GridIronVault collects, why, and who helps us run it.",
      `GridIronVault is run by ${COMPANY_NAME}, a Tennessee company.`,
    ],
    sections: [
      {
        heading: "The short version",
        items: [
          "We keep what it takes to run your account and your playbook, nothing more.",
          "We don't sell your data, show ads, or share your plays with other coaches unless you choose to.",
          "You can delete your account, and everything saved with it, any time from Your account.",
        ],
      },
    ],
    next: [
      { href: "/terms", text: "Read the Terms of Use" },
      { href: "/help", text: "Ask a question about your data" },
      { href: `mailto:${SUPPORT_EMAIL}`, text: `Email ${SUPPORT_EMAIL}` },
    ],
  },
  "/terms": {
    h1: "The ground rules.",
    lede: [
      "These Terms of Use are the rules for using GridIronVault.",
      `GridIronVault is run by ${COMPANY_NAME}, a Tennessee company.`,
    ],
    sections: [
      {
        heading: "What do the terms cover?",
        items: [
          "Using GridIronVault",
          "Team texts",
          "Your plays belong to you",
          "Only upload what you have the right to use",
          "Copyright concerns",
          "Our part",
          "No guarantees",
          "Plans and billing",
          "Changes",
          "Questions",
        ],
      },
    ],
    next: [
      { href: "/privacy", text: "Read the Privacy Policy" },
      { href: "/pricing", text: "Plans and prices" },
      { href: "/help", text: "Ask a question about the terms" },
    ],
  },
};

/** The site's own links, on every page: what /help, /concepts and the rest need to be found without the app. */
const SITE_LINKS: Link[] = [
  { href: "/", text: "Home" },
  { href: "/build", text: "Play designer" },
  { href: "/starters", text: "Starter plays" },
  { href: "/concepts", text: "Concept Library" },
  { href: "/pricing", text: "Plans and pricing" },
  { href: "/tutorials", text: "Tutorials" },
  { href: "/guides/", text: "Flag football guides" },
  { href: "/partners", text: "Partners" },
  { href: "/about", text: "About us" },
  { href: "/help", text: "Help and feedback" },
  { href: `mailto:${SUPPORT_EMAIL}`, text: `Contact: ${SUPPORT_EMAIL}` },
  { href: "/privacy", text: "Privacy Policy" },
  { href: "/terms", text: "Terms of Use" },
];

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const link = (l: Link) => `<a href="${esc(l.href)}">${esc(l.text)}</a>`;
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

function section(s: Section): string {
  return [
    `<h2>${esc(s.heading)}</h2>`,
    ...(s.paragraphs ?? []).map((p) => `<p>${esc(p)}</p>`),
    s.items ? list(s.items.map(esc)) : "",
    ...(s.questions ?? []).map((q) => `<h3>${esc(q.q)}</h3><p>${esc(q.a)}</p>`),
  ].join("");
}

const figure = (f: Figure): string =>
  `<figure><img src="${esc(f.src)}" alt="${esc(f.alt)}" width="${f.width}" height="${f.height}" loading="lazy" decoding="async" /><figcaption>${esc(f.caption)}</figcaption></figure>`;

function frame(main: string): string {
  return [
    `<div class="crawl">`,
    `<header class="crawl-top"><a href="/">GridIronVault</a> <nav aria-label="Site">${SITE_LINKS.slice(1, 7).map(link).join(" ")}</nav></header>`,
    `<main class="crawl-main">${main}</main>`,
    `<footer class="crawl-foot"><nav aria-label="Everything on GridIronVault">${list(SITE_LINKS.map(link))}</nav>`,
    `<p>GridIronVault is run by ${esc(COMPANY_NAME)}, a Tennessee company. <a href="${SITE}/">gridiron-vault.com</a></p></footer>`,
    `</div>`,
  ].join("");
}

/** A public page's plain copy, or "" for any page that isn't public (tool screens stay out of search). */
export function crawlPage(pathname: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  const copy = PUBLIC_PAGES[path] !== undefined ? CRAWL_PAGES[path] : undefined;
  if (!copy) return "";
  return frame(
    [
      `<h1>${esc(copy.h1)}</h1>`,
      ...copy.lede.map((p) => `<p>${esc(p)}</p>`),
      copy.figure ? figure(copy.figure) : "",
      ...(copy.sections ?? []).map(section),
      `<h2>Where to go next</h2>`,
      list(copy.next.map(link)),
    ].join(""),
  );
}

/** What an address the app has no screen for says before the app draws its own "not in the book" screen. */
export function crawlNotFound(): string {
  return frame(
    [
      `<h1>That page is not in the book</h1>`,
      `<p>The link you followed does not point anywhere. Here is where most coaches were headed.</p>`,
      list([
        link({ href: "/build", text: "Open the designer" }),
        link({ href: "/starters", text: "Starter plays" }),
        link({ href: "/guides/", text: "Flag football guides" }),
        link({ href: "/", text: "Back to the front page" }),
      ]),
    ].join(""),
  );
}
