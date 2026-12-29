import { SUPPORT_EMAIL } from "../../src/lib/site.js";
import { sendNotice } from "../front-office/send.js";

/**
 * The personal thank-you email to a new coach (2026-11-29, Wes: "If a user creates an account, send a personal thank
 * you email and ask them to please let us know if they have any issues or thoughts to make it fit their needs"). It is
 * signed by Griddy, like the note the morning after a trial ends (Wes, 2026-12-27), never by a person's name. Griddy is
 * the app's assistant, so the words never claim that he reads the replies: a coach does.
 *
 * `ensureProfile` (netlify/functions/api.ts) sends it beside the owner's new-signup notice, once per account, the moment
 * the profile row is first made. That is the coach's first signed-in call, which Identity only allows after the email
 * is confirmed (or for a Google sign-in, which comes confirmed), so it never reaches an address nobody owns. Accounts
 * that existed before this shipped already have their profile row and never get one: there is no backfill.
 *
 * Same Resend setup as the notice: `RESEND_API_KEY` plus a sender, `WELCOME_EMAIL_FROM`, else `SIGNUP_ALERT_FROM`, else
 * `HUB_EMAIL_FROM`. Replies go to `WELCOME_REPLY_TO`, else the support inbox (`SUPPORT_EMAIL`). `WELCOME_EMAIL=off`
 * switches it off. It never throws and gives up after a few seconds, so an email problem can't break a sign-up.
 */

export type WelcomeInfo = { id: string; email: string; name: string };

const env = (k: string) => process.env[k]?.trim() ?? "";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const welcomeOff = () => /^(off|none|no)$/i.test(env("WELCOME_EMAIL"));
export const welcomeFrom = () => env("WELCOME_EMAIL_FROM") || env("SIGNUP_ALERT_FROM") || env("HUB_EMAIL_FROM");
export function welcomeReplyTo() {
  const set = env("WELCOME_REPLY_TO");
  return EMAIL.test(set) ? set : SUPPORT_EMAIL;
}

/**
 * The name to greet. Identity's name when it looks like a real first name; "Coach" when there is none, when it is only
 * the email's first part (what the session falls back to), or when it has anything a name wouldn't (digits, symbols).
 */
export function greetingName(name: string, email: string) {
  const clean = (typeof name === "string" ? name : "").replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();
  if (!clean || clean.toLowerCase() === email.split("@")[0]?.toLowerCase()) return "Coach";
  const first = clean.split(/\s+/)[0];
  return /^\p{L}[\p{L}'’.-]{0,29}$/u.test(first) ? first : "Coach";
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const WELCOME_SUBJECT = "Thanks for joining GridIronVault";
/** Under the signature: this is the first email a coach gets, before they have met Griddy in the app. */
const WELCOME_ROLE = "Your coaching assistant at GridIronVault";

export function composeWelcomeEmail(info: WelcomeInfo): { subject: string; text: string; html: string } {
  const first = greetingName(info.name, info.email);
  const paragraphs = [
    "Thank you for creating a GridIronVault account. It means a lot that you're giving it a try with your team.",
    "If anything doesn't work the way you expect, or you have an idea that would make it fit your needs better, please reply to this email. A coach reads every reply.",
  ];
  const text = [`Hi ${first},`, "", ...paragraphs.flatMap((p) => [p, ""]), "Griddy", WELCOME_ROLE, "https://gridiron-vault.com"].join("\n");
  // A letter, not a newsletter: the site's navy band with the mark, then plain paragraphs and the signature.
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#F5F8FA;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F8FA;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:10px;overflow:hidden;border:1px solid #DCE5EC;">
<tr><td style="background:#0B1524;padding:16px 24px;">
<img src="https://gridiron-vault.com/brand/mark-80.png" width="32" height="32" alt="" style="vertical-align:middle;border:0;">
<span style="vertical-align:middle;margin-left:10px;font-family:'Saira Condensed',Arial Narrow,Arial,sans-serif;font-size:20px;font-weight:700;letter-spacing:0.5px;color:#FFFFFF;">GridIronVault</span>
</td></tr>
<tr><td style="padding:28px 24px 8px;font-family:Barlow,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#0B1524;">
<p style="margin:0 0 16px;">Hi ${escapeHtml(first)},</p>
${paragraphs.map((p) => `<p style="margin:0 0 16px;">${escapeHtml(p)}</p>`).join("\n")}
<p style="margin:24px 0 4px;">Griddy</p>
<p style="margin:0 0 24px;color:#4A6378;">${WELCOME_ROLE} &middot; <a href="https://gridiron-vault.com" style="color:#0B8FA8;text-decoration:none;">gridiron-vault.com</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return { subject: WELCOME_SUBJECT, text, html };
}

/**
 * Emails a new coach the thank-you note. Safe to call without checking anything first: "off" when email isn't set up
 * or it is switched off, "failed" when the send didn't go, never throws.
 */
export async function sendWelcome(info: WelcomeInfo): Promise<"sent" | "off" | "failed"> {
  try {
    if (welcomeOff() || !EMAIL.test(info.email)) return "off";
    const from = welcomeFrom();
    if (!from || !env("RESEND_API_KEY")) return "off"; // the new-signup notice already logs what is missing
    const { subject, text, html } = composeWelcomeEmail(info);
    return await sendNotice({ from, to: [info.email], subject, text, html, replyTo: welcomeReplyTo(), idempotencyKey: `welcome-${info.id}` });
  } catch (e) {
    console.error("welcome email", e instanceof Error ? e.message : e);
    return "failed";
  }
}
