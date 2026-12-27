import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { errorsOf, onSideline, quiet, railSection, workspace } from "./helpers";

/**
 * The 11-man offense (Wes, 2026-12-18: his formations and plays added, more
 * 11-man offense, shown first, and the playbooks inside the Designer):
 * the Vault's Ready-to-Go 11-Man Playbook card, the Designer's Playbooks
 * section with its Your playbooks / Starter plays switch (find, formation,
 * Open a copy filed in the playbook being worked in, the save prompt for an
 * unnamed play, Add all 50, what Sideline sees), and the 11-man sets in the
 * Formation library and New play setup.
 */
test.beforeEach(async ({ context }) => quiet(context));

type Book = { id: string; name: string; playIds: string[] };
type Saved = { id: string; name: string; formation?: string; tags?: string[]; scene: { nodes: { kind?: string }[] } };
const books = async (page: Page) => ((await workspace(page)).playbooks ?? []) as unknown as Book[];
const saved = async (page: Page) => ((await workspace(page)).plays ?? []) as unknown as Saved[];

const ELEVEN_BOOK = "Ready-to-Go 11-Man Playbook";
const players = (page: Page) => page.locator(".stage-frame svg g[data-kind=player]");
const view = (page: Page) => page.getByRole("group", { name: "Show", exact: true });
const lib = (page: Page) => page.locator(".plib");
const libCards = (page: Page) => page.locator(".plib-card");
const libCount = (page: Page) => page.locator(".plib-count");
const prompt = (page: Page) => page.getByRole("dialog", { name: "Save this play before you go?" });

/** A blank field straight away, as a coach who switched New play setup off gets. */
const blankField = (page: Page) => page.context().addInitScript(() => localStorage.setItem("grid1ronvault.newplay.v1", JSON.stringify({ ask: false })));

async function openDesigner(page: Page, address = "/build") {
  await page.goto(address);
  await page.locator(".stage-frame svg").first().waitFor();
}

test("the Vault offers the Ready-to-Go 11-Man Playbook first and adds its 50 plays as one playbook", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/vault");
  const eleven = page.locator(".vault-eleven");
  const flag = page.locator(".vault-ready");
  await expect(eleven).toContainText("Ready-to-Go 11-Man Playbook · 50 plays");
  // The 11-man card sits above the flag one.
  const order = await page.locator(".vault-note").evaluateAll((els) => els.map((e) => (e.classList.contains("vault-eleven") ? "11" : e.classList.contains("vault-ready") ? "5v5" : "")).filter(Boolean));
  expect(order).toEqual(["11", "5v5"]);

  await eleven.getByRole("button", { name: "Add all 50" }).click();
  await expect(page.locator(".toast").last()).toContainText("50 plays added to your Vault, filed in the Ready-to-Go 11-Man Playbook.");
  await expect(eleven).toHaveCount(0);
  await expect(flag).toBeVisible();
  const cards = page.locator(".play-card");
  await expect(cards).toHaveCount(50);
  await expect(page.locator(".chip-row .chip", { hasText: "11-man" }).first()).toHaveClass(/is-on/);
  await expect(cards.filter({ hasText: "Dallas Pro Iso" })).toHaveCount(1);

  const book = (await books(page)).find((b) => b.name === ELEVEN_BOOK)!;
  expect(book.playIds).toHaveLength(50);
  const plays = await saved(page);
  expect(plays).toHaveLength(50);
  // Every play is a full eleven with its formation named.
  for (const play of plays) {
    expect(play.scene.nodes.filter((n) => n.kind === "player"), play.name).toHaveLength(11);
    expect(play.formation, play.name).toBeTruthy();
    expect(play.tags, play.name).toContain("11-man");
  }
  // The playbook keeps the order the plays are taught in.
  expect(plays.find((p) => p.id === book.playIds[0])!.name).toBe("01 · Dallas Pro Iso");

  // It is offered once: after a reload the card stays away.
  await page.reload();
  await expect(cards.first()).toBeVisible();
  await expect(eleven).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the Designer's Playbooks section lists the starter plays: find one, open a copy, add the whole 11-man playbook", async ({ page }) => {
  const errors = errorsOf(page);
  await blankField(page);
  await openDesigner(page);

  // With nothing in the Vault the section opens on the starter plays, the 11-man offense first.
  const panel = await railSection(page, "plays");
  await expect(view(page).getByRole("button")).toHaveText(["Your playbooks", "Starter plays"]);
  await expect(view(page).getByRole("button", { name: "Starter plays" })).toHaveAttribute("aria-pressed", "true");
  const games = page.getByRole("group", { name: "Starter plays for" });
  await expect(games.getByRole("button")).toHaveText(["11-man", "5-on-5 flag"]);
  await expect(games.getByRole("button", { name: "11-man" })).toHaveAttribute("aria-pressed", "true");
  await expect(libCount(page)).toHaveText("50 11-man plays");
  await expect(libCards(page)).toHaveCount(50);
  await expect(libCards(page).first()).toContainText("Dallas Pro Iso");
  await expect(libCards(page).first()).toContainText("Dallas Pro · Run");

  // Find by name, then by formation.
  const find = panel.getByRole("searchbox", { name: "Find a starter play" });
  const formation = panel.getByRole("combobox", { name: "Formation" });
  await find.fill("verto");
  await expect(libCount(page)).toHaveText("2 of 50 11-man plays");
  await expect(libCards(page).locator(".plib-meta b")).toHaveText(["Twin Slot Strong Gun Verto", "Trey Weak Gun Verto Double"]);
  await find.fill("zzz");
  await expect(lib(page)).toContainText("No 11-man starter matches that.");
  await panel.getByRole("button", { name: "Clear the search" }).click();
  await expect(find).toHaveValue("");
  await expect(formation.locator("option").first()).toHaveText("All 23 formations");
  await formation.selectOption("Dallas Pro");
  await expect(libCards(page).locator(".plib-meta b")).toHaveText(["Dallas Pro Iso", "Dallas Pro Power O", "Dallas Pro Toss Sweep", "Dallas Pro Play-Action Post"]);

  // The flag set is one press away and has its own formations.
  await games.getByRole("button", { name: "5-on-5 flag" }).click();
  await expect(libCount(page)).toHaveText("56 5-on-5 flag plays");
  await expect(formation.locator("option").first()).toHaveText("All 13 formations");
  await expect(panel.getByRole("group", { name: "Ready-to-Go 5v5 Playbook" })).toContainText("24 plays");
  await games.getByRole("button", { name: "11-man" }).click();

  // The section keeps the coach's picks while another section is open.
  await find.fill("iso");
  await railSection(page, "draw");
  await railSection(page, "plays");
  await expect(find).toHaveValue("iso");
  // The whole 11-man set again (the formation pick went back to all with the game), searched by name and by what the play does.
  await expect(formation).toHaveValue("all");
  await expect(libCards(page).locator(".plib-meta b")).toHaveText(["Dallas Pro Iso", "Dallas Pro Play-Action Post", "Four to One Side Iso Strong"]);

  // Open a copy: the starter becomes the coach's own play and opens on the field.
  await panel.getByRole("button", { name: "Open a copy of Dallas Pro Iso" }).click();
  await expect(page).toHaveURL(/\/build\/[^/?]+$/);
  await expect(page.locator(".toast").last()).toHaveText(/Opened your copy of Dallas Pro Iso\. Change anything you like\./);
  await expect(players(page)).toHaveCount(11);
  let plays = await saved(page);
  expect(plays.map((p) => p.name)).toEqual(["Dallas Pro Iso"]);
  expect(page.url()).toContain(plays[0].id);

  // Add the whole playbook from here; the section turns to the coach's playbooks with it in the tree.
  await railSection(page, "plays");
  await view(page).getByRole("button", { name: "Starter plays" }).click();
  await find.fill("");
  const ready = panel.getByRole("group", { name: ELEVEN_BOOK });
  await ready.getByRole("button", { name: "Add all 50 to my playbooks" }).click();
  await expect(page.locator(".toast").last()).toContainText("50 plays added to your Vault, filed in the Ready-to-Go 11-Man Playbook.");
  await expect(view(page).getByRole("button", { name: "Your playbooks" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("treeitem", { name: /Ready-to-Go 11-Man Playbook/ })).toBeVisible();
  const book = (await books(page)).find((b) => b.name === ELEVEN_BOOK)!;
  expect(book.playIds).toHaveLength(50);
  expect(await saved(page)).toHaveLength(51);
  await view(page).getByRole("button", { name: "Starter plays" }).click();
  await expect(ready).toContainText("It is in your playbooks, ready to open and change.");
  await ready.getByRole("button", { name: "Open it in your playbooks" }).click();
  await expect(view(page).getByRole("button", { name: "Your playbooks" })).toHaveAttribute("aria-pressed", "true");

  // A new play started in that playbook: a starter opened from here is filed in it.
  await openDesigner(page, `/build?book=${book.id}`);
  await railSection(page, "plays");
  // A Vault with plays opens the section on the coach's own playbooks.
  await expect(view(page).getByRole("button", { name: "Your playbooks" })).toHaveAttribute("aria-pressed", "true");
  await view(page).getByRole("button", { name: "Starter plays" }).click();
  await page.getByRole("group", { name: "Starter plays for" }).getByRole("button", { name: "5-on-5 flag" }).click();
  await page.locator("#dz-tabpanel-plays").getByRole("searchbox", { name: "Find a starter play" }).fill("mesh");
  await page.getByRole("button", { name: "Open a copy of Spread — Mesh" }).click();
  await expect(page.locator(".toast").last()).toHaveText(/Opened your copy of Spread — Mesh, filed in Ready-to-Go 11-Man Playbook\. Change anything you like\./);
  await expect(page).toHaveURL(new RegExp(`/build/[^/?]+\\?book=${book.id}$`));
  await expect(players(page)).toHaveCount(6);
  plays = await saved(page);
  const mesh = plays.find((p) => p.name === "Spread — Mesh")!;
  expect((await books(page)).find((b) => b.id === book.id)!.playIds).toEqual([...book.playIds, mesh.id]);
  expect(errors).toEqual([]);
});

test("opening a starter with unsaved work asks first: Stay keeps the Vault as it was, a named play is saved on the way", async ({ page }) => {
  const errors = errorsOf(page);
  await blankField(page);
  await openDesigner(page);

  // An unnamed play with a player on it: the leave box decides, and Stay makes no copy.
  await railSection(page, "players");
  await page.getByRole("button", { name: "Receiver X" }).click();
  await expect(players(page)).toHaveCount(1);
  const panel = await railSection(page, "plays");
  await panel.getByRole("button", { name: "Open a copy of Dallas Pro Iso" }).click();
  await expect(prompt(page)).toBeVisible();
  await prompt(page).getByRole("button", { name: "Stay" }).click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/build$/);
  await expect(players(page)).toHaveCount(1);
  expect(await saved(page)).toHaveLength(0);

  // Name it in the box: the drawing is saved, then the copy is made and opened.
  await panel.getByRole("button", { name: "Open a copy of Dallas Pro Iso" }).click();
  await prompt(page).getByLabel("Play name").fill("My first draw");
  await prompt(page).getByRole("button", { name: "Save and leave" }).click();
  await expect(page).toHaveURL(/\/build\/[^/?]+$/);
  await expect(players(page)).toHaveCount(11);
  await expect.poll(async () => (await saved(page)).map((p) => p.name).sort()).toEqual(["Dallas Pro Iso", "My first draw"]);

  // A named play with a change is saved without a question, then the next starter opens.
  await page.keyboard.press("Control+a");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-tour="dz-save"]')).toHaveText(/Save/);
  await railSection(page, "plays");
  await view(page).getByRole("button", { name: "Starter plays" }).click();
  await page.getByRole("button", { name: "Open a copy of Dallas Pro Power O" }).click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(page.locator(".toast").last()).toHaveText(/Opened your copy of Dallas Pro Power O\./);
  await expect.poll(async () => (await saved(page)).map((p) => p.name).sort()).toEqual(["Dallas Pro Iso", "Dallas Pro Power O", "My first draw"]);
  expect(errors).toEqual([]);
});

test("on Sideline the Designer's starter list shows formations only, opens the five samples and leaves the playbook to a plan", async ({ page, context }) => {
  const errors = errorsOf(page);
  await onSideline(context);
  await blankField(page);
  await openDesigner(page);
  const panel = await railSection(page, "plays");

  await expect(lib(page).locator(".plib-lock")).toContainText("5 starter plays are open on Sideline. The other 101 come with Head Coach and show their formation only.");
  await expect(panel.getByRole("group", { name: ELEVEN_BOOK }).getByRole("link", { name: "Comes with Head Coach" })).toHaveAttribute("href", "/pricing");
  await expect(panel.getByRole("button", { name: /^Add all/ })).toHaveCount(0);
  await expect(libCards(page)).toHaveCount(50);
  await expect(page.locator(".plib-card.is-locked")).toHaveCount(50);
  await expect(panel.getByRole("button", { name: /^Open a copy of/ })).toHaveCount(0);
  // A held-back play's picture is its formation: players and no routes.
  const first = libCards(page).first();
  await expect(first).toContainText("Head Coach · formation only");
  await expect(first.locator("[data-kind='player']")).toHaveCount(11);
  await expect(first.locator("[data-kind='path']")).toHaveCount(0);

  // The open plays, whichever game they are in.
  const showOpen = panel.getByRole("button", { name: "Show the open plays" });
  await showOpen.click();
  await expect(showOpen).toHaveAttribute("aria-pressed", "true");
  await expect(libCount(page)).toHaveText("5 open plays");
  await expect(libCards(page).locator(".plib-meta b")).toHaveText(["Single Back — Base", "Spread — Double Slants", "Trips — Flood", "HB Dive", "Cover 1"]);
  await expect(page.locator(".plib-card.is-locked")).toHaveCount(0);

  const axe = await new AxeBuilder({ page }).include("#dz-tabpanel-plays").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  await panel.getByRole("button", { name: "Open a copy of Trips — Flood" }).click();
  await expect(page).toHaveURL(/\/build\/[^/?]+$/);
  await expect(players(page)).toHaveCount(6);
  expect((await saved(page)).map((p) => p.name)).toEqual(["Trips — Flood"]);
  expect(errors).toEqual([]);
});

test("the Designer's starter list passes the accessibility check with every play open", async ({ page }) => {
  await blankField(page);
  await openDesigner(page);
  await railSection(page, "plays");
  await expect(libCards(page)).toHaveCount(50);
  const axe = await new AxeBuilder({ page }).include("#dz-tabpanel-plays").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("the Formation library and New play setup list the 11-man sets and bring the personnel each is drawn for", async ({ page }) => {
  const errors = errorsOf(page);
  await blankField(page);
  await openDesigner(page);
  const status = page.locator(".dz-status [role=status]");

  // Sets → Formations: 5-on-5 has only the sets every game runs; 11-man adds Wes's sets in their own group.
  const panel = await railSection(page, "sets");
  await panel.getByRole("button", { name: "Formations" }).click();
  const tray = page.locator("#dz-list-tray");
  const formation = tray.locator('label.fl-field:has(.fl-label:text-is("Formation")) select');
  const personnel = tray.locator('label.fl-field:has(.fl-label:text-is("Personnel")) select');
  await expect(formation.locator("optgroup")).toHaveCount(0);
  await expect(formation.locator("option")).toHaveCount(11);
  await tray.getByRole("button", { name: "11-man" }).click();
  await expect(formation.locator("optgroup")).toHaveCount(2);
  await expect(formation.locator('optgroup[label="11-man sets"] option')).toHaveCount(23);
  await expect(formation.locator('optgroup[label="Any game"] option')).toHaveCount(11);

  // Dallas Pro is a two-back set, so it brings 21 personnel; a gun set brings 11.
  await formation.selectOption("Dallas Pro");
  await expect(personnel).toHaveValue("21");
  await expect(tray.locator(".fl-about")).toHaveText("I backs, Y tight on the right with Z off the line outside him, X split left. T is the orange H, F the fullback.");
  await expect(page.getByRole("img", { name: "11-man Dallas Pro, 21 personnel, with five linemen" })).toBeVisible();
  await formation.selectOption("Twin Slot Strong Gun");
  await expect(personnel).toHaveValue("11");
  await formation.selectOption("Dallas Pro");

  // Drop it: eleven on the field, named in Play intel.
  await page.locator("#dz-tools").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.getByRole("button", { name: "Drop Dallas Pro" }).click();
  await expect(status).toHaveText("I backs, Y tight on the right with Z off the line outside him, X split left. T is the orange H, F the fullback.");
  await expect(players(page)).toHaveCount(11);
  await page.locator("#insp-tab-play").click();
  await expect(page.locator('label.field:has(span:text-is("Formation")) select')).toHaveValue("Dallas Pro");

  // A smaller game goes back to a set it has.
  await tray.getByRole("button", { name: "5-on-5" }).click();
  await expect(formation).toHaveValue("Trips Right");

  expect(errors).toEqual([]);
});

test("New play setup offers the 11-man sets under an 11-man personnel and opens the field with all eleven", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/build");
  const setup = page.getByRole("dialog", { name: "New play" });
  await expect(setup).toBeVisible();
  const field = (name: string) => setup.locator(`label.field:has(span:text-is("${name}")) select`);

  // Flag personnel keeps to the sets every game runs.
  await field("Personnel").selectOption("5-on-5 offense");
  await expect(field("Formation").locator("optgroup")).toHaveCount(0);

  // An 11-man personnel adds the 11-man sets; picking one brings the personnel it is drawn for.
  await field("Personnel").selectOption("11 personnel");
  await expect(field("Formation").locator('optgroup[label="11-man sets"] option')).toHaveCount(23);
  await expect(field("Formation").locator('optgroup[label="Any game"] option')).toHaveCount(11);
  await field("Formation").selectOption("Dallas Pro");
  await expect(field("Personnel")).toHaveValue("21 personnel");
  await setup.getByRole("button", { name: "Open the field" }).click();
  await expect(setup).toBeHidden();
  await expect(players(page)).toHaveCount(11);
  await page.locator("#insp-tab-play").click();
  await expect(page.locator('label.field:has(span:text-is("Formation")) select')).toHaveValue("Dallas Pro");
  expect(errors).toEqual([]);
});
