/**
 * The questions under the plans on /pricing. One list, read by the page and by the FAQPage markup
 * (src/lib/structuredData.ts), so what search engines and AI assistants read is word for word what a coach reads.
 * This file imports nothing: the edge function that adds the markup loads it too.
 */
export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: "What happens to plays I already have?",
    a: "They stay yours. If you end up over the limit on the plan you pick, nothing is deleted — your Vault goes read-only for new saves until you free up room or upgrade. Library plays you copied earlier (Ready-to-Go and the Head Coach starters) stay in your Vault to open and edit; exporting and printing them comes with Head Coach.",
  },
  {
    q: "Can players use it, or is it coaches only?",
    a: "Both. A player can open a shared book, study the route tree and view the plays on a phone. Drawing and exporting stay with the coach on the account.",
  },
  {
    q: "Do you charge per team?",
    a: "No. Staff and Program are priced by coaching seats, and a seat can carry as many teams as you run.",
  },
  {
    q: "Is there a free plan?",
    a: "Yes. Sideline stays free: eight plays, one Call Sheet, five sample starter plays, and watermarked wristband and letter printing, three plays at a time, so you can try the whole flow before you pay.",
  },
  {
    q: "Can I cancel?",
    a: "Any time, from your account page. You keep access until the end of the period you already paid for.",
  },
];
