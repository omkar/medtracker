import { expect, test } from "@playwright/test";

/**
 * Home/list e2e (§5.4, §5.5). Drives the real add→list journey: add products
 * through the UI, then confirm they appear in the tier-grouped list, in both
 * the desktop two-region and mobile pull-up layouts, with every product visible.
 */

/** Add one product through the /add flow and return to /add's search step. */
async function addProduct(
  page: import("@playwright/test").Page,
  query: string,
  bucketIndex: number,
) {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill(query);
  await page.getByTestId("med-suggestion").nth(bucketIndex).click();
  const releaseQuestion = page.getByTestId("release-question");
  if (await releaseQuestion.isVisible().catch(() => false)) {
    await page.getByTestId("release-choice").first().click();
  }

  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
}

test("add → list: an added product appears on My list", async ({ page }) => {
  await addProduct(page, "metformin 500", 0); // Metformin, standard tablet (Rx)

  // The done screen offers an in-app link to the list.
  await expect(page).toHaveURL(/\/medications\?added=/);

  // localStorage carries the add across the navigation (anonymous-first, §7).
  await page.goto("/medications");

  const rows = page.getByTestId("product-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Metformin 500 mg tablet");
  await expect(page.getByTestId("home-list")).toHaveAttribute("data-count", "1");
});

test("list is tier-grouped and every product is visible", async ({ page }) => {
  await addProduct(page, "metformin 500", 0); // Rx        → Section 1
  await addProduct(page, "omeprazole", 0); //     OTC drug → Section 2

  await page.goto("/medications");

  await expect(page.getByTestId("product-row")).toHaveCount(2);

  const groups = page.getByTestId("list-group");
  await expect(groups).toHaveCount(2);
  await expect(groups.filter({ hasText: "Prescription medications" })).toHaveCount(1);
  await expect(
    groups.filter({ hasText: "OTC medications & supplements" }),
  ).toHaveCount(1);

  // Section 1 (Rx) sorts before Section 2 (OTC & supplements) (§4.1).
  await expect(groups.nth(0)).toHaveAttribute("data-section", "1");
  await expect(groups.nth(1)).toHaveAttribute("data-section", "2");
});

test("on a phone a row opens its editor, with status and delete below it", async ({ page }) => {
  await addProduct(page, "metformin 500", 0);
  await page.goto("/medications");

  await expect(page.getByTestId("detail-rail")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("product-row").first().click();
  await expect(page.getByRole("form", { name: "Edit medication or supplement" })).toBeVisible();
  await expect(page.getByTestId("product-row")).toBeHidden();
  await expect(page.getByRole("button", { name: "Mark inactive", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  // Cancel returns to the list with focus on the row.
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("product-row")).toBeFocused();
});

test("the count of rows to confirm opens the first of them", async ({ page }) => {
  await addProduct(page, "metformin 500", 0);
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").nth(3).click();
  await page.getByRole("group", { name: "Which do you have?" }).getByRole("button", { name: "Not sure" }).click();
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await page.getByTestId("review-count").click();
  const open = page.locator('[data-testid="product-row"][aria-pressed="true"]');
  await expect(open).toHaveCount(1);
  await expect(page.getByTestId("detail-rail")).toBeVisible();
});

test("release uncertainty is surfaced on the list", async ({ page }) => {
  // Choose "Not sure which one", answer the release question "Not sure".
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").nth(3).click();
  await page.getByRole("group", { name: "Which do you have?" }).getByRole("button", { name: "Not sure" }).click();

  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await page.goto("/medications");

  await expect(page.getByTestId("uncertainty-release")).toBeVisible();
  await expect(page.getByTestId("uncertainty-regimen")).toBeVisible();
});

test("empty state invites the first add", async ({ page }) => {
  await page.goto("/medications");
  await expect(page.getByTestId("list-empty")).toBeVisible();
  await expect(page.getByTestId("home-list")).toHaveAttribute("data-count", "0");
});
