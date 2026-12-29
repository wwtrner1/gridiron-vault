import { expect, test, type Page } from "@playwright/test";
import { errorsOf, openPanel, quiet, seedReady, workspace } from "./helpers";

/**
 * The Opponent front panel beyond the stock looks (those are in
 * rules-check.spec.ts): the looks it offers follow the game the play is drawn
 * for (11-man, 7-on-7 or 5-on-5) whatever rule set the coach has picked,
 * a flag look chip pressed again takes the look off,
 * one of the coach's own plays picked under "Or one of your defenses" fades
 * under the play, Take it off clears the box, and none of it is saved into
 * the play (its players stay the same after Save).
 */
test.beforeEach(async ({ context }) => {
  await quiet(context);
  await context.addInitScript(() => localStorage.setItem("grid1ronvault.tips.v1", JSON.stringify({ off: true, shown: {} })));
});

test("a flag look toggles off, a saved play goes under the play, Take it off clears it, nothing is saved", async ({ page }) => {
  const errors = errorsOf(page);
  await seedReady(page);
  await page.getByRole("button", { name: "Open 17 · Stick in the designer" }).click();
  await page.locator(".stage-frame svg").first().waitFor();
  const front = await openPanel(page, "Opponent front");
  const overlay = page.locator('.stage-frame svg g[opacity="0.36"]');
  const save = page.locator('[data-tour="dz-save"]');
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const nodeCount = async () => (await workspace(page)).plays!.find((p) => p.id === id)!.scene.nodes.length;
  const before = await nodeCount();

  // A look chip is a switch: once on, pressing it again takes the look off.
  const look = front.getByRole("button", { name: "1 rush · Man", exact: true });
  await look.click();
  await expect(look).toHaveAttribute("aria-pressed", "true");
  await expect(overlay).toHaveCount(1);
  await look.click();
  await expect(look).toHaveAttribute("aria-pressed", "false");
  await expect(overlay).toHaveCount(0);
  await expect(front.locator(".hint")).toContainText("Pick a look to see the play against it.");

  // One of the coach's own plays goes under this one; the look chips let go of it.
  const mine = front.getByLabel("Or one of your defenses");
  await expect(mine.locator("option").first()).toHaveText("Pick a saved play");
  await mine.selectOption({ label: "03 · Mesh" });
  await expect(front.locator(".hint")).toContainText("Showing 03 · Mesh faded under the play.");
  await expect(overlay).toHaveCount(1);
  await expect(front.locator(".panel-count")).toHaveText("03 · Mesh");
  await expect(look).toHaveAttribute("aria-pressed", "false");

  // Saving keeps the play as it was: the overlay never goes into it.
  await save.click();
  await expect(save).toContainText("Saved");
  expect(await nodeCount()).toBe(before);

  // Take it off, then a look chip takes over again.
  await front.getByRole("button", { name: "Take it off" }).click();
  await expect(overlay).toHaveCount(0);
  await expect(mine).toHaveValue("");
  await front.getByRole("button", { name: "1 rush · Cover 2", exact: true }).click();
  await expect(front.locator(".hint")).toContainText("Showing 1 rush · Cover 2 faded under the play.");
  await expect(overlay).toHaveCount(1);
  expect(await nodeCount()).toBe(before);
  expect(errors).toEqual([]);
});

/** A new play set up with this personnel, the coach's rule set left at its default (NFL FLAG). */
async function newPlay(page: Page, personnel: string) {
  await page.goto("/build");
  const setup = page.getByRole("dialog", { name: "New play" });
  await expect(setup).toBeVisible();
  await setup.getByPlaceholder("Trips Right Smash").fill("Looks check");
  await setup.locator('label.field:has(span:text-is("Personnel")) select').selectOption(personnel);
  await setup.getByRole("button", { name: "Open the field" }).click();
  await expect(setup).toBeHidden();
  await page.locator(".stage-frame svg").first().waitFor();
}

test("an 11-man play is offered fronts and coverages, not the 5-on-5 flag looks, with the rule set left alone", async ({ page }) => {
  const errors = errorsOf(page);
  await newPlay(page, "11 personnel");
  await expect(page.locator(".stage-frame svg g[data-kind=player]")).toHaveCount(11);
  const front = await openPanel(page, "Opponent front");
  const overlay = page.locator('.stage-frame svg g[opacity="0.36"]');

  // No Tackle 11 pick was needed: the play says it is 11-man.
  await expect(front.locator(".hint")).toContainText("Looks for 11-man. Pick a front and coverage");
  await expect(front.getByLabel("Front")).toBeVisible();
  await expect(front.getByLabel("Coverage")).toBeVisible();
  await expect(front.getByRole("group", { name: "Flag defense looks" })).toHaveCount(0);
  await expect(front.getByRole("group", { name: "7-on-7 defense looks" })).toHaveCount(0);

  await front.getByLabel("Coverage").selectOption("Cover 2");
  await expect(front.locator(".hint")).toContainText("Showing 4-3 Cover 2 faded under the play.");
  await expect(overlay).toHaveCount(1);
  // Seven in the box and four deep: eleven defenders went under the play.
  await expect(overlay.locator("g[data-kind=player]")).toHaveCount(11);

  // The coach's rule set is untouched by any of it.
  const rules = await page.evaluate(() => localStorage.getItem("grid1ronvault.rules.v1"));
  expect(rules === null || JSON.parse(rules).set === "nfl-flag").toBe(true);
  expect(errors).toEqual([]);
});

test("a 7-on-7 play is offered seven-man coverages, and a look toggles off", async ({ page }) => {
  const errors = errorsOf(page);
  await newPlay(page, "7v7 offense");
  await expect(page.locator(".stage-frame svg g[data-kind=player]")).toHaveCount(7);
  const front = await openPanel(page, "Opponent front");
  const overlay = page.locator('.stage-frame svg g[opacity="0.36"]');

  await expect(front.locator(".hint")).toContainText("Looks for 7-on-7. Pick a coverage");
  const looks = front.getByRole("group", { name: "7-on-7 defense looks" });
  await expect(looks.getByRole("button")).toHaveText(["Cover 1", "Cover 2", "Cover 3", "Cover 0 (all man)"]);
  await expect(front.getByRole("group", { name: "Flag defense looks" })).toHaveCount(0);
  await expect(front.getByLabel("Front")).toHaveCount(0);

  const man = looks.getByRole("button", { name: "Cover 0 (all man)", exact: true });
  await man.click();
  await expect(man).toHaveAttribute("aria-pressed", "true");
  await expect(front.locator(".hint")).toContainText("Showing Cover 0 (all man) faded under the play.");
  await expect(overlay).toHaveCount(1);
  await expect(overlay.locator("g[data-kind=player]")).toHaveCount(7);
  await man.click();
  await expect(man).toHaveAttribute("aria-pressed", "false");
  await expect(overlay).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a 5-on-5 play keeps the flag looks", async ({ page }) => {
  const errors = errorsOf(page);
  await newPlay(page, "5-on-5 offense");
  const front = await openPanel(page, "Opponent front");
  await expect(front.locator(".hint")).toContainText("Looks for 5-on-5. Pick a look");
  await expect(front.getByRole("group", { name: "Flag defense looks" }).getByRole("button")).toHaveCount(3);
  await expect(front.getByLabel("Front")).toHaveCount(0);
  expect(errors).toEqual([]);
});
