import { expect, test } from "@playwright/test";

/**
 * Extraction review e2e (§5.2 → §5.4). Drives the hero journey through the real
 * UI, offline against the Centrum fixture: photo/scan → hierarchical review →
 * list → summary. Pins the binding invariants: blend children show
 * "amount not listed individually" and never an inferred amount (rule 1), and
 * per-row confidence plus editable provenance are present.
 */

const BLEND_CHILD_LABEL = "amount not listed individually";

// Run this file's journey serially: the flow needs client interaction, and
// under the fully-parallel dev server, hydration of the /extract client bundle
// is starved by concurrent route compilation on other workers — a click can
// land before React attaches its handler (see mt-u06). Serial keeps CPU for
// hydration and warms /extract + /api/extract after the first test.
test.describe.configure({ mode: "serial" });

// The journey spans several routes (/extract, /api/extract, /medications, /sheet) that
// compile on demand; give cold-start room beyond Playwright's 30s default.
test.beforeEach(({}, testInfo) => {
  testInfo.setTimeout(120_000);
});

/**
 * Scan the Centrum sample label and land on the review step. The click is
 * retried until the step transitions: a click can land before hydration
 * attaches the handler, so we re-click until the state actually changes.
 */
async function scanCentrum(page: import("@playwright/test").Page) {
  await page.goto("/extract");
  const flow = page.getByTestId("extract-flow");
  await expect(flow).toHaveAttribute("data-step", "capture");
  const sample = page.getByTestId("sample-label").filter({ hasText: "Centrum" });
  await expect(async () => {
    if ((await flow.getAttribute("data-step")) === "capture") {
      await sample.click({ timeout: 5000 });
    }
    await expect(flow).toHaveAttribute("data-step", "review", { timeout: 5000 });
  }).toPass({ timeout: 90_000 });
}

test("Centrum fixture flows photo → review → list → sheet", async ({ page }) => {
  await scanCentrum(page);

  // Review shows the hierarchical tree with the declared nutrients.
  const tree = page.getByTestId("ingredient-tree");
  await expect(tree).toContainText("Vitamin D3");
  await expect(tree).toContainText("Vitamin C");

  // Confirm and save.
  await page.getByLabel("Product name", {exact: true}).fill("Centrum Silver");

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);

  // The done screen links into the app.
  await expect(page).toHaveURL(/\/medications\?added=/);
  await expect(page.getByRole("link", { name: /^Summary/ })).toHaveAttribute("href", "/sheet");

  // → list: the scanned product appears (localStorage carries it, §7).
  await page.goto("/medications");
  await expect(page.getByTestId("home-list")).toHaveAttribute("data-count", "1");
  await expect(page.getByTestId("product-row")).toContainText("Centrum Silver");

  // → sheet: every product gets a row; blend members are in the fine print.
  await page.goto("/sheet");
  const render = page.getByTestId("sheet-render");
  await expect(render).toContainText("Centrum Silver");
  await expect(render).toContainText("Ingredients by product");
  await expect(render).toContainText("Lutein");
});

test("blend children show the folded label and never an inferred amount", async ({ page }) => {
  await scanCentrum(page);

  // The proprietary-blend children render with the "not listed" amount label.
  const children = page.getByTestId("blend-children").getByTestId("ingredient-row");
  await expect(children.first()).toBeVisible();
  const count = await children.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(children.nth(i).getByTestId("ingredient-amount")).toHaveText(
      BLEND_CHILD_LABEL,
    );
  }

  // Persist and confirm the stored blend children carry null amounts (rule 1, §6).
  await page.getByLabel("Product name", {exact: true}).fill("Centrum Silver");

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);

  const stored = await page.evaluate(() =>
    window.localStorage.getItem("medtracker.products"),
  );
  const records = JSON.parse(stored ?? "[]");
  expect(records).toHaveLength(1);
  const blend = records[0].product.ingredients.find(
    (n: { is_proprietary_blend: boolean }) => n.is_proprietary_blend,
  );
  expect(blend.children.length).toBeGreaterThan(0);
  for (const child of blend.children) {
    expect(child.amount.value).toBeNull();
    expect(child.quantity_status).toBe("included_in_parent_total_not_declared");
  }
});

test("per-row confidence is shown and provenance is editable", async ({ page }) => {
  await scanCentrum(page);

  // Every ingredient row surfaces a confidence chip.
  const confidences = page.getByTestId("ingredient-confidence");
  expect(await confidences.count()).toBeGreaterThan(0);
  await expect(confidences.first()).toContainText("% sure");

  // Edit the provenance on the first ingredient — it is a real input.
  const firstProvenance = page.getByTestId("ingredient-provenance").first();
  await firstProvenance.fill("Vitamin D 25 mcg — front of bottle");

  await page.getByLabel("Product name", {exact: true}).fill("Centrum Silver");

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);

  // The edited provenance is persisted onto the product's ingredient tree.
  const stored = await page.evaluate(() =>
    window.localStorage.getItem("medtracker.products"),
  );
  const records = JSON.parse(stored ?? "[]");
  expect(records[0].product.ingredients[0].provenance.source_text).toBe(
    "Vitamin D 25 mcg — front of bottle",
  );
});

test("flagged label claims prompt comparison with the physical label", async ({ page }) => {
  await page.route("**/api/extract", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      extraction: {
        ingredients: Array<{ name: string }>;
        validation_flags: string[];
      };
    };
    body.extraction.ingredients[0]!.name =
      "Vitamin D3 - supports immune health";
    body.extraction.validation_flags = ["clinical_language_detected"];
    await route.fulfill({ response, json: body });
  });

  await scanCentrum(page);

  await expect(page.getByTestId("validation-flag")).toHaveText(
    "Extracted label text may include claims or instructions. Check it against the physical label.",
  );
  await expect(page.getByTestId("ingredient-tree")).toContainText(
    "Vitamin D3 - supports immune health",
  );
});

test("the large-print summary variant is available", async ({ page }) => {
  await scanCentrum(page);
  await page.getByLabel("Product name", {exact: true}).fill("Centrum Silver");

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);

  // Navigate via goto (localStorage persists in the context) — in-app <Link>
  // clicks are hydration-flaky under parallel dev-server load (see mt-u06).
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-view")).toHaveAttribute("data-count", "1");
  // Retry the toggle: on a fresh page load the click can precede hydration.
  const toggle = page.getByTestId("large-print-toggle");
  await expect(async () => {
    await toggle.click({ timeout: 5000 });
    await expect(page.locator(".sheet--large-print")).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 60_000 });
});
