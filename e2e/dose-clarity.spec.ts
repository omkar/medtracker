import { expect, test } from "@playwright/test";
for (const width of [1280, 390]) {
  test.describe(`${width}px single-screen dose clarity`, () => {
    test.use({viewport: {width, height: 900}});
    test("catalog tablet: explicit strength and actual count, direct save, separate prescription", async ({page}) => {
      await page.goto("/medications");
      await page.getByTestId("add-link").click();
      await page.getByTestId("med-search-input").fill("metformin 500");
      const result = page.getByTestId("med-suggestion").filter({hasText: "Metformin 500 mg tablet"});
      await result.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", {name: /^(Continue|Next|Confirm this medication|Back)$/})).toHaveCount(0);
      // "metformin 500" is a strength this tablet is sold in, so it is already tapped; the count is not.
      await expect(page.getByTestId("strength-choice").and(page.locator("[aria-pressed=true]"))).toHaveText("500 mg tablet");
      await expect(page.getByLabel("Strength of one tablet", {exact: true})).toHaveValue("500");
      await expect(page.getByLabel("How many tablets each time?")).toHaveValue("");
      await page.getByText("Show me an example", {exact: true}).click();
      await expect(page.getByTestId("strength-example")).toContainText("EXAMPLE ONLY");
      await expect(page.getByLabel("How many tablets each time?")).toHaveValue("");
      await page.getByText("Show me an example", {exact: true}).click();
      await expect(page.getByLabel("In this many product units")).toHaveCount(0);
      await expect(page.getByLabel("Unit taken", {exact: true})).not.toBeVisible();
      await page.getByText("Directions and optional details", {exact: true}).click();
      await page.getByLabel("Prescribed directions", {exact: true}).fill("1,000 mg daily");
      await expect(page.getByLabel("How many tablets each time?")).toHaveValue("");
      await page.getByTestId("strength-choice").filter({hasText: /^500 mg tablet$/}).click();
      await expect(page.getByLabel("Strength unit", {exact: true})).toHaveValue("mg");
      await page.getByRole("button", {name: "2 tablets", exact: true}).click();
      await expect(page.getByRole("button", {name: "2 tablets", exact: true})).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByLabel("How many tablets each time?")).toHaveValue("");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once daily", exact: true}).click();
      await expect(page.getByTestId("dose-summary")).toContainText("2 × 500 mg tablets, once daily");
      await expect(page.getByTestId("dose-summary")).toContainText("Total: 1,000 mg per day");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Twice daily", exact: true}).click();
      await expect(page.getByTestId("dose-summary")).toContainText("2 × 500 mg tablets, twice daily");
      await expect(page.getByTestId("dose-summary")).toContainText("Total: 2,000 mg per day");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "3 times daily", exact: true}).click();
      await expect(page.getByTestId("dose-summary")).toContainText("Total: 3,000 mg per day");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once daily", exact: true}).click();
      await page.getByText("Directions and optional details", {exact: true}).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({path: `test-results/dose-tablet-${width}.png`, fullPage: true});
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      const row = page.getByTestId("product-row");
      await expect(row).toContainText("2 × 500 mg tablets, once daily · 1,000 mg per day");
      await expect(row).toBeFocused();
      await expect(page.getByRole("status")).toContainText("Added Metformin");
      await row.click();
      if (width >= 1024) {
        await expect(page.getByTestId("detail-rail")).toContainText("Strength500 mg per tablet");
        await expect(page.getByTestId("detail-rail")).toContainText("1,000 mg daily");
      } else {
        // A phone opens the editor straight from the row.
        await expect(page.getByRole("form", {name: "Edit medication or supplement"})).toContainText("500 mg per tablet");
        await expect(page.getByLabel("Prescribed directions", {exact: true})).toHaveValue("1,000 mg daily");
        await page.getByRole("button", {name: "Cancel", exact: true}).click();
      }
      await page.getByRole("link", { name: /^Summary/ }).click();
      await expect(page.getByTestId("sheet-view")).toContainText("2 × 500 mg tablets, once daily · 1,000 mg per day");
    });
    test("manual liquid has an explicit concentration and preserves missing frequency", async ({page}) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("Synthetic liquid");
      await page.getByRole("button", {name: /Enter .* manually/}).click();
      await expect(page.getByLabel("Product name", {exact: true})).toHaveValue("Synthetic liquid");
      await page.getByLabel("Product type").selectOption("otc_drug");
      await page.getByLabel("Dose form", {exact: true}).fill("oral solution");
      await page.getByLabel("Concentration on the label", {exact: true}).fill("100");
      await page.getByLabel("Strength unit", {exact: true}).selectOption("mg");
      await page.getByLabel("In this many mL").fill("5");
      await page.getByLabel("How many mL each time?", {exact: true}).fill("5");
      await expect(page.getByTestId("dose-summary")).toContainText("100 mg per 5 mL");
      await expect(page.getByTestId("dose-summary")).toContainText("frequency not recorded");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({path: `test-results/dose-liquid-${width}.png`, fullPage: true});
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      await expect(page.getByTestId("product-row")).toContainText("100 mg per 5 mL");
      await page.reload();
      await expect(page.getByTestId("product-row")).toContainText("frequency not recorded");
    });
    test("save failure retains the draft and corrupt prior storage", async ({page}) => {
      await page.goto("/add");
      await page.evaluate(() => localStorage.setItem("medtracker.products", "unreadable"));
      await page.getByRole("button", {name: "Enter any medication or supplement manually"}).click();
      await page.getByLabel("Product name", {exact: true}).fill("Keep this draft");
      await page.getByLabel("Product type").selectOption("supplement");
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page.getByRole("alert").filter({hasText: /JSON|Unexpected/})).toBeVisible();
      await expect(page.getByLabel("Product name", {exact: true})).toHaveValue("Keep this draft");
      expect(await page.evaluate(() => localStorage.getItem("medtracker.products"))).toBe("unreadable");
    });
  });
}

test("other medication units remain explicit and do not drive strength calculations", async ({page}) => {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").filter({hasText: "Metformin 500 mg tablet"}).click();
  await page.getByText("Not listed? Type the strength", {exact: true}).click();
  await page.getByLabel("Strength of one tablet", {exact: true}).fill("500");
  await page.getByLabel("Strength unit", {exact: true}).selectOption("mg");
  await page.getByText("Other amount/unit", {exact: true}).click();
  await page.getByLabel("Unit taken", {exact: true}).selectOption("other");
  await page.getByLabel("Other unit taken", {exact: true}).fill("insulin units");
  await page.getByLabel("Amount each time", {exact: true}).fill("10");
  await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once daily", exact: true}).click();
  await expect(page.getByTestId("dose-summary")).toContainText("10 insulin units once daily");
  await expect(page.getByTestId("dose-summary")).not.toContainText("5,000 mg");
  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await page.reload();
  await expect(page.getByTestId("product-row")).toContainText("10 insulin units once daily");
  await expect(page.getByTestId("uncertainty-regimen")).toHaveCount(0);
});

test("a structured strength edit on your own entry saves without a review step", async ({page}) => {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").filter({hasText: "Metformin 500 mg tablet"}).click();
  await page.getByText("Not listed? Type the strength", {exact: true}).click();
  await page.getByLabel("Strength of one tablet", {exact: true}).fill("500");
  await page.getByLabel("Strength unit", {exact: true}).selectOption("mg");
  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await page.getByTestId("product-row").click();
  await page.getByRole("button", {name: "Edit details", exact: true}).click();
  await page.getByRole("button", {name: "Change strength", exact: true}).click();
  await page.getByText("Not listed? Type the strength", {exact: true}).click();
  await page.getByLabel("Strength of one tablet", {exact: true}).fill("750");
  await page.getByRole("button", {name: "Save changes", exact: true}).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByTestId("detail-body")).toContainText("750 mg per tablet");
});

test("cancel preserves prior records and returns focus to add", async ({page}) => {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").first().click();
  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const before = await page.evaluate(() => localStorage.getItem("medtracker.products"));
  await page.getByTestId("add-link").click();
  await page.getByRole("button", {name: "Enter any medication or supplement manually"}).click();
  await page.getByLabel("Product name", {exact: true}).fill("Do not save");
  await page.getByRole("button", {name: "Cancel", exact: true}).click();
  await expect(page.getByTestId("add-link")).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem("medtracker.products"))).toBe(before);
});
