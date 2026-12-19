import type { Config } from "@netlify/functions";
import { sendTrialReminders } from "../billing/trialReminders.js";

/**
 * Once a day, the emails before a coach's trial ends and the note the day after (netlify/billing/trialReminders.ts). 15:00 UTC is 9 AM Central
 * (10 AM in summer), so the last-day note lands in the morning. A scheduled function has no public address.
 */
export default async () => {
  const sent = await sendTrialReminders();
  console.log("trial reminders", JSON.stringify(sent));
};

export const config: Config = { schedule: "0 15 * * *" };
