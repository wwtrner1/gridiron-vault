import { expect, test } from "@playwright/test";
import { onSideline, quiet, signIn } from "./helpers";

/**
 * Pricing: the plan switcher while billing is off, the account's refusal in
 * coach words, the founding rate while any of its 50 spots are left, and,
 * once billing is open, plan buttons that go to Stripe.
 */
test.beforeEach(async ({ context }) => quiet(context));

test("signed out, Sideline is the only plan the browser picks; a bigger one asks for a sign-in", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("note")).toContainText("Every new coach gets 14 days of Head Coach with every tool on, no card. After that you keep Sideline, free.");
  const cards = page.locator(".home-plan");
  expect(await cards.count()).toBeGreaterThan(2);

  await page.getByRole("button", { name: "Start on Sideline" }).click();
  await expect(page.getByText("Switched to Sideline. The extra drawing tools are locked now.")).toBeVisible();
  await page.reload();
  const sideline = cards.filter({ has: page.getByRole("heading", { name: "Sideline", exact: true }) });
  await expect(sideline.getByRole("button", { name: "Your current plan" })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("nextplay.tier.v1"))).toBe("free");

  await page.getByRole("button", { name: "Choose Head Coach" }).click();
  await expect(page).toHaveURL(/\/signin\?tab=up$/);
  expect(await page.evaluate(() => localStorage.getItem("nextplay.tier.v1"))).toBe("free");
});

test("signed out, pricing opens on four prices and the trial; yearly and the Season Pass are behind one closed row", async ({ page }) => {
  // No founding count (it didn't load): the founding rate stays off the page.
  await page.route("**/api/billing/founding", (route) => route.fulfill({ status: 503, json: { error: "down" } }));
  await page.goto("/pricing");
  await expect(page.locator(".home-plan")).toHaveCount(4);
  const trial = page.locator(".price-trial");
  await expect(trial).toContainText("Head Coach is yours for 14 days. Nothing is charged");
  await expect(trial.getByRole("link", { name: "Start your 14-day trial" })).toHaveAttribute("href", "/signin?tab=up");
  await expect(page.locator(".price-founding")).toHaveCount(0);

  // The other prices wait behind a row that starts closed.
  const more = page.locator("details[name='pricing-offers']");
  await expect(more).not.toHaveAttribute("open", "");
  await expect(page.locator(".price-offer").first()).toBeHidden();
  await more.locator("summary").click();
  await expect(page.locator(".price-offer h3")).toHaveText(["Season Pass", "Head Coach yearly", "Staff yearly", "Program yearly"]);
});

test("the founding rate shows its spots left while any are left, and a signed-in coach takes it through Checkout", async ({ page, context }) => {
  let left = 37;
  await context.route("**/api/billing/founding", (route) => route.fulfill({ json: { total: 50, left } }));
  await page.goto("/pricing");
  const strip = page.locator(".price-founding");
  await expect(strip).toContainText("the first 50 coaches on Head Coach pay $9 a month for life.");
  await expect(strip).toContainText("37 of 50 spots left.");
  // The Head Coach card shows the price Choose Head Coach charges while spots are left: $9, the regular price struck out.
  const headCoach = page.locator(".home-plan").filter({ has: page.getByRole("heading", { name: "Head Coach" }) });
  await expect(headCoach.locator(".home-plan-price b")).toHaveText("$9");
  await expect(headCoach.locator(".home-plan-price s")).toHaveText("$12.90");
  await expect(headCoach.locator(".home-plan-price small")).toContainText("a month for life + tax");
  // The founding rate carries no service fee; the plans beside it say what their price is made of.
  await expect(headCoach.locator(".price-fee")).toHaveCount(0);
  await expect(page.locator(".home-plan .price-fee")).toHaveText(["$29 plus a $1.75 service fee", "$79 plus a $4.25 service fee"]);
  await expect(headCoach.locator(".home-plan-price small")).toContainText("Founding rate: 37 of 50 spots left");
  // Signed out there's nothing to buy yet: the trial strip above carries the Create account button.
  await expect(strip.getByRole("button")).toHaveCount(0);
  await page.locator("details[name='pricing-offers'] summary").click();
  // While spots are left, $9 a month is the Head Coach deal: the yearly plan is hidden until they're gone.
  await expect(page.locator(".price-offer h3")).toHaveText(["Season Pass", "Staff yearly", "Program yearly", "Founding coaches"]);

  // Every spot taken: neither the strip nor the offer shows, the card is back to the regular price, service fee included, and Head Coach yearly is back.
  left = 0;
  await page.reload();
  await expect(page.locator(".home-plan")).toHaveCount(4);
  await expect(strip).toHaveCount(0);
  await expect(headCoach.locator(".home-plan-price b")).toHaveText("$12.90");
  await expect(headCoach.locator(".home-plan-price s")).toHaveCount(0);
  await expect(headCoach.locator(".price-fee")).toHaveText("$12 plus a $0.90 service fee");
  await page.locator("details[name='pricing-offers'] summary").click();
  await expect(page.locator(".price-offer h3")).toHaveText(["Season Pass", "Head Coach yearly", "Staff yearly", "Program yearly"]);

  // A coach on Sideline with billing open takes a spot through Checkout.
  left = 12;
  const offers: string[] = [];
  await onSideline(context);
  await signIn(context, async (route, path, method) => {
    if (path === "me" && method === "GET") {
      await route.fulfill({ json: { user: { id: "u1", email: "coach@example.com", name: "Coach" }, plan: "free", billing: true } });
      return true;
    }
    if (path === "billing/founding") {
      await route.fulfill({ json: { total: 50, left } });
      return true;
    }
    if (path === "billing/checkout" && method === "POST") {
      offers.push((JSON.parse(route.request().postData() ?? "{}") as { offer: string }).offer);
      await route.fulfill({ json: { url: "/account?billing=checkout-mock" } });
      return true;
    }
  });
  await page.goto("/pricing");
  await expect(page.locator(".price-trial")).toHaveCount(0);
  await expect(strip).toContainText("12 of 50 spots left.");
  await strip.getByRole("button", { name: "Take the founding rate" }).click();
  await expect(page).toHaveURL(/\/account\?billing=checkout-mock/);
  expect(offers).toEqual(["founding"]);

  // Choose Head Coach is the founding rate too while spots are left, so nobody pays the regular price by mistake.
  await page.goto("/pricing");
  await expect(strip).toContainText("12 of 50 spots left.");
  await page.getByRole("button", { name: "Choose Head Coach" }).click();
  await expect(page).toHaveURL(/\/account\?billing=checkout-mock/);
  expect(offers).toEqual(["founding", "founding"]);

  // Every spot taken: Choose Head Coach is the regular monthly price again.
  left = 0;
  await page.goto("/pricing");
  await expect(page.locator(".home-plan")).toHaveCount(4);
  await expect(strip).toHaveCount(0);
  await page.getByRole("button", { name: "Choose Head Coach" }).click();
  await expect(page).toHaveURL(/\/account\?billing=checkout-mock/);
  expect(offers).toEqual(["founding", "founding", "solo_month"]);
});

test("signed in, the account keeps the plan, and its refusal shows in coach words", async ({ page, context }) => {
  const sent: string[] = [];
  await onSideline(context);
  await signIn(context, async (route, path, method) => {
    if (path === "me" && method === "GET") {
      await route.fulfill({ json: { user: { id: "u1", email: "coach@example.com", name: "Coach" }, plan: "free" } });
      return true;
    }
    if (path === "me/plan" && method === "PUT") {
      const { plan } = JSON.parse(route.request().postData() ?? "{}") as { plan: string };
      sent.push(plan);
      if (plan === "crew") {
        await route.fulfill({ status: 403, json: { error: "Staff plans open with billing. Until then, Head Coach has every tool." } });
      } else {
        await route.fulfill({ json: { plan } });
      }
      return true;
    }
  });
  await page.goto("/pricing");
  await page.getByRole("button", { name: "Choose Head Coach" }).click();
  await expect(page.getByText("Switched to Head Coach. Every tool is unlocked.")).toBeVisible();
  await expect.poll(() => sent).toEqual(["solo"]);

  await page.getByRole("button", { name: "Choose Staff" }).click();
  await expect(page.getByText("Staff plans open with billing. Until then, Head Coach has every tool.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose Staff" })).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem("nextplay.tier.v1"))).toBe("solo");
});

test("with billing open, a plan button goes to Stripe Checkout and the offers show their buttons", async ({ page, context }) => {
  const offers: string[] = [];
  await onSideline(context);
  await signIn(context, async (route, path, method) => {
    if (path === "me" && method === "GET") {
      await route.fulfill({ json: { user: { id: "u1", email: "coach@example.com", name: "Coach" }, plan: "free", billing: true } });
      return true;
    }
    if (path === "billing/checkout" && method === "POST") {
      offers.push((JSON.parse(route.request().postData() ?? "{}") as { offer: string }).offer);
      await route.fulfill({ json: { url: "/account?billing=checkout-mock" } });
      return true;
    }
  });
  await page.goto("/pricing");
  await page.locator("details[name='pricing-offers'] summary").click();
  await expect(page.getByRole("button", { name: "Buy the Season Pass" })).toBeVisible();
  // Prices are tax-exclusive: every paid price says "+ tax", Sideline ($0) doesn't, and the note says where tax comes in.
  const headCoach = page.locator(".home-plan").filter({ has: page.getByRole("heading", { name: "Head Coach" }) });
  await expect(headCoach.locator(".home-plan-price small")).toHaveText("per month + tax");
  const sideline = page.locator(".home-plan").filter({ has: page.getByRole("heading", { name: "Sideline" }) });
  await expect(sideline.locator(".home-plan-price small")).not.toContainText("tax");
  await expect(page.locator(".price-offer").filter({ hasText: "Season Pass" }).locator("small")).toHaveText("for 4 months + tax");
  await expect(page.getByRole("note")).toContainText("include a service fee that helps cover the cost of taking payments; the founding rate has none. Sales tax is added at checkout");
  await page.getByRole("button", { name: "Choose Head Coach" }).click();
  await expect(page).toHaveURL(/\/account\?billing=checkout-mock/);
  expect(offers).toEqual(["solo_month"]);
});

test("on the trial with billing open, the note says the first charge waits for the trial to end", async ({ page, context }) => {
  const ends = new Date(Date.now() + 5 * 86_400_000).toISOString();
  await onSideline(context);
  await signIn(context, async (route, path, method) => {
    if (path === "me" && method === "GET") {
      await route.fulfill({ json: { user: { id: "u1", email: "coach@example.com", name: "Coach" }, plan: "trial", trialEndsAt: ends, billing: true } });
      return true;
    }
  });
  await page.goto("/pricing");
  const note = page.getByRole("note");
  await expect(note).toContainText("You are on the Head Coach trial until");
  await expect(note).toContainText("Pick a plan now and keep every trial day");
  // Five days out, the first charge is the trial's own last day, in the coach's time zone.
  const day = await page.evaluate((iso) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }), ends);
  await expect(note.locator("[data-first-charge]")).toHaveText(day);
});
