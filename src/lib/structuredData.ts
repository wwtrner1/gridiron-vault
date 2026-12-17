/**
 * What search engines and AI assistants read about GridIronVault, built from the same lists the Pricing page shows
 * (`plan.ts` for the plans and prices, `pricingFaq.ts` for the questions), so the markup can't say a price the page doesn't.
 *
 * Pure and import-light on purpose: the edge function (netlify/edge-functions/page-metadata.ts) loads it, and
 * tests/server/structured-data.server.ts holds index.html's static copy of the offers to what `webAppOffers()` builds.
 */
import { SITE } from "./pageMetadata.ts";
import { OFFERS, PUBLIC_TIERS } from "./plan.ts";
import type { Tier } from "./plan.ts";
import { PRICING_FAQ } from "./pricingFaq.ts";

/** "$12" → "12". Prices in plan.ts are display strings in US dollars. */
const amount = (price: string): string => price.replace(/[^0-9.]/g, "");

/**
 * The offers in the markup are the ones every visitor sees on /pricing. Two are left out on purpose because the page
 * shows them only some of the time, and markup has to match what is on the page:
 *  - `founding` ($9 a month for life): only while founding spots are left (the count comes from the server).
 *  - `yearly` (Head Coach, $99 a year): hidden while founding spots are left.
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
    // Checkout adds sales tax where it applies (plan.ts: plusTax), so the prices here are before tax.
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

/** Markup that belongs to one page only (index.html already carries what every page shares). */
export function pageJsonLd(pathname: string): object[] {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === "/pricing" ? [pricingFaqPage()] : [];
}

/** A JSON-LD block ready to sit in a page's head; "<" is escaped so data can never close the tag. */
export function jsonLdScript(data: object): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}
