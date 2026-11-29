import { expect, test } from "@playwright/test";

/**
 * Supplement label database lookup. Offline: the dev server answers from the
 * saved DSLD labels (LABEL_DATABASE=fixtures). Pins the safety behavior that
 * motivated it: DSLD lists Hair/Skin/Nails Ultra's biotin as 6,000 mg, the
 * % Daily Value says 6,000 mcg, and the prefill uses mcg and says so.
 */

test.describe.configure({ mode: "serial" });
test.beforeEach(({}, testInfo) => {
  testInfo.setTimeout(120_000);
});

async function openLabel(page: import("@playwright/test").Page, query: string) {
  await page.goto("/add");
  const input = page.getByTestId("med-search-input");
  // Typing before hydration is lost; retype until the label results show.
  await expect(async () => {
    await input.fill("");
    await input.fill(query);
    await expect(page.getByTestId("label-result").first()).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });
}

test("a supplement found by name opens prefilled, with the biotin unit fixed", async ({ page }) => {
  await openLabel(page, "hair skin nails");
  await page.getByTestId("label-result").filter({ hasText: "Hair/Skin/Nails Ultra" }).click();

  const notice = page.getByTestId("label-source");
  await expect(notice).toContainText("From the NIH Supplement Label Database (Nov 2022 label).");
  // The scan opens in the app's own viewer (covered below), with or without its thumbnail.
  await expect(notice.getByRole("button", { name: "Open the full-size label" })).toBeVisible();
  await expect(page.getByTestId("label-note")).toHaveText(
    "Biotin: changed 6,000 mg to 6,000 mcg to match its 20,000% Daily Value.",
  );

  await page.getByText(/^Ingredients \(\d+\)$/u).click();
  const biotin = page.getByTestId("ingredient").filter({ has: page.locator('input[value="Biotin"]') });
  await expect(biotin.getByLabel(/amount$/u)).toHaveValue("6000");
  await expect(biotin.getByLabel(/unit$/u)).toHaveValue("mcg");
  // Folate keeps the label's DFE basis and its named form, and the sheet prints both.
  const folate = page.getByTestId("ingredient").filter({ has: page.locator('input[value="Folate (as Metafolin)"]') });
  await expect(folate.getByTestId("amount-basis")).toHaveText("On the label: 667 mcg DFE (400 mcg L-5-MTHF)");

  // The pick's identity is one line. A pick by name says nothing about the bottle in hand,
  // so saving no longer counts as having checked it (e2e/bottle-check.spec.ts covers the check).
  await expect(page.getByTestId("identity-summary")).toContainText("Hair/Skin/Nails Ultra");
  await expect(page.getByLabel(/I checked the name, strength/u)).toHaveCount(0);
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "unchecked");
  await expect(page.getByTestId("save-confirms")).toHaveCount(0);
  await expect(page.getByTestId("bottle-unchecked-save")).toHaveText("Not checked against your bottle yet. You can save now; your list and summary will say so until you check it.");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await expect(page.getByTestId("product-row")).toContainText("Hair/Skin/Nails Ultra");
  const [record] = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"));
  expect(record.product).toMatchObject({ source: "label_database", facts_confirmed: true, bottle_check: null, label_reference: { database: "dsld", id: "277703", entry_date: "2022-11-22" } });

  // The label stays one tap away on the saved item: in its details, and beside the editor.
  await page.getByTestId("product-row").click();
  await expect(page.getByTestId("detail-body")).toContainText("Folate (as Metafolin) 667 mcg DFE");
  const saved = page.getByTestId("saved-label");
  await expect(saved).toContainText("Added from the NIH Supplement Label Database (Nov 2022 label).");
  await saved.getByRole("button", { name: "Open the full-size label" }).click();
  await expect(page.getByTestId("label-viewer")).toHaveAttribute("data-state", "ready");
  await page.getByRole("button", { name: "Close label", exact: true }).click();
  await expect(page.getByTestId("label-viewer")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit details", exact: true }).click();
  await expect(page.getByTestId("saved-label")).toBeVisible();
  // An edit keeps the reference.
  await page.getByText("Directions and optional details", { exact: true }).click();
  await page.getByLabel("Prescribed directions", { exact: true }).fill("with breakfast");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByTestId("detail-body")).toContainText("with breakfast");
  const [edited] = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"));
  expect(edited.product.label_reference).toEqual({ database: "dsld", id: "277703", entry_date: "2022-11-22" });
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-view")).toContainText("Folate (as Metafolin) 667 mcg DFE (400 mcg L-5-MTHF)");
});

test("a barcode number with one label opens it directly", async ({ page }) => {
  await page.goto("/add");
  const input = page.getByTestId("med-search-input");
  await expect(async () => {
    await input.fill("");
    await input.fill("0766298013572");
    await expect(page.getByTestId("label-source")).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue("Hair/Skin/Nails Ultra");
  // The barcode is the bottle's own, so the label is already checked against it.
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "barcode");
  await expect(page.getByTestId("bottle-checked")).toHaveText("Checked against your bottle by its barcode.");
  await expect(page.getByTestId("bottle-unchecked-save")).toHaveCount(0);
});

test("a caplet the database files as \"Other\" is counted like any pill", async ({ page }) => {
  await openLabel(page, "b-complex");
  await page.getByTestId("label-result").filter({ hasText: "B-Complex" }).click();
  await expect(page.getByTestId("label-source")).toContainText("Aug 2022 label");
  // The form comes from the label's own serving ("1 Caplet"), never the database's catch-all.
  await expect(page.getByTestId("identity-summary")).toContainText("caplet");
  await expect(page.getByTestId("identity-summary")).not.toContainText("tea bag");
  await expect(page.getByLabel("Serving unit", { exact: true })).toHaveValue("caplet");
  await expect(page.getByText("How many caplets each time?", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "1 caplet", exact: true }).nth(1).click();
  await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Once daily", exact: true }).click();
  await expect(page.getByTestId("dose-summary")).toContainText("1 caplet once daily");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await expect(page.getByTestId("product-row")).toContainText("1 caplet once daily");
});

test("the full-size label opens in a window that turns, zooms and remembers", async ({ page, request }) => {
  await openLabel(page, "hair skin nails");
  await page.getByTestId("label-result").filter({ hasText: "Hair/Skin/Nails Ultra" }).click();
  const open = page.getByTestId("label-source").getByRole("button", { name: "Open the full-size label" });
  await open.click();

  // The picture is the app's own copy of the scan, as wide as its window.
  const viewer = page.getByTestId("label-viewer");
  await expect(viewer).toHaveAttribute("data-state", "ready");
  await expect(viewer).toHaveAttribute("data-rotation", "0");
  await expect(viewer).toHaveAttribute("data-zoomed", "false");
  const picture = viewer.getByRole("img", { name: "Scanned label for Hair/Skin/Nails Ultra" });
  await expect(picture).toHaveAttribute("src", "/api/labels/277703/image");
  const flat = (await picture.boundingBox())!;
  expect(flat.width).toBeGreaterThan(flat.height);
  await expect(viewer.getByRole("button", { name: "Zoom out", exact: true })).toBeDisabled();

  // A label is a long strip, so its window is short and the page stays in sight around it.
  const screen = page.viewportSize()!;
  const strip = (await viewer.boundingBox())!;
  expect(strip.height).toBeLessThan(screen.height * 0.6);
  expect(strip.y).toBeGreaterThan(0);
  expect(strip.x).toBeGreaterThan(0);
  await expect(page.getByTestId("label-source")).toBeVisible();

  // A sideways facts panel: a quarter turn stands the label up, readable from its top,
  // in a taller window that still leaves the page showing above and below.
  await viewer.getByRole("button", { name: "Rotate right", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-rotation", "90");
  const upright = (await picture.boundingBox())!;
  expect(upright.height).toBeGreaterThan(upright.width);
  const tall = (await viewer.boundingBox())!;
  expect(tall.height).toBeGreaterThan(strip.height);
  expect(tall.y).toBeGreaterThan(0);
  expect(tall.y + tall.height).toBeLessThan(screen.height);
  const canvas = page.getByTestId("label-viewer-canvas");
  expect(await canvas.evaluate((el) => el.scrollTop)).toBe(0);

  // Zooming enlarges it; Fit returns to the opening size.
  await viewer.getByRole("button", { name: "Zoom in", exact: true }).click();
  await viewer.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-zoomed", "true");
  expect((await picture.boundingBox())!.height).toBeGreaterThan(upright.height * 2);
  await page.keyboard.press("-");
  expect((await picture.boundingBox())!.height).toBeLessThan(upright.height * 2);
  await viewer.getByRole("button", { name: "Fit to the window", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-zoomed", "false");
  expect((await picture.boundingBox())!.height).toBeCloseTo(upright.height, 0);

  // Zoom in on a spot, then close: the PDF stays one link away, and closing returns to the button.
  await viewer.getByRole("button", { name: "Zoom in", exact: true }).click();
  await canvas.evaluate((el) => el.scrollTo(el.scrollLeft, 300));
  const left = { scale: await viewer.getAttribute("data-scale"), top: await canvas.evaluate((el) => el.scrollTop) };
  expect(left.top).toBeGreaterThan(0);
  await expect(viewer.getByRole("link", { name: "Original PDF" })).toHaveAttribute("href", "https://api.ods.od.nih.gov/dsld/s3/pdf/277703.pdf");
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(open).toBeFocused();

  // The label reopens the way it was left: turned, zoomed, and on the same spot.
  await open.click();
  await expect(viewer).toHaveAttribute("data-state", "ready");
  await expect(viewer).toHaveAttribute("data-rotation", "90");
  await expect(viewer).toHaveAttribute("data-zoomed", "true");
  await expect(viewer).toHaveAttribute("data-scale", left.scale!);
  await expect.poll(() => canvas.evaluate((el) => el.scrollTop)).toBeGreaterThan(left.top - 4);
  expect(await canvas.evaluate((el) => el.scrollTop)).toBeLessThan(left.top + 4);

  // A click on the dimmed page beside the window closes it.
  await page.mouse.click(4, 4);
  await expect(viewer).toHaveCount(0);

  const image = await request.get("/api/labels/277703/image");
  expect(image.headers()["content-type"]).toBe("image/jpeg");
  expect((await request.get("/api/labels/999999999/image")).status()).toBe(404);
});

test("a label whose picture cannot be shown still offers the PDF", async ({ page }) => {
  await page.route("**/api/labels/277703/image", (route) => route.fulfill({ status: 415, json: { error: "That label image is only available as a PDF." } }));
  await openLabel(page, "hair skin nails");
  await page.getByTestId("label-result").filter({ hasText: "Hair/Skin/Nails Ultra" }).click();
  await page.getByTestId("label-source").getByRole("button", { name: "Open the full-size label" }).click();
  const failed = page.getByTestId("label-viewer-failed");
  await expect(failed).toContainText("This label's picture can't be shown here.");
  await expect(failed.getByRole("link", { name: "Open the PDF" })).toHaveAttribute("href", "https://api.ods.od.nih.gov/dsld/s3/pdf/277703.pdf");
  await expect(failed.getByRole("link", { name: "see it at the NIH database" })).toHaveAttribute("href", "https://dsld.od.nih.gov/label/277703");
  await expect(page.getByRole("button", { name: "Rotate right", exact: true })).toBeDisabled();
});
