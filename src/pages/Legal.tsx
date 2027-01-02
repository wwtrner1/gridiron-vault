import { Link } from "react-router-dom";
import { MarketingFooter, MarketingNav } from "../components/Marketing";
import { SUPPORT_EMAIL } from "../lib/site";
import "../styles/home.css";
import "../styles/help.css";
import "../styles/legal.css";

/*
 * Plain-language Privacy Policy and Terms of Use (Phase 6). They describe what
 * the app actually does today; update them whenever data handling changes.
 * Drafted without a lawyer. Have an attorney review both pages (especially the
 * players-and-kids section, which covers minors' roster data) before relying on them.
 */

const UPDATED = "January 2, 2027";
/** The company behind GridIronVault, exactly as filed with the Tennessee Secretary of State. */
const COMPANY = "Vaultline Sports LLC";

function Contact() {
  return SUPPORT_EMAIL ? (
    <>
      email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or use the <Link to="/help">Help &amp; feedback</Link> form
    </>
  ) : (
    <>
      use the <Link to="/help">Help &amp; feedback</Link> form
    </>
  );
}

function LegalPage({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <div className="marketing">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <MarketingNav />
      <main id="main">
        <section className="help-hero" aria-labelledby="legal-h">
          <p className="home-eyebrow">{eyebrow}</p>
          <h1 id="legal-h">{title}</h1>
          <p>Last updated {UPDATED}. Written in plain words — if anything is unclear, ask us.</p>
          <p>
            GridIronVault is run by {COMPANY}, a Tennessee company. "We" and "us" on this page mean {COMPANY}.
          </p>
        </section>
        <article className="legal-body">{children}</article>
      </main>
      <MarketingFooter />
    </div>
  );
}

export function Privacy() {
  return (
    <LegalPage eyebrow="Privacy Policy" title="Your playbook stays yours.">
      <h2>The short version</h2>
      <ul>
        <li>We keep what it takes to run your account and your playbook — nothing more.</li>
        <li>We don't sell your data, show ads, or share your plays with other coaches unless you choose to.</li>
        <li>You can delete your account, and everything saved with it, any time from Your account.</li>
      </ul>

      <h2>What we collect</h2>
      <ul>
        <li>
          <b>Account:</b> your name, email and password. Passwords are stored by our sign-in provider in scrambled form; we
          never see them.
        </li>
        <li>
          <b>Mobile number:</b> we don't ask for one to sign in, and we don't text sign-in codes. If you gave us a number
          before November 22, 2026, when we used those codes, it stays with your account until you delete the account or
          ask us to remove it. We don't text it. The site owner can still see it when helping you, and compares it with
          other accounts only to spot one number used on several.
        </li>
        <li>
          <b>Devices:</b> a random code each browser makes for itself, kept in that browser and in a cookie only our site can
          read, and stored on our side only as a one-way fingerprint, so the sign-in record below can tell one device from
          another.
        </li>
        <li>
          <b>Sign-ins and account activity:</b> while you're signed in we record when you sign in or open the app, the browser and
          device type, your approximate place (city and country) and your IP address with its last part removed, plus when a page
          is printed, copied from, exported or a screenshot key is pressed. It's there to protect your account and the playbooks
          coaches pay for, only the site owner sees it, it's kept for 180 days, and deleting your account deletes it. PDFs you
          download carry a short code in the file's details that tells us which account made them.
        </li>
        <li>
          <b>Recently deleted work:</b> a play, playbook or Call Sheet you delete is kept for 30 days so it can be put back if
          it was a mistake, then removed. Deleting your account removes your work at once.
        </li>
        <li>
          <b>Play archive:</b> a copy of every play saved to your account (drawn, copied, imported or read from a scan or
          photo), shared or not, is kept in an archive that only the site owner can see. It stays when you delete a play, so we
          can look back at how GridIronVault is used, fix problems and recover lost work, and the owner can purge it. It is
          never shown to other coaches, and deleting your account deletes your copies. Plays you keep only in your browser are
          not in it.
        </li>
        <li>
          <b>What the play reader learns:</b> when you fix a play read from a scan or photo (a mark that means another
          player, a route read as the wrong shape), we keep that fix with your account so your next reads get it right. A fix
          is used for every coach's reads only after three or more coaches have made the same one, and it never carries your
          name, plays or images. Upload → What the reader learned lists yours, with Forget.
        </li>
        <li>
          <b>Visits:</b> to count visitors and how long people stay, each page view sends us the page name, the site you came
          from, the campaign tag on the link if it has one (such as which social post it was), your device type, how many
          seconds the page was in view, and whether this browser has been here before (a note your browser keeps for
          itself; no id goes with it). We keep no IP address and set no cookie for this,
          and the visitor count uses a code that changes every day, so we can't follow you from one day to the next. If your
          browser sends Do Not Track or Global Privacy Control, nothing is sent.
        </li>
        <li>
          <b>Product analytics:</b> to see which screens and buttons help coaches and which get in the way, we use HeyCatch.
          It records the pages you open and the buttons and links you press, the page address (without anything after a #
          and with a team or family link's code hidden), the site or campaign link you came from, your browser, device and
          screen, and your IP address, which it turns into a rough location (country and city). It keeps a random code in a
          cookie and in local storage in your browser to tell visits apart, and once you sign in it adds your account's
          internal id, never your name or email. Buttons you press on screens that list people (a roster, a Front Office,
          assignments, a team link, a family sign-up, your account) are not recorded. This is separate from the visit count
          above. If your browser sends Do Not Track or Global Privacy Control, nothing is sent and nothing is stored.
        </li>
        <li>
          <b>Sign-up record:</b> when you delete your account we keep your email, sign-up date and a one-way fingerprint of
          your email (not your plays), so one person can't open an endless run of free trials. If your account had a mobile
          number from before November 22, 2026, we also keep a one-way fingerprint of it, not the number, so we can spot one
          number used on several accounts.
        </li>
        <li>
          <b>New-account notice:</b> the first time you sign in to a new account we email our own team your name, email
          address, plan, how you signed up (email or Google), roughly where you were (city, state and country) and the time,
          so we know someone new joined and can help. It goes to the people who run GridIronVault, once per account, and
          nowhere else. That email stays in our team's inbox and in Resend's send log after you delete your account; ask us
          and we'll remove it.
        </li>
        <li>
          <b>Thank-you email:</b> at the same moment we send you one email thanking you for joining and asking you to reply
          with any problems or ideas. It is sent once per account, uses only your name and email address, and your reply
          goes to our support inbox.
        </li>
        <li>
          <b>Trial reminders:</b> if you're on the free Head Coach trial, we email you twice before it ends, a few days
          before and on its last day, and once the day after it ends, at the address on your account, to say when it ends
          and what happens next. Nothing else about you goes in them, and they stop once you pick a plan.
        </li>
        <li>
          <b>Your work:</b> plays, playbooks and Call Sheets you save to your account, and while you're signed in your own drills, starred drills and practice script.
        </li>
        <li>
          <b>Team information:</b> if you keep a team in GridIronVault, what you add to it: rosters (players' names, numbers, positions, birth dates, sizes, photos, their contact details and their parents' or guardians'), medical notes, player documents, depth charts, schedules and team messages.
        </li>
        <li>
          <b>Your voice on a lesson:</b> if you press Record in the Film Room, the short clips you keep are stored on your account so they play with that play on your devices. A clip plays for anyone who has its address, which is a long random code found only inside your play, so players on your team link can hear it without an account. We never record until you press Record, we don't use your voice for anything else, and Remove, or deleting your account, deletes the clips. If you press Read it for me instead, a stock voice reads the step's caption. That speech is made inside your own browser, so the words are not sent to a voice service, and the finished clip is stored the same way as a recording.
        </li>
        <li>
          <b>What you send to Griddy:</b> your messages, any file of plays you attach, a whiteboard photo, and — so Griddy can
          find your plays — the names, formations and tags of the plays in your Vault go to our AI provider, and the answer
          comes back to you. We don't keep the photo or the conversation.
        </li>
        <li>
          <b>Feedback:</b> whatever you write on Help &amp; feedback, plus an optional email and screenshot.
        </li>
        <li>
          <b>Team links:</b> a player or family who opens a coach's team link can type a name for quiz scores. Only that coach
          sees them.
        </li>
        <li>
          <b>Team texts:</b> when a parent, guardian or player signs up on a team's texts link, we keep the mobile number,
          the names they enter, the team and when they agreed, so the team's coaches can text them updates.
        </li>
        <li>
          <b>Usage counts:</b> how many AI requests your account used today, to keep the daily limits fair.
        </li>
      </ul>
      <p>
        Some things never leave your browser: plays you make before signing in, your activity counts on Your account, and
        the Call Sheet's autocomplete memory.
      </p>

      <h2>Who helps us run GridIronVault</h2>
      <ul>
        <li>
          <b>Netlify</b> hosts the site and stores accounts, plays, team information and feedback.
        </li>
        <li>
          <b>Resend</b> delivers the emails GridIronVault sends itself: the new-account notice to our team, the thank-you
          email and the trial reminders to you and, when a team's coaches use it, team announcements to families.
        </li>
        <li>
          <b>HeyCatch</b> measures how coaches use the site (the product analytics item above).
        </li>
        <li>
          <b>Twilio</b> sends team texts.
        </li>
        <li>
          <b>Anthropic</b> (Claude) powers Griddy: it reads your messages, play calls and whiteboard photos, and, when you
          ask Griddy about your roster, players' names, numbers, positions and status (never contacts, guardians or medical
          notes).
        </li>
        <li>
          <b>Stripe</b> takes payments for paid plans. Your card goes straight to Stripe; GridIronVault never sees or stores
          it.
        </li>
        <li>
          <b>YouTube</b> plays film links you add, in its privacy-enhanced player. Nothing loads from YouTube until you
          press play; after that, YouTube's own privacy policy applies. A Hudl film you link opens on Hudl, or plays in Hudl's own player here once you press Show the film here; from then on Hudl's privacy policy applies to that player.
        </li>
      </ul>
      <p>Each only gets what it needs for that job.</p>

      <h2>Text messages</h2>
      <p>
        No mobile information will be shared with third parties or affiliates for marketing or promotional purposes. Text
        messaging opt-in data and consent will not be shared with any third parties. Your number is used only for the
        texts you signed up for: team updates from the coaches of a team you joined. Message frequency varies, usually
        1 to 4 a week during the season. Message and data rates may apply. Reply STOP to any team text to stop them,
        HELP for help, or ask the team's coach to take you off.
      </p>

      <h2>Players, parents and kids</h2>
      <p>
        Accounts are for coaches, 18 and older. Children under 13 can't make an account, and we don't knowingly collect
        personal information directly from them. If you think a child made an account, tell us and we'll delete it.
      </p>
      <p>
        Coaches can keep a team roster in GridIronVault, and many players are minors. The coach adds that information and
        controls it. We store it only to run the coach's account: we never show it on a public page or to anyone outside the
        team's staff, never sell it, and never use it for advertising. A coach who adds a player's information confirms they have
        permission from the player's parent or guardian, or from the school or league the team plays for.
      </p>
      <p>
        Players see a coach's team link without an account. A name typed there goes only to that coach, so we suggest a
        first name or initials. A parent or guardian can ask the coach, or us, to see, correct or delete a child's
        information.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>
          <b>Download</b> a copy of your plays from Your account → Download a backup.
        </li>
        <li>
          <b>Delete everything</b> from Your account → Delete my account. It removes your sign-in, any mobile number on
          your account, and every play, playbook and Call Sheet saved to your account.
        </li>
      </ul>

      <h2>Your rights</h2>
      <p>
        Wherever you live, you can ask to see, correct, download or delete the information we hold about you, and we'll
        answer within 30 days at no charge. We don't sell personal information or share it for advertising, so there is
        nothing to opt out of; if that ever changed, we'd ask first. We keep your information while your account is open
        and delete it when you delete the account, apart from the short sign-up record above.
      </p>

      <h2>Keeping it safe</h2>
      <p>
        Everything travels over an encrypted connection, each coach's work is walled off from every other account, and
        only the few of us who need it to help you can see it. No system is perfect: if something ever went wrong
        with your information, we'd tell you promptly and say what we're doing about it.
      </p>

      <h2>Changes and questions</h2>
      <p>
        If this policy changes, we'll update the date at the top and tell signed-in coaches about anything important. For
        questions, <Contact />.
      </p>
    </LegalPage>
  );
}

export function Terms() {
  return (
    <LegalPage eyebrow="Terms of Use" title="The ground rules.">
      <h2>Using GridIronVault</h2>
      <ul>
        <li>Accounts are for coaches and staff, 18 and older. One account per person.</li>
        <li>
          If you add players' or families' details, you confirm you're allowed to, and you use them only to run your team.
        </li>
        <li>Keep your password and devices safe — you're responsible for what happens on your account.</li>
        <li>
          GridIronVault is growing fast: features may change, and things can break. Download a backup of anything you can't
          afford to lose.
        </li>
      </ul>

      <h2>Team texts</h2>
      <ul>
        <li>
          Parents, guardians and players can sign up on a team's link to get texts from that team's coaches, sent by
          GridIronVault: game and practice times, schedule changes, cancellations and reminders.
        </li>
        <li>Message frequency varies, usually 1 to 4 a week during the season. Message and data rates may apply.</li>
        <li>
          Reply <b>STOP</b> to any team text to cancel; you'll get one text confirming it. Reply <b>START</b> to sign up
          again, or <b>HELP</b> for help. Signing up is never a condition of joining a team.
        </li>
        <li>Carriers aren't liable for delayed or undelivered messages.</li>
        <li>Coaches may only use team texts for their own team's updates, never for advertising.</li>
      </ul>

      <h2>Your plays belong to you</h2>
      <p>
        You own the plays, playbooks, notes and files you create or upload. You let us store, display and process them only
        to run the service for you — for example to show them on your devices, print wristbands, or read a whiteboard photo.
        Nothing you make is shown to other coaches unless you share it. The site owner keeps a private archive copy of plays
        saved to accounts, as the Privacy page explains, and may purge it at any time.
      </p>

      <h2>Only upload what you have the right to use</h2>
      <p>
        Don't upload playbooks, images or video you don't own or have permission to use, and don't use GridIronVault for
        anything unlawful, abusive, or to get around its limits (for example, making extra accounts or overloading the
        service). We may remove content or close accounts that break these rules.
      </p>

      <h2>Copyright concerns</h2>
      <p>
        If you believe something on GridIronVault infringes your copyright, <Contact /> with: the work, where it appears on
        GridIronVault, your contact details, and a statement that you believe in good faith the use isn't authorised. We'll
        review it and take it down if it infringes.
      </p>

      <h2>Our part</h2>
      <p>
        GridIronVault and its design, code and starter content belong to us. Football concepts, formations and route names
        are common coaching language and free for everyone. GridIronVault is independent — not affiliated with any league or
        governing body.
      </p>

      <h2>No guarantees</h2>
      <p>
        The service is provided "as is." We work hard to keep your plays safe, but we can't promise it will always be
        available or error-free. To the extent the law allows, we aren't liable for lost data, lost games, or indirect
        damages, and our total liability is limited to what you paid us in the past 12 months.
      </p>

      <h2>Plans and billing</h2>
      <ul>
        <li>
          Sideline is free. Paid plans show their price and terms before you pay. Stripe handles payment, so card numbers
          never touch GridIronVault.
        </li>
        <li>
          Every price we show for a paid plan includes a service fee of 5% plus 30 cents, which helps cover the cost of taking
          payments. Checkout lists it on its own line, it is the same however you pay, and it renews with the plan. It is not a
          tax. The founding rate has no service fee.
        </li>
        <li>Prices do not include sales tax. Where sales tax applies, it is added at Checkout and shown before you pay.</li>
        <li>
          Prices and the service fee can change for new purchases. If you already pay for a plan, what you pay stays the same
          unless we email you at least 30 days before it changes. The founding rate stays $9 a month, plus any sales tax, for as
          long as the subscription stays active. If you cancel and come back later, current prices apply.
        </li>
        <li>
          Monthly and yearly plans renew until you cancel. Cancel any time from Your account; you keep the plan until the
          end of the period you paid for. A Season Pass is paid once and does not renew.
        </li>
        <li>
          Picking a plan during the free trial keeps the days left. A monthly or yearly plan takes your card at Checkout and
          first charges it when the trial ends (or two days after you pick it, if the trial ends sooner than that); cancel
          before then and nothing is charged. A Season Pass is paid at Checkout and its four months start when the trial ends.
        </li>
      </ul>

      <h2>Changes</h2>
      <p>
        We may update these terms; if a change matters, we'll tell signed-in coaches before it takes effect. Leaving is
        always free: delete your account any time.
      </p>

      <h2>Questions</h2>
      <p>
        <Contact />. See also our <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </LegalPage>
  );
}
