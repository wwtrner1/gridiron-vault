import { expect, test } from "@playwright/test";
import { errorsOf, quiet, seedReady, workspace } from "./helpers";

/**
 * Starters: the page opens on the 11-man offense (game chips: 11-man, 5-on-5
 * flag, All games), the play type chips and the formation select narrow the
 * grid and follow the game, a preview carries the starter intel (Why it
 * works, Best against from the Coverage check or the hand-written line, Who
 * does what), a `?game=` link opens one game until a chip is pressed, and a
 * card's Copy to a playbook files one play in an existing playbook.
 */
test.beforeEach(async ({ context }) => quiet(context));

test("Starters filter by type and formation, preview the intel, and copy one play into a playbook", async ({ page }) => {
  const errors = errorsOf(page);
  await seedReady(page);
  await page.goto("/starters");
  const cards = page.locator(".play-card");
  const names = cards.locator("h3");
  await cards.first().waitFor();

  // The 11-man offense comes first: its 50 plays, its own type chips and its 23 formations.
  const games = page.getByRole("group", { name: "Filter by game" });
  const types = page.getByRole("group", { name: "Filter by play type" });
  const formation = page.getByRole("combobox", { name: "Formation" });
  await expect(games.getByRole("button")).toHaveText(["11-man", "5-on-5 flag", "All games"]);
  await expect(games.locator("button[aria-pressed=true]")).toHaveText("11-man");
  await expect(cards).toHaveCount(50);
  await expect(page.locator(".filter-count")).toHaveText("50 shown");
  await expect(names.first()).toHaveText("Dallas Pro Iso");
  await expect(types.getByRole("button")).toHaveText(["Everything", "Pass", "Run"]);
  await expect(formation.locator("option")).toHaveCount(24);
  await types.getByRole("button", { name: "Run" }).click();
  await expect(cards).toHaveCount(22);
  await formation.selectOption("Dallas Pro");
  await expect(names).toHaveText(["Dallas Pro Iso", "Dallas Pro Power O", "Dallas Pro Toss Sweep"]);
  await types.getByRole("button", { name: "Everything" }).click();
  await expect(names).toHaveText(["Dallas Pro Iso", "Dallas Pro Power O", "Dallas Pro Toss Sweep", "Dallas Pro Play-Action Post"]);
  await formation.selectOption("All formations");
  await expect(cards).toHaveCount(50);

  // An 11-man run's preview: the hand-written lines and a job for all eleven.
  await cards.filter({ hasText: "Dallas Pro Iso" }).first().getByRole("button", { name: "Preview Dallas Pro Iso" }).click();
  const iso = page.getByRole("dialog", { name: "Dallas Pro Iso" }).locator(".starter-intel");
  await expect(iso.locator("h4")).toHaveText(["Why it works", "Best against", "Who does what"]);
  await expect(iso).toContainText("the tailback hits the hole behind a lead blocker with only the safety left to beat.");
  await expect(iso).toContainText("Even fronts with a backer sitting over the B gap");
  await expect(iso.locator(".pill")).toHaveCount(0);
  await expect(iso.locator("li")).toHaveCount(11);
  await expect(iso.locator("li")).toContainText(["Q takes the snap.", "F leads through the hole and blocks the first backer."]);
  await page.keyboard.press("Escape");

  // An 11-man pass's preview reads the Coverage check's 11-man looks.
  await cards.filter({ hasText: "Spread Curl Flat" }).first().getByRole("button", { name: "Preview Spread Curl Flat" }).click();
  const curl = page.getByRole("dialog", { name: "Spread Curl Flat" }).locator(".starter-intel");
  await expect(curl).toContainText("One defender can't cover the curl and the flat at once.");
  await expect(curl.locator(".pill").first()).toHaveText(/Cover \d/);
  await expect(curl.locator(".hint")).toContainText("From the Coverage check: the play run against every 11-man look.");
  await expect(curl.locator("li").first()).toHaveText("Q takes the snap and looks for Z first.");
  await page.keyboard.press("Escape");

  // A search that only the other game answers says so and offers every game.
  const search = page.getByRole("textbox", { name: "Search starter plays" });
  await search.fill("bunch — rub");
  await expect(page.getByRole("heading", { name: "No 11-man starter matches that" })).toBeVisible();
  await expect(page.locator(".empty")).toContainText("1 play in the other game does.");
  await page.getByRole("button", { name: "Search every game" }).click();
  await expect(games.locator("button[aria-pressed=true]")).toHaveText("All games");
  await expect(names).toHaveText(["Bunch — Rub"]);
  await search.fill("");
  await expect(cards).toHaveCount(106);
  await expect(names.first()).toHaveText("Dallas Pro Iso");

  // The flag set: the play type chips.
  await games.getByRole("button", { name: "5-on-5 flag" }).click();
  await expect(cards).toHaveCount(56);
  await expect(types.getByRole("button")).toHaveText(["Everything", "Pass", "Run", "Defense", "Teaching"]);
  await expect(types.locator("button[aria-pressed=true]")).toHaveText("Everything");
  await types.getByRole("button", { name: "Run" }).click();
  await expect(cards).toHaveCount(14);
  await expect(names.first()).toHaveText("I Formation — Base");
  await types.getByRole("button", { name: "Defense" }).click();
  await expect(cards).toHaveCount(5);
  await expect(names.first()).toHaveText("Man Free");
  await types.getByRole("button", { name: "Teaching" }).click();
  await expect(names).toHaveText(["Route Tree 0–5", "Route Tree 6–9"]);
  await types.getByRole("button", { name: "Everything" }).click();
  await expect(cards).toHaveCount(56);

  // The formation select, on its own and with a type.
  await expect(formation.locator("option")).toHaveCount(14);
  await formation.selectOption("Bunch");
  await expect(names).toHaveText(["Bunch — Base", "Bunch — Triangle", "Bunch — Rub", "Bunch — Return"]);
  await types.getByRole("button", { name: "Run" }).click();
  await expect(cards).toHaveCount(0);
  await types.getByRole("button", { name: "Everything" }).click();
  await formation.selectOption("All formations");
  await expect(cards).toHaveCount(56);

  // A pass play's preview: why it works, what it beats from the Coverage check, and every player's job.
  const mesh = cards.filter({ hasText: "Spread — Mesh" }).first();
  await mesh.getByRole("button", { name: "Preview Spread — Mesh" }).click();
  const preview = page.getByRole("dialog", { name: "Spread — Mesh" });
  const intel = preview.locator(".starter-intel");
  await expect(intel.locator("h4")).toHaveText(["Why it works", "Best against", "Who does what"]);
  await expect(intel).toContainText("Crossing receivers run defenders into each other. Man coverage gets picked off, and zone has to pass two men at once.");
  const beats = intel.locator(".pill");
  expect(await beats.count()).toBeGreaterThan(0);
  for (const look of await beats.allTextContents()) expect(look).toMatch(/Cover \d|Man|rush/i);
  await expect(intel.locator(".hint")).toHaveText("From the Coverage check: the play run against every 7v7 look. A teaching model, not a promise.");
  const jobs = intel.locator("li");
  await expect(jobs).toHaveCount(5);
  await expect(jobs.first()).toHaveText("Q takes the snap.");
  await expect(jobs.nth(1)).toHaveText("X runs straight upfield, about 17 yards.");
  await expect(preview.getByRole("button", { name: "Copy to Vault" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Copy to a playbook" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Open in designer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();

  // A run play's preview reads its hand-written line instead of the Coverage check.
  const toss = cards.filter({ hasText: "Double Back — Toss Sweep" }).first();
  await toss.getByRole("button", { name: "Preview Double Back — Toss Sweep" }).click();
  const tossIntel = page.getByRole("dialog", { name: "Double Back — Toss Sweep" }).locator(".starter-intel");
  await expect(tossIntel).toContainText("The ball gets outside immediately, with a lead blocker in front before the defense can pursue.");
  await expect(tossIntel).toContainText("Defenses crowding the middle.");
  await expect(tossIntel.locator(".pill")).toHaveCount(0);
  await expect(tossIntel.locator("li")).toContainText(["Q takes the snap.", "Z blocks.", "H blocks."]);
  await page.keyboard.press("Escape");

  // Copy to a playbook from the card: one play into the seeded playbook.
  await mesh.getByRole("button", { name: "Copy Spread — Mesh to a playbook" }).click();
  const adder = page.getByRole("dialog", { name: "Add to a playbook" });
  await expect(adder.getByRole("button", { name: "Create and add 1 play" })).toBeVisible();
  const book = adder.getByRole("button", { name: /Ready-to-Go 5v5 Playbook/ });
  await expect(book).toContainText("24 plays");
  await book.click();
  await expect(page.locator(".toast").last()).toContainText("1 play added to Ready-to-Go 5v5 Playbook.");
  const ws = await workspace(page);
  const copy = ws.plays!.find((p) => p.name === "Spread — Mesh")!;
  expect(copy).toBeTruthy();
  const filed = (ws.playbooks as unknown as { name: string; playIds: string[] }[]).find((b) => b.name === "Ready-to-Go 5v5 Playbook")!;
  expect(filed.playIds).toHaveLength(25);
  expect(filed.playIds).toContain(copy.id);
  expect(errors).toEqual([]);
});

test("a link can open Starters on one game, and it holds until a game chip is pressed", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/starters?game=5v5");
  const cards = page.locator(".play-card");
  const games = page.getByRole("group", { name: "Filter by game" });
  await expect(games.locator("button[aria-pressed=true]")).toHaveText("5-on-5 flag");
  await expect(cards).toHaveCount(56);
  await expect(cards.locator("h3").first()).toHaveText("Route Tree 0–5");

  // A chip takes over and the address lets go of the game.
  await games.getByRole("button", { name: "11-man" }).click();
  await expect(cards).toHaveCount(50);
  await expect(page).toHaveURL(/\/starters$/);
  await page.reload();
  await expect(games.locator("button[aria-pressed=true]")).toHaveText("11-man");

  // A game the page doesn't know is ignored.
  await page.goto("/starters?game=rugby");
  await expect(games.locator("button[aria-pressed=true]")).toHaveText("11-man");
  await expect(cards).toHaveCount(50);
  expect(errors).toEqual([]);
});
