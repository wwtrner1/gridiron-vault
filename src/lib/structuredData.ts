/**
 * What search engines and AI assistants read about GridIronVault, built from the same lists the Pricing page shows
 * (`plan.ts` for the plans and prices, `pricingFaq.ts` for the questions), so the markup can't say a price the page doesn't.
 *
 * Pure and import-light on purpose: the edge function (netlify/edge-functions/page-metadata.ts) loads it, and
 * tests/server/structured-data.server.ts holds index.html's static copy of the offers to what `webAppOffers()` builds.
 */
import { PUBLIC_PAGES, SITE, getPageMetadata } from "./pageMetadata.ts";
import { OFFERS, PUBLIC_TIERS } from "./plan.ts";
import type { Tier } from "./plan.ts";
import { PRICING_FAQ } from "./pricingFaq.ts";

/** "$12.90" → "12.90". Prices in plan.ts are display strings in US dollars. */
const amount = (price: string): string => price.replace(/[^0-9.]/g, "");

/**
 * The offers in the markup are the ones every visitor sees on /pricing. Two are left out on purpose because the page
 * shows them only some of the time, and markup has to match what is on the page:
 *  - `founding` ($9 a month for life): only while founding spots are left (the count comes from the server).
 *  - `yearly` (Head Coach by the year): hidden while founding spots are left.
 * If either is ever always on the page, add its id here.
 */
export const MARKED_UP_OFFERS = ["season", "staff-yearly", "program-yearly"] as const;

type Cadence = "month" | "year" | "once";

const UNIT: Record<Exclude<Cadence, "once">, string> = { month: "MON", year: "ANN" };

function offer(name: string, description: string, price: string, cadence: Cadence | "free", extra: Record<string, unknown> = {}) {
  const spec: Record<string, unknown> = {
    "@type": "UnitPriceSpecification",
    price,
    priceCurrency: "USD",
    // Checkout adds sales tax where it applies (plan.ts: plusTax), so the prices here are before tax. They include the service fee.
    valueAddedTaxIncluded: false,
  };
  if (cadence === "month" || cadence === "year") {
    spec.referenceQuantity = { "@type": "QuantitativeValue", value: 1, unitCode: UNIT[cadence] };
  }
  return {
    "@type": "Offer",
    name,
    description,
    url: `${SITE}/pricing`,
    price,
    priceCurrency: "USD",
    priceSpecification: spec,
    availability: "https://schema.org/InStock",
    ...extra,
  };
}

/** A plan card's own words: seats, then each perk it lists as a sentence. */
const tierWords = (t: Tier): string => `${t.seats}. ${t.perks.join(". ")}.`;

/** One Offer per plan and per always-on way to pay, in the order /pricing lists them. */
export function webAppOffers() {
  const plans = PUBLIC_TIERS.map((t) => offer(t.name, tierWords(t), amount(t.price), t.id === "free" ? "free" : "month"));
  const others = MARKED_UP_OFFERS.map((id) => {
    const o = OFFERS.find((x) => x.id === id);
    if (!o) throw new Error(`structuredData: no offer "${id}" in plan.ts`);
    const cadence: Cadence = id === "season" ? "once" : "year";
    // The Season Pass is Head Coach for four months, paid once.
    const extra = id === "season" ? { eligibleDuration: { "@type": "QuantitativeValue", value: 4, unitCode: "MON" } } : {};
    return offer(o.name, o.blurb, amount(o.price), cadence, extra);
  });
  return [...plans, ...others];
}

/** The questions under the plans on /pricing, as the visitor reads them. */
export function pricingFaqPage() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: PRICING_FAQ.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/** What kind of page each public page is, and its short name in a breadcrumb. */
export const PAGE_KINDS: Record<string, { type: string; crumb: string }> = {
  "/": { type: "WebPage", crumb: "Home" },
  "/pricing": { type: "WebPage", crumb: "Plans and pricing" },
  "/concepts": { type: "CollectionPage", crumb: "Concept Library" },
  "/starters": { type: "CollectionPage", crumb: "Starter plays" },
  "/tutorials": { type: "CollectionPage", crumb: "Tutorials" },
  "/help": { type: "ContactPage", crumb: "Help and feedback" },
  "/about": { type: "AboutPage", crumb: "About" },
  "/privacy": { type: "WebPage", crumb: "Privacy Policy" },
  "/terms": { type: "WebPage", crumb: "Terms of Use" },
};

const ORG = { "@id": `${SITE}/#org` };

/** The page itself: its kind, title and description (the same ones in its head), part of the site, run by us. */
export function webPage(path: string) {
  const page = getPageMetadata(path);
  const kind = PAGE_KINDS[path] ?? { type: "WebPage", crumb: page.title };
  return {
    "@context": "https://schema.org",
    "@type": kind.type,
    "@id": `${page.url}#webpage`,
    url: page.url,
    name: page.title,
    description: page.description,
    inLanguage: "en",
    isPartOf: { "@id": `${SITE}/#website` },
    publisher: ORG,
    ...(kind.type === "AboutPage" ? { about: ORG, mainEntity: ORG } : {}),
  };
}

/** Home, then the page: how a public page sits under the front page. */
export function breadcrumb(path: string) {
  const page = getPageMetadata(path);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: PAGE_KINDS[path]?.crumb ?? page.title, item: page.url },
    ],
  };
}

/**
 * Markup that belongs to one page only (index.html already carries what every page shares): each public page says
 * what kind of page it is and where it sits, and /pricing adds the questions under its plans. Tool screens get none.
 */
export function pageJsonLd(pathname: string): object[] {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (PUBLIC_PAGES[path] === undefined) return [];
  return [webPage(path), ...(path === "/" ? [] : [breadcrumb(path)]), ...(path === "/pricing" ? [pricingFaqPage()] : [])];
}

/** A JSON-LD block ready to sit in a page's head; "<" is escaped so data can never close the tag. */
export function jsonLdScript(data: object): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}
