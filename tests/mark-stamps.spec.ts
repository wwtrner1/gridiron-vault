import { expect, test, type Page } from "@playwright/test";
import { errorsOf, quiet, railSection, seedReady, workspace } from "./helpers";

/**
 * The Designer's Marks (Wes, 2026-12-05: the Film Room's own spotlight, vision
 * cone, callout, read numbers, target and no-go, plus the quarterback's drops
 * and rollouts, as stamps a coach can put on any play). They sit under the
 * routes in the Routes section: a tile loaded, then a click on a player or the
 * field; each one lands in the saved play as plain drawing, one Undo takes it
 * off, and the rail's tile count and names are what the guide says.
 */
test.beforeEach(async ({ context }) => {
  await quiet(context);
  await context.addInitScript(() => localStorage.setItem("grid1ronvault.tips.v1", JSON.stringify({ off: true, shown: {} })));
});

type Node = { id: string; kind: string; label?: string; name?: string; text?: string; shapeType?: string; assignOf?: string | null; style?: string; closed?: boolean; points?: unknown[] };

async function openStick(page: Page) {
  await seedReady(page);
  const id = await page.evaluate(() => {
    const ws = JSON.parse(localStorage.getItem("snapline.workspace.v1")!);
    return ws.plays.find((p: { name: string }) => /Stick/.test(p.name)).id as string;
  });
  await page.goto(`/build/${id}`);
  const svg = page.locator(".stage-frame svg").first();
  await svg.waitFor();
  await page.waitForTimeout(300);
  return id;
}

/** Every player on the field with his letter and where he is on screen. */
const spots = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".stage-frame svg g[data-kind=player]"))
      .filter((g) => !g.closest('g[opacity="0.36"]'))
      .map((g) => {
        const r = g.getBoundingClientRect();
        return { label: g.querySelector("text")?.textContent ?? "", x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
  );

async function clickPlayer(page: Page, label: string) {
  const s = (await spots(page)).find((p) => p.label === label);
  expect(s, `a player lettered ${label}`).toBeTruthy();
  await page.mouse.click(s!.x, s!.y);
}

test("the Marks tiles stamp a spotlight, cone, callout, read numbers, target, no-go, drops and rollouts, each undone in one step and kept by Save", async ({ page }) => {
  const errors = errorsOf(page);
  const id = await openStick(page);
  const status = page.locator(".dz-status [role=status]");
  const save = page.locator('[data-tour="dz-save"]');
  const nodes = async () => (await workspace(page)).plays!.find((p) => p.id === id)!.scene.nodes as unknown as Node[];
  const stage = page.locator(".stage-frame svg").first();
  const count = () => stage.locator("g[data-kind]:not([pointer-events=none])").count();
  const box = (await stage.boundingBox())!;

  await railSection(page, "routes");
  const tiles = page.locator(".rl-tile");
  await expect(tiles).toHaveCount(31);
  const marks = tiles.filter({ hasText: /Spotlight|Vision cone|Callout|Read number|Target|No-go|drop|Rollout/ });
  await expect(marks).toHaveCount(11);
  await expect(page.getByText("Marks · quarterback")).toBeVisible();

  const start = await count();

  // Spotlight: load it, click a player, one gold ring under him.
  await page.getByRole("button", { name: "Spotlight" }).click();
  await expect(status).toContainText("Spotlight loaded. Click a player to light him");
  await clickPlayer(page, "Y");
  await expect(status).toContainText("Spotlight on Y.");
  await expect.poll(count).toBe(start + 1);

  // Vision cone from the quarterback.
  await page.getByRole("button", { name: "Vision cone" }).click();
  await clickPlayer(page, "Q");
  await expect(status).toContainText("Vision cone from Q toward");
  await expect.poll(count).toBe(start + 2);

  // Callout on a player: boxed words that can be changed.
  await page.getByRole("button", { name: "Callout" }).click();
  await clickPlayer(page, "Z");
  await expect(status).toContainText("Callout added.");
  await expect.poll(count).toBe(start + 3);

  // Target and no-go on the field, where nobody stands.
  await page.getByRole("button", { name: "Target" }).click();
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.25);
  await expect(status).toContainText("Target placed.");
  await page.getByRole("button", { name: "No-go" }).click();
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.25);
  await expect(status).toContainText("No-go area placed.");

  // The quarterback's drop: one dotted line he owns, replaced by the next.
  await page.getByRole("button", { name: "5-step drop" }).click();
  await clickPlayer(page, "Q");
  await expect(status).toContainText("5-step drop for Q.");
  await page.getByRole("button", { name: "Rollout right" }).click();
  await clickPlayer(page, "Q");
  await expect(status).toContainText("Rollout right for Q.");

  await save.click();
  await expect(save).toContainText("Saved");
  const saved = await nodes();
  const named = (re: RegExp) => saved.filter((n) => re.test(n.name ?? "") || re.test(n.text ?? ""));
  expect(named(/^Spotlight/).length).toBe(1);
  expect(named(/^Vision cone/).length).toBe(1);
  expect(named(/LOOK HERE/).length).toBe(1);
  expect(named(/^Target/).length).toBeGreaterThanOrEqual(1);
  expect(named(/NO-GO/).length).toBeGreaterThanOrEqual(1);
  // Only the rollout is left of the drops: a second drop replaces, never stacks.
  expect(named(/step drop/).length).toBe(0);
  expect(named(/rollout right/).length).toBe(1);
  // No stamp is called a zone, so the defense readers never take one for coverage.
  expect(saved.filter((n) => /zone/i.test(n.name ?? "")).length).toBe(0);

  // Undo is one step per stamp: the rollout goes back to the drop it replaced, then the drop goes.
  const before = await count();
  await page.keyboard.press("Control+z");
  await expect(status).toContainText("Undid");
  await page.keyboard.press("Control+z");
  await expect.poll(count).toBe(before - 1);

  // A reload keeps what was saved.
  await page.reload();
  await stage.waitFor();
  const again = await nodes();
  expect(again.filter((n) => /^Spotlight/.test(n.name ?? "")).length).toBe(1);
  expect(errors).toEqual([]);
});

test("Read number takes off the numbers a play carries, then counts the ends of the routes 1, 2, 3, and the quarterback is told why not", async ({ page }) => {
  const errors = errorsOf(page);
  await openStick(page);
  const status = page.locator(".dz-status [role=status]");
  await railSection(page, "routes");
  const read = page.getByRole("button", { name: "Read number" });
  const stamp = async (letter: string) => {
    await read.click();
    await clickPlayer(page, letter);
  };

  // Stick already carries 1, 2, 3 at the ends of its routes: a stamp on a numbered end takes it off.
  for (const l of ["Y", "C", "Z"]) {
    await stamp(l);
    await expect(status).toContainText(`Read number taken off ${l}'s route.`);
  }
  // Now each stamp numbers the next end in order.
  let n = 0;
  for (const l of ["Y", "C", "Z"]) {
    n += 1;
    await stamp(l);
    await expect(status).toContainText(`Read ${n} on ${l}'s route.`);
  }

  // The quarterback has no receiver's route to number: a toast says so and the field stays as it was.
  await stamp("Q");
  await expect(page.locator(".toast", { hasText: "no route to number" })).toBeVisible();
  expect(errors).toEqual([]);
});
