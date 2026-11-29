import { test, expect } from "@playwright/test";
import { centrumSilver } from "../src/lib/fixtures/products";

for (const width of [1440, 390]) {
  test.describe(`${width}px review corrections`, () => {
    test.use({ viewport: { width, height: 1000 } });

    test("editing your own catalog pick saves directly and stays confirmed", async ({ page }) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("metformin 500");
      await page.getByTestId("med-suggestion").first().click();
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page).toHaveURL(/\/medications(?:\?|$)/);
      await page.getByTestId("product-row").click();
      // A phone opens the editor from the row; a wide screen shows the details first.
      if (width >= 1024) await page.getByRole("button", { name: "Edit details", exact: true }).click();
      // "metformin 500" picked the 500 mg tablet; the catalog's one-tap strengths are still offered on edit.
      await page.getByRole("button", { name: "Change strength", exact: true }).click();
      await page.getByRole("button", { name: "1,000 mg tablet", exact: true }).click();
      await page.getByRole("button", { name: "Save changes", exact: true }).click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      const record = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!)[0]);
      expect(record.product.strength).toMatchObject({ amount: { value: 1000, unit: "mg" }, per_unit: "tablet", confirmed: true });
      expect(record.product.facts_confirmed).toBe(true);
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-render")).toContainText("Metformin 1,000 mg tablet");
      await expect(page.getByTestId("sheet-render").getByText(/facts not confirmed/)).toHaveCount(0);
      await page.screenshot({ path: `test-results/review-strength-${width}.png`, fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test("a typed strength without a unit is caught before saving", async ({ page }) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("metformin");
      await page.getByTestId("med-suggestion").filter({ hasText: /^Metformin tablet/ }).click();
      await page.getByText("Not listed? Type the strength", {exact: true}).click();
      await page.getByLabel("Strength of one tablet", {exact: true}).fill("850");
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page.getByText("Choose the unit for the strength")).toBeVisible();
      await expect(page.getByLabel("Strength unit", {exact: true})).toBeFocused();
      await page.getByLabel("Strength unit", {exact: true}).selectOption("mg");
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      await expect(page.getByTestId("product-row")).toContainText("Metformin 850 mg tablet");
    });

    test("changing the form of your own pick sticks, and a photo-read record still asks for confirmation", async ({ page }) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("magnesium glycinate");
      await page.getByTestId("med-suggestion").first().click();
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      await expect(page).toHaveURL(/\/medications(?:\?|$)/);
      await page.getByTestId("product-row").click();
      // A phone opens the editor from the row; a wide screen shows the details first.
      if (width >= 1024) await page.getByRole("button", { name: "Edit details", exact: true }).click();
      await page.getByRole("group", { name: "Which form do you have?" }).first().getByRole("button", { name: "capsule", exact: true }).click();
      await page.getByRole("button", { name: "Save changes", exact: true }).click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      let record = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!)[0]);
      expect(record.product).toMatchObject({ form: "capsule", label_name: "Magnesium glycinate capsule", facts_confirmed: true, serving: { unit: "capsule" } });
      // Facts read from a label photo are inherited: correcting them is reviewed.
      await page.evaluate(() => {
        const records = JSON.parse(localStorage.getItem("medtracker.products")!);
        records[0].product.source = "extraction";
        localStorage.setItem("medtracker.products", JSON.stringify(records));
      });
      await page.reload();
      await page.getByTestId("product-row").click();
      // A phone opens the editor from the row; a wide screen shows the details first.
      if (width >= 1024) await page.getByRole("button", { name: "Edit details", exact: true }).click();
      await page.getByLabel("Dose form", { exact: true }).fill("softgel");
      await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Every other day", exact: true }).click();
      await page.getByRole("button", { name: "Save changes", exact: true }).click();
      await expect(page.getByRole("alertdialog", { name: "Confirm clinical changes" })).toContainText("form capsule → softgel");
      // A schedule change reads in the buttons' words, not as a stored value.
      await expect(page.getByRole("alertdialog", { name: "Confirm clinical changes" })).toContainText("schedule not recorded → every other day");
      await expect(page.getByRole("alertdialog", { name: "Confirm clinical changes" })).not.toContainText("every_other_day");
      await page.getByRole("button", { name: "Confirm changes", exact: true }).click();
      record = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!)[0]);
      expect(record.product).toMatchObject({ form: "softgel", facts_confirmed: false });
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-render").getByText(/facts not confirmed/).first()).toBeVisible();
      await page.screenshot({ path: `test-results/review-form-${width}.png`, fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test("two-capsule label serving never doubles vitamin D totals", async ({ page }) => {
      await page.goto("/add");
      await page.getByRole("button", { name: "Enter any medication or supplement manually" }).click();
      await page.getByLabel("Product name", { exact: true }).fill("Vitamin D");
      await page.getByLabel("Product type").selectOption("supplement");
      await page.getByText("Other label details", {exact: true}).click();
      await page.getByLabel("Strength as written on label").fill("2,000 IU per two-capsule serving");
      await page.getByTestId("regimen-dose").fill("2");
      await page.getByLabel("Unit taken", {exact: true}).selectOption("capsule");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once daily", exact: true}).click();
      await page.getByText("Ingredients (0)", { exact: true }).click();
      await page.getByRole("button", { name: "Add ingredient", exact: true }).click();
      // Typing the name matches it to the registry; typing an amount records it as declared.
      await page.getByLabel("Ingredient 1 name", { exact: true }).fill("Vitamin D3 (as cholecalciferol)");
      await expect(page.getByText("Matched: Vitamin D")).toBeVisible();
      await page.getByLabel("Ingredient 1 amount", { exact: true }).fill("2000");
      await page.getByLabel("Ingredient 1 unit", { exact: true }).selectOption("IU");
      // No serving size recorded: the label amount is not scaled to a day.
      await page.getByRole("button", { name: "Save to my list", exact: true }).click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      const [saved] = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!));
      expect(saved.product.ingredients[0]).toMatchObject({ matched_registry_substance: "vitamin d", quantity_status: "declared_exact", amount: { value: 2000, unit: "IU" } });
      expect(saved.product.facts_confirmed).toBe(true);
      await page.goto("/sheet");
      await expect(page.getByText(/per label serving · serving size not recorded/).first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText("4,000 IU");
      // With the two-capsule serving recorded, two capsules a day is one serving: 2,000 IU.
      await page.goto("/add");
      await page.getByRole("button", { name: "Enter any medication or supplement manually" }).click();
      await page.getByLabel("Product name", { exact: true }).fill("Vitamin D with serving");
      await page.getByLabel("Product type").selectOption("supplement");
      await page.getByRole("group", { name: "Common dose forms" }).getByRole("button", { name: "capsule", exact: true }).click();
      await page.getByTestId("serving-size").getByRole("button", { name: "2 capsules", exact: true }).click();
      await page.getByTestId("dose-choice").filter({ hasText: "2" }).click();
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once daily", exact: true}).click();
      await page.getByText("Ingredients (0)", { exact: true }).click();
      await page.getByRole("button", { name: "Add ingredient", exact: true }).click();
      await page.getByLabel("Ingredient 1 name", { exact: true }).fill("Vitamin D3");
      await page.getByLabel("Ingredient 1 amount", { exact: true }).fill("2000");
      await page.getByLabel("Ingredient 1 unit", { exact: true }).selectOption("IU");
      await page.getByRole("button", { name: "Save to my list", exact: true }).click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-render")).toContainText("≥ 2,000 IU");
      // Both products contain vitamin D: combined, with the uncounted part saying why.
      const combined = page.locator('section[data-section="4"] tr[data-substance="vitamin d"]');
      await expect(combined).toContainText("Vitamin D");
      await expect(combined).toContainText("label serving size not recorded");
      await expect(page.locator("body")).not.toContainText("4,000 IU");
    });
  });
}

test("an uploaded photo is refused plainly without a live extractor, and samples still work", async ({ page }) => {
  await page.goto("/extract");
  await page.getByTestId("photo-input").setInputFiles({
    name: "label.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ZkAAAAASUVORK5CYII=", "base64"),
  });
  // Never a sample label's contents presented as this photo's.
  await expect(page.getByTestId("extract-error")).toContainText("isn't available here yet");
  await expect(page.getByTestId("extract-error").getByRole("link", { name: "Add it by search instead" })).toHaveAttribute("href", "/add");
  await expect(page.getByTestId("extract-review")).toHaveCount(0);
  await page.getByTestId("sample-label").filter({ hasText: "Metformin" }).click();
  await expect(page.getByTestId("extract-review")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open source label image" })).toHaveCount(0);
});


test("unmatched names preserve colons and distinct occurrences on the sheet", async ({ page }) => {
  const records = ["patient:vitamin", "patient:other:vitamin"].map((id, i) => ({
    product: { ...centrumSilver, id, ingredients: Array.from({ length: i + 1 }, () => ({
      ...centrumSilver.ingredients[0], name: "Unknown: botanical", matched_registry_substance: null,
    })) },
    regimen: { product_id: id },
  }));
  await page.goto("/medications");
  await page.evaluate(records => localStorage.setItem("medtracker.products", JSON.stringify(records)), records);
  await page.goto("/sheet");
  // Every occurrence stays under its product; equal unmatched text is never added up.
  const names = page.locator('section[data-section="3"] .sheet__ingredient-name').filter({ hasText: "Unknown: botanical" });
  await expect(names).toHaveText(["Unknown: botanical", "Unknown: botanical", "Unknown: botanical"]);
  await expect(page.locator('section[data-section="4"] .sheet__substance').filter({ hasText: "Unknown" })).toHaveCount(0);
});
