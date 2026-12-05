import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { designerMenu, errorsOf, quiet, seedReady } from "./helpers";

/**
 * Mark up this frame, with Auto Mask, in Run play: a clip from the coach's own computer is paused
 * on a frame, drawings go on it and, with Auto Mask on, are painted only where there is grass, so
 * they run under the players. The fixture clip (`tests/fixtures/turf-clip.webm`, 320 x 180) is
 * mown turf, a white yard line and three players (red, white, navy) standing on it.
 */
test.beforeEach(async ({ context }) => {
  await quiet(context);
  await context.addInitScript(() => localStorage.setItem("grid1ronvault.tips.v1", JSON.stringify({ off: true, shown: {} })));
});

async function openMarkup(page: Page) {
  await seedReady(page);
  await page.getByRole("button", { name: "Open 17 · Stick in the designer" }).click();
  await page.locator(".stage-frame svg").first().waitFor();
  await (await designerMenu(page, "teach")).locator('[data-tour="dz-run"]').click();
  const run = page.getByRole("dialog", { name: /Run play/ });
  await run.locator("input[type=file]").setInputFiles("tests/fixtures/turf-clip.webm");
  await expect(run.locator("video")).toHaveAttribute("aria-label", "Clip: turf-clip.webm");
  await expect.poll(() => run.locator("video").evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
  await run.getByRole("button", { name: "Mark up this frame" }).click();
  const dialog = page.getByRole("dialog", { name: /Mark up this frame/ });
  await expect(dialog).toBeVisible();
  return { run, dialog, canvas: dialog.locator("canvas") };
}

/** The colour of one pixel of the picture, in the canvas's own 320 x 180 pixels. */
const pixel = (canvas: Locator, x: number, y: number) =>
  canvas.evaluate((c: HTMLCanvasElement, at: [number, number]) => Array.from(c.getContext("2d")!.getImageData(at[0], at[1], 1, 1).data).slice(0, 3), [x, y] as [number, number]);

/** Drag on the picture from (fx, fy) to (tx, ty), as fractions of its width and height. */
async function drag(page: Page, canvas: Locator, [fx, fy]: [number, number], [tx, ty]: [number, number]) {
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((fx + tx) / 2), box.y + box.height * ((fy + ty) / 2), { steps: 4 });
  await page.mouse.move(box.x + box.width * tx, box.y + box.height * ty, { steps: 4 });
  await page.mouse.up();
}

const isYellow = (c: number[]) => c[0] > 215 && c[1] > 170 && c[2] < 90;
const isRed = (c: number[]) => c[0] > 150 && c[1] < 90 && c[2] < 90;

test("a mark runs under the players when Auto Mask is on, and across them when it is off", async ({ page }) => {
  const errors = errorsOf(page);
  const { dialog, canvas } = await openMarkup(page);

  // The grass is found on opening, and the switch is on.
  await expect(dialog.getByRole("status")).toContainText(/Grass found: \d+% of the picture/);
  const share = Number(/(\d+)%/.exec((await dialog.getByRole("status").textContent()) ?? "")![1]);
  expect(share).toBeGreaterThan(70);
  const auto = dialog.getByRole("switch", { name: "Marks go under the players" });
  await expect(auto).toBeChecked();

  // An arrow dragged straight across the picture, through the red player.
  await dialog.getByRole("radio", { name: "Arrow" }).click();
  await drag(page, canvas, [0.05, 0.5], [0.95, 0.5]);
  await expect(canvas).toHaveAttribute("aria-label", /with 1 mark, drawn under the players/);
  // On the turf the arrow shows (yellow, the first pen); over the red player the player stays on top.
  expect(isYellow(await pixel(canvas, 40, 90))).toBe(true);
  expect(isRed(await pixel(canvas, 113, 90))).toBe(true);
  // Over the white player and the navy one too.
  expect(isYellow(await pixel(canvas, 183, 90))).toBe(false);
  expect(isYellow(await pixel(canvas, 253, 90))).toBe(false);

  // Auto Mask off: the same arrow is drawn across everyone.
  await auto.uncheck();
  await expect(canvas).toHaveAttribute("aria-label", /with 1 mark\./);
  expect(isYellow(await pixel(canvas, 113, 90))).toBe(true);
  expect(isYellow(await pixel(canvas, 183, 90))).toBe(true);

  // And back on.
  await auto.check();
  expect(isRed(await pixel(canvas, 113, 90))).toBe(true);
  expect(errors).toEqual([]);
});

test("the Grass and Mask previews show what was found, Looseness is a slider, and a spotlight and the pen draw", async ({ page }) => {
  const { dialog, canvas } = await openMarkup(page);

  await dialog.getByRole("radio", { name: "Mask" }).click();
  // White is grass, black is everything else: turf is bright, the red player is dark.
  const turf = await pixel(canvas, 40, 90);
  const red = await pixel(canvas, 113, 90);
  expect(turf[0]).toBeGreaterThan(200);
  expect(red[0]).toBeLessThan(60);
  await dialog.getByRole("radio", { name: "Grass" }).click();
  // The Grass preview tints the turf cyan (blue and green up) and leaves the player's red alone.
  const tinted = await pixel(canvas, 40, 90);
  expect(tinted[2]).toBeGreaterThan(110);
  expect(isRed(await pixel(canvas, 113, 90))).toBe(true);
  await dialog.getByRole("radio", { name: "Picture" }).click();

  // Looseness is a slider from 0 to 100 and takes a new value.
  const loose = dialog.getByRole("slider", { name: "Looseness" });
  await expect(loose).toHaveValue("50");
  await loose.fill("80");
  await expect(loose).toHaveValue("80");
  await expect(dialog.getByRole("status")).toContainText(/Grass found/);

  // A spotlight: press on the grass and drag out for its size. Then the pen.
  await dialog.getByRole("radio", { name: "Spotlight" }).click();
  await drag(page, canvas, [0.2, 0.8], [0.3, 0.8]);
  await expect(canvas).toHaveAttribute("aria-label", /with 1 mark/);
  await dialog.getByRole("radio", { name: "Pen" }).click();
  await dialog.getByRole("radio", { name: "Red" }).click();
  await drag(page, canvas, [0.1, 0.2], [0.4, 0.3]);
  await expect(canvas).toHaveAttribute("aria-label", /with 2 marks/);

  // A tap with the spotlight is a ring of the usual size, not nothing.
  await dialog.getByRole("radio", { name: "Spotlight" }).click();
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.2);
  await expect(canvas).toHaveAttribute("aria-label", /with 3 marks/);

  // Undo mark takes the last one off, Clear marks takes the rest.
  await dialog.getByRole("button", { name: "Undo mark" }).click();
  await expect(canvas).toHaveAttribute("aria-label", /with 2 marks/);
  await dialog.getByRole("button", { name: "Clear marks" }).click();
  await expect(canvas).toHaveAttribute("aria-label", /with 0 marks/);
  await expect(dialog.getByRole("button", { name: "Undo mark" })).toBeDisabled();
});

test("tap the grass picks the turf, a white spot is refused, and Save picture downloads a PNG", async ({ page }) => {
  const { dialog, canvas } = await openMarkup(page);

  const tap = dialog.getByRole("button", { name: "Tap the grass" });
  await tap.click();
  await expect(dialog.getByRole("button", { name: "Now tap the grass" })).toHaveAttribute("aria-pressed", "true");
  // The white player has no color to look for.
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * (183 / 320), box.y + box.height * (95 / 180));
  await expect(dialog.getByRole("status")).toContainText("isn't colored enough to be grass");
  // A patch of turf is.
  await dialog.getByRole("button", { name: "Tap the grass" }).or(dialog.getByRole("button", { name: "Now tap the grass" })).first().click();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.2);
  await expect(dialog.getByRole("status")).toContainText(/Grass picked: \d+% of the picture/);

  // Find the grass goes back to the automatic search.
  await dialog.getByRole("button", { name: "Find the grass" }).click();
  await expect(dialog.getByRole("status")).toContainText(/Grass found/);

  await dialog.getByRole("radio", { name: "Arrow" }).click();
  await drag(page, canvas, [0.1, 0.8], [0.9, 0.8]);
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Save picture" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^17-stick-frame-0m\d\ds\.png$/);
  const bytes = readFileSync((await download.path())!);
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(bytes.length).toBeGreaterThan(1000);
  await expect(dialog.getByRole("status")).toContainText("Saved.");
});

test("Back to the clip and Escape close it with Run play still open, and the dialog passes axe", async ({ page }) => {
  const { run, dialog } = await openMarkup(page);
  const axe = await new AxeBuilder({ page }).include(".fm").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(run).toBeVisible();
  await expect(run.getByRole("button", { name: "Mark up this frame" })).toBeFocused();

  await run.getByRole("button", { name: "Mark up this frame" }).click();
  await page.getByRole("dialog", { name: /Mark up this frame/ }).getByRole("button", { name: "Back to the clip" }).click();
  await expect(page.getByRole("dialog", { name: /Mark up this frame/ })).toBeHidden();
  await expect(run).toBeVisible();
});

test("the button only shows once a clip from this computer is attached", async ({ page }) => {
  await seedReady(page);
  await page.getByRole("button", { name: "Open 17 · Stick in the designer" }).click();
  await page.locator(".stage-frame svg").first().waitFor();
  await (await designerMenu(page, "teach")).locator('[data-tour="dz-run"]').click();
  const run = page.getByRole("dialog", { name: /Run play/ });
  await expect(run.getByRole("button", { name: "Mark up this frame" })).toHaveCount(0);
});
