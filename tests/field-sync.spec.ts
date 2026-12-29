import { expect, test, type Page } from "@playwright/test";
import { designerMenu, errorsOf, quiet, signIn } from "./helpers";

/**
 * Field controls follow the coach's account (Wes 2026-11-13: saved settings belong to the account, never to one
 * browser): the account's settings are laid over this browser's on sign-in without being sent back, a change goes up
 * on the team brand, an account that has none takes this browser's, a browser that couldn't read the account never
 * writes over it, and another coach's settings are never shown to or sent for the next coach.
 */
test.beforeEach(async ({ context }) => {
  await quiet(context);
  // A blank field straight away (no New play setup question).
  await context.addInitScript(() => localStorage.setItem("grid1ronvault.newplay.v1", JSON.stringify({ ask: false })));
});

type Field = { grid: number; snapRadius: number; hashes: string; contrast: string; losLabel: boolean; snapPlayers: boolean; rules: { on: boolean; rush: number; noRun: number; set: string } };
type Brand = { name: string; logo: null; primary: string; secondary: string; logoOnField: boolean; endZones: boolean; prints: boolean; updatedAt: string; field?: Field };

const PLAIN = { name: "", logo: null, primary: "#0B1524", secondary: "#16C8E8", logoOnField: true, endZones: true, prints: true } as const;
const ACCOUNT_FIELD: Field = { grid: 20, snapRadius: 44, hashes: "pro", contrast: "high", losLabel: false, snapPlayers: false, rules: { on: true, rush: 10, noRun: 0, set: "rush-only" } };
const LOCAL_FIELD = { grid: 10, snapRadius: 26, hashes: "college", contrast: "soft", losLabel: true, snapPlayers: true };

/** The Designer on a blank field. */
async function openDesigner(page: Page) {
  await page.goto("/build");
  await page.locator(".stage-frame svg").first().waitFor();
}

async function openFieldControls(page: Page) {
  await (await designerMenu(page, "field")).getByRole("button", { name: "Field controls: grid, hashes, rule lines" }).click();
  const dialog = page.getByRole("dialog", { name: "Field controls" });
  await expect(dialog).toBeVisible();
  return dialog;
}

const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), key);

test("the account's Field controls are laid over this browser's on sign-in, and changing one goes back up on the account", async ({ page, context }) => {
  const errors = errorsOf(page);
  const puts: { brand: Brand }[] = [];
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "GET") {
      void route.fulfill({ json: { brand: { ...PLAIN, updatedAt: "2026-12-01T00:00:00.000Z", field: ACCOUNT_FIELD } } });
      return true;
    }
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // The account's picks are what the panel shows and what the browser now keeps.
  const dialog = await openFieldControls(page);
  const checked = (name: string) => dialog.getByRole("radiogroup", { name }).getByRole("radio", { checked: true });
  await expect(checked("Hash marks")).toHaveText("Pro");
  await expect(checked("Yard lines")).toHaveText("High");
  await expect(dialog.getByLabel("Snap lines to players")).not.toBeChecked();
  await expect(dialog.getByLabel("Show the LOS tag beside the field")).not.toBeChecked();
  await expect(dialog.getByLabel("Show the rush line and no-run zone")).toBeChecked();
  await expect(dialog.getByLabel("Rush line (yds)")).toHaveValue("10");
  expect(await stored(page, "grid1ronvault.field.v1")).toMatchObject({ grid: 20, hashes: "pro", contrast: "high", losLabel: false, snapPlayers: false });
  expect(await stored(page, "grid1ronvault.rules.v1")).toMatchObject({ on: true, rush: 10, noRun: 0, set: "rush-only" });

  // Taking the account's copy is not a change: nothing goes back up on its own.
  await page.waitForTimeout(2200);
  expect(puts).toHaveLength(0);

  // A pick made here goes up with the rest of the settings, rule lines included.
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "None" }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].brand.field).toEqual({ ...ACCOUNT_FIELD, hashes: "none" });
  expect(puts[0].brand.name).toBe("");

  // So does a rule preset, and pressing a pick again at the value it has sends nothing.
  await dialog.getByRole("button", { name: "Tackle 11" }).click();
  await expect.poll(() => puts.length).toBe(2);
  expect(puts[1].brand.field?.rules).toMatchObject({ on: true, set: "tackle-11" });
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "None" }).click();
  await page.waitForTimeout(2200);
  expect(puts).toHaveLength(2);

  // The Snap button on the drawing bar is the same setting as the panel's.
  await dialog.getByLabel("Snap lines to players").check();
  await expect.poll(() => puts.length).toBe(3);
  expect(puts[2].brand.field?.snapPlayers).toBe(true);
  expect(errors).toEqual([]);
});

test("an account with no Field controls yet takes the ones this browser has been using", async ({ page, context }) => {
  const errors = errorsOf(page);
  const puts: { brand: Brand }[] = [];
  await context.addInitScript((local) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("grid1ronvault.field.v1", JSON.stringify(local));
    localStorage.setItem("grid1ronvault.rules.v1", JSON.stringify({ on: true, rush: 8, noRun: 3, set: "nfl-flag" }));
  }, LOCAL_FIELD);
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // Nothing is lost on the way: the browser's picks stay on the field...
  const dialog = await openFieldControls(page);
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("College");
  // ...and the account is given them, with the plain team look beside them.
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].brand.field).toEqual({ ...LOCAL_FIELD, rules: { on: true, rush: 8, noRun: 3, set: "nfl-flag" } });
  expect(puts[0].brand.name).toBe("");
  expect(errors).toEqual([]);
});

test("a browser that can't read the account never writes its Field controls over it", async ({ page, context }) => {
  const errors = errorsOf(page);
  let signal = false;
  const puts: { brand: Brand }[] = [];
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "GET") {
      if (!signal) {
        void route.abort("internetdisconnected");
      } else {
        void route.fulfill({ json: { brand: { ...PLAIN, name: "Mustangs", updatedAt: "2026-12-01T00:00:00.000Z", field: ACCOUNT_FIELD } } });
      }
      return true;
    }
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // With no signal the coach still changes a pick, and it takes effect here...
  const dialog = await openFieldControls(page);
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "None" }).click();
  expect((await stored(page, "grid1ronvault.field.v1")).hashes).toBe("none");
  // ...but nothing goes up over an account whose brand was never read (it could hold the team's logo and name), and
  // the brand in this browser is not stamped newer by it either.
  await page.waitForTimeout(2500);
  expect(puts).toHaveLength(0);
  expect((await stored(page, "grid1ronvault.brand.v1")).updatedAt ?? "").toBe("");

  // The signal is back: the account is read first, and its copy (the newer one, with its own settings) is what shows.
  signal = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("Pro");
  await expect(dialog.getByRole("radiogroup", { name: "Yard lines" }).getByRole("radio", { checked: true })).toHaveText("High");
  await expect(dialog.getByLabel("Rush line (yds)")).toHaveValue("10");
  expect(errors).toEqual([]);
});

test("another coach's Field controls left in this browser are never shown to, or sent for, the next coach", async ({ page, context }) => {
  const errors = errorsOf(page);
  const puts: { brand: Brand }[] = [];
  await context.addInitScript((local) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("grid1ronvault.field.v1", JSON.stringify(local));
    localStorage.setItem("grid1ronvault.rules.v1", JSON.stringify({ on: true, rush: 8, noRun: 3, set: "rush-only" }));
    localStorage.setItem(
      "grid1ronvault.brand.v1",
      JSON.stringify({ name: "Sharks", logo: null, primary: "#008E97", secondary: "#FC4C02", logoOnField: true, endZones: true, prints: true, updatedAt: "2099-01-01T00:00:00.000Z", field: { ...local, rules: { on: true, rush: 8, noRun: 3, set: "rush-only" } } }),
    );
    localStorage.setItem("grid1ronvault.brand.owner.v1", "someone-else");
  }, LOCAL_FIELD);
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // This coach starts from the defaults, and nothing of the other coach's goes to this coach's account.
  const dialog = await openFieldControls(page);
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("High school");
  await expect(dialog.getByRole("radiogroup", { name: "Yard lines" }).getByRole("radio", { checked: true })).toHaveText("Standard");
  await expect(dialog.getByLabel("Show the rush line and no-run zone")).not.toBeChecked();
  expect(await stored(page, "grid1ronvault.rules.v1")).toMatchObject({ on: false, set: "nfl-flag" });
  await page.waitForTimeout(2200);
  expect(puts).toHaveLength(0);

  // This coach's own pick still goes up, without the other coach's team look.
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "Pro" }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].brand.name).toBe("");
  expect(puts[0].brand.field?.hashes).toBe("pro");
  expect(errors).toEqual([]);
});

test("signed out, Field controls stay in this browser and are put back to the defaults once a signed-in coach's browser is signed out", async ({ page, context }) => {
  const errors = errorsOf(page);
  await context.addInitScript((local) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("grid1ronvault.field.v1", JSON.stringify(local));
    localStorage.setItem(
      "grid1ronvault.brand.v1",
      JSON.stringify({ name: "Sharks", logo: null, primary: "#008E97", secondary: "#FC4C02", logoOnField: true, endZones: true, prints: true, updatedAt: "2099-01-01T00:00:00.000Z", field: { ...local, rules: { on: false, rush: 7, noRun: 5, set: "nfl-flag" } } }),
    );
    // This browser last held a signed-in coach's settings: signing out puts the plain look and defaults back.
    localStorage.setItem("grid1ronvault.brand.owner.v1", "u1");
  }, LOCAL_FIELD);
  await openDesigner(page);
  const dialog = await openFieldControls(page);
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("High school");
  await expect(dialog.getByRole("radiogroup", { name: "Snap to grid" }).getByRole("radio", { checked: true })).toHaveText("Off");
  expect(await page.evaluate(() => localStorage.getItem("grid1ronvault.brand.owner.v1"))).toBeNull();

  // With no account to follow, a pick is simply kept in this browser, and the brand is left unstamped.
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "Pro" }).click();
  expect((await stored(page, "grid1ronvault.field.v1")).hashes).toBe("pro");
  expect((await stored(page, "grid1ronvault.brand.v1")).updatedAt ?? "").toBe("");
  await page.reload();
  await page.locator(".stage-frame svg").first().waitFor();
  const again = await openFieldControls(page);
  await expect(again.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("Pro");
  expect(errors).toEqual([]);
});

test("a Field control changed before the account has been read waits, and the account's other settings survive it", async ({ page, context }) => {
  const errors = errorsOf(page);
  const puts: { brand: Brand & { runPace?: string; filmTips?: boolean } }[] = [];
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "GET") {
      // A slow answer from the account, carrying settings that are not about the team look.
      void held.then(() => route.fulfill({ json: { brand: { ...PLAIN, updatedAt: "2026-12-01T00:00:00.000Z", runPace: "college", filmTips: false } } }));
      return true;
    }
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // The coach changes a pick while the account is still being read: it takes effect here and waits.
  const dialog = await openFieldControls(page);
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "Pro" }).click();
  expect((await stored(page, "grid1ronvault.field.v1")).hashes).toBe("pro");
  await page.waitForTimeout(2200);
  expect(puts).toHaveLength(0);
  expect((await stored(page, "grid1ronvault.brand.v1")).updatedAt ?? "").toBe("");

  // The account answers: its own settings are kept, and the waiting pick goes up on top of them.
  release();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].brand.runPace).toBe("college");
  expect(puts[0].brand.filmTips).toBe(false);
  expect(puts[0].brand.field?.hashes).toBe("pro");
  expect(errors).toEqual([]);
});

test("a browser that was carrying the account's Field controls keeps a change made with no signal, and sends it over the account's brand when the signal returns", async ({ page, context }) => {
  const errors = errorsOf(page);
  let signal = false;
  const puts: { brand: Brand }[] = [];
  await context.addInitScript((local) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const field = { ...local, rules: { on: false, rush: 7, noRun: 5, set: "nfl-flag" } };
    localStorage.setItem("grid1ronvault.field.v1", JSON.stringify(local));
    localStorage.setItem("grid1ronvault.rules.v1", JSON.stringify(field.rules));
    // This browser has synced before: its brand is plain, a month old, and carries the account's Field controls of then.
    localStorage.setItem("grid1ronvault.brand.v1", JSON.stringify({ name: "", logo: null, primary: "#0B1524", secondary: "#16C8E8", logoOnField: true, endZones: true, prints: true, updatedAt: "2026-11-01T00:00:00.000Z", field }));
    localStorage.setItem("grid1ronvault.brand.owner.v1", "u1");
  }, LOCAL_FIELD);
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "GET") {
      if (!signal) void route.fulfill({ status: 500, json: { error: "Try again in a moment." } });
      else void route.fulfill({ json: { brand: { ...PLAIN, name: "Mustangs", updatedAt: "2026-12-01T00:00:00.000Z", field: ACCOUNT_FIELD } } });
      return true;
    }
    if (path === "brand" && method === "PUT") {
      const body = route.request().postDataJSON() as { brand: Brand };
      puts.push(body);
      void route.fulfill({ json: body });
      return true;
    }
  });
  await openDesigner(page);

  // The account can't be read; a pick still works here and the brand is not stamped newer by it.
  const dialog = await openFieldControls(page);
  await dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { name: "Pro" }).click();
  await page.waitForTimeout(2200);
  expect(puts).toHaveLength(0);
  expect((await stored(page, "grid1ronvault.brand.v1")).updatedAt).toBe("2026-11-01T00:00:00.000Z");

  // Back on the air: the account's brand (team name and all) is read, and the pick made here is the newer word.
  signal = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].brand.name).toBe("Mustangs");
  expect(puts[0].brand.field?.hashes).toBe("pro");
  expect(puts[0].brand.field?.contrast).toBe("soft");
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("Pro");
  expect(errors).toEqual([]);
});

test("a read of the account that fails is tried again by itself, and the account's Field controls then arrive", async ({ page, context }) => {
  const errors = errorsOf(page);
  let reads = 0;
  await signIn(context, (route, path, method) => {
    if (path === "brand" && method === "GET") {
      reads += 1;
      if (reads === 1) void route.fulfill({ status: 500, json: { error: "Try again in a moment." } });
      else void route.fulfill({ json: { brand: { ...PLAIN, updatedAt: "2026-12-01T00:00:00.000Z", field: ACCOUNT_FIELD } } });
      return true;
    }
  });
  await openDesigner(page);
  const dialog = await openFieldControls(page);
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("High school");
  // No signal event, no reload: the second read is the app's own.
  await expect(dialog.getByRole("radiogroup", { name: "Hash marks" }).getByRole("radio", { checked: true })).toHaveText("Pro", { timeout: 9000 });
  expect(reads).toBe(2);
  expect(errors).toEqual([]);
});
