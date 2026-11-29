import { expect, test } from "@playwright/test";

const stored = (page: import("@playwright/test").Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"));

test.beforeEach(async ({ page }) => { await page.goto("/add"); });

test("an injected brand-name drug is found by device, with the amount in one pen to tap", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("mounjaro");
  const rows = page.getByTestId("med-suggestion");
  await expect(rows).toHaveText([/Tirzepatide pen/, /Tirzepatide vial/, /Not sure which one/]);
  await expect(rows.first()).toContainText("Brand name: Mounjaro");
  await rows.first().click();
  // No release question for a pen; the strength is what one pen holds.
  await expect(page.getByLabel("Release profile")).toHaveCount(0);
  await expect(page.getByTestId("identity-summary")).toContainText("Prescription · Mounjaro · pen");
  await page.getByRole("button", { name: "5 mg in 0.5 mL pen", exact: true }).click();
  await expect(page.getByTestId("dose-choice").first()).toHaveAccessibleName("1 pen");
  await page.getByTestId("dose-choice").first().click();
  await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Once a week", exact: true }).click();
  await expect(page.getByTestId("dose-summary")).toContainText("1 × 5 mg pen, once a week");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const [record] = await stored(page);
  expect(record.product).toMatchObject({ label_name: "Tirzepatide pen", brand: "Mounjaro", kind: "rx", form: "pen", facts_confirmed: true,
    strength: { amount: { value: 5, unit: "mg" }, per_quantity: 1, per_unit: "pen", confirmed: true } });
  expect(record.regimen).toMatchObject({ dose_quantity: 1, dose_unit: "pen", schedule: "weekly" });
  await expect(page.getByTestId("product-row")).toContainText("Tirzepatide 5 mg pen");
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-render")).toContainText("Tirzepatide 5 mg pen (Mounjaro)");
  await expect(page.getByTestId("sheet-render")).not.toContainText(/release not (recorded|sure)/u);
});

test("a fortnightly injection and a supplement serving flow through to the list and sheet", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("repatha");
  await page.getByTestId("med-suggestion").first().click();
  await page.getByRole("button", { name: "140 mg in 1 mL pen", exact: true }).click();
  await page.getByTestId("dose-choice").first().click();
  await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Every 2 weeks", exact: true }).click();
  await expect(page.getByTestId("dose-summary")).toContainText("1 × 140 mg pen, every 2 weeks");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  // A catalog supplement is its one ingredient; serving size comes from the label.
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("magnesium glycinate");
  await page.getByTestId("med-suggestion").first().click();
  await expect(page.getByText("Supplement · tablet or capsule")).toBeVisible();
  await page.getByRole("group", { name: "Which form do you have?" }).first().getByRole("button", { name: "capsule", exact: true }).click();
  await page.getByTestId("serving-size").getByRole("button", { name: "2 capsules", exact: true }).click();
  await page.getByLabel("Magnesium Glycinate per serving", { exact: true }).fill("300");
  await page.getByLabel("Magnesium Glycinate per serving unit").selectOption("mg");
  await page.getByTestId("dose-choice").filter({ hasText: "2" }).click();
  await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Once daily", exact: true }).click();
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const records = await stored(page);
  expect(records[0].regimen).toMatchObject({ dose_quantity: 1, dose_unit: "pen", schedule: "every_two_weeks" });
  expect(records[1].product).toMatchObject({ kind: "supplement", form: "capsule", serving: { quantity: 2, unit: "capsule" },
    ingredients: [{ matched_registry_substance: "magnesium", amount: { value: 300, unit: "mg" }, quantity_status: "declared_exact" }] });
  await page.goto("/sheet");
  const sheet = page.getByTestId("sheet-render");
  await expect(sheet).toContainText("Evolocumab 140 mg pen (Repatha)");
  await expect(sheet).toContainText("300 mg");
  // The ingredient detail is what is taken per day, and names the label serving it came from.
  await expect(sheet).toContainText("per day, from 2 capsules once daily (label serving: 2 capsules)");
  await expect(sheet).not.toContainText(/release not (recorded|sure)/u);
  // The name typed for the header prints instead of the write-in line, and is remembered.
  // The name sits behind one quiet control, so the summary starts on the first screen.
  await expect(async () => {
    await page.getByRole("button", { name: "Add your name" }).click({ timeout: 5000 });
    await expect(page.getByLabel("Your name")).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Your name").fill("A. Person");
  await expect(sheet).toContainText("A. Person · Prepared");
  await expect(sheet).not.toContainText(/Prepared[^·]*(AM|PM)/u);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Name: A. Person" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("sheet-render")).toContainText("A. Person · Prepared");
  await expect(page.getByRole("button", { name: "Name: A. Person" })).toBeVisible();
});

test("a dose drawn from a vial is stated as an amount of drug, not counted", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("tirzepatide");
  await page.getByTestId("med-suggestion").filter({ hasText: "Tirzepatide vial" }).click();
  // Vial strengths read as the label does, and are optional: the dose stands on its own.
  await expect(page.getByTestId("strength-choice").first()).toHaveText("2.5 mg in 0.5 mL vial");
  await expect(page.getByTestId("strength-choice").filter({ hasText: "mg/mL" })).toHaveCount(0);
  await page.getByLabel("How much each time?").fill("3.75");
  await expect(page.getByLabel("Unit taken", { exact: true })).toHaveValue("mg");
  await page.getByLabel("How often?", { exact: true }).getByRole("button", { name: "Once a week", exact: true }).click();
  await expect(page.getByTestId("dose-summary")).toContainText("3.75 mg once a week");
  await expect(page.getByTestId("dose-summary")).not.toContainText("Strength");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const [record] = await stored(page);
  expect(record.regimen).toMatchObject({ dose_quantity: 3.75, dose_unit: "mg", schedule: "weekly" });
  await expect(page.getByTestId("product-row")).toContainText("3.75 mg once a week");
  await expect(page.getByTestId("product-row")).not.toContainText("not confirmed");
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-render")).toContainText("Tirzepatide vial");
  await expect(page.getByTestId("sheet-render")).toContainText("3.75 mg once a week");
  await expect(page.getByTestId("sheet-render")).not.toContainText("strength not confirmed");
});

test("a brand-name drug in the RxTerms catalog offers its release choices and keeps the brand", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("eliquis 5");
  const rows = page.getByTestId("med-suggestion");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Apixaban 5 mg tablet");
  await rows.first().click();
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const [record] = await stored(page);
  expect(record.product).toMatchObject({ brand: "Eliquis", kind: "rx", form: "tablet" });
  expect(record.product.consumer_medication_bucket).toMatchObject({ release_bucket: "standard" });
});

test("a supplement records its matched ingredient, with the searched amount only on tap", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("vitamin d3 2000 iu");
  await page.getByTestId("med-suggestion").filter({ hasText: "Vitamin D3" }).click();
  const amount = page.getByLabel("Vitamin D3 per serving", { exact: true });
  await expect(amount).toHaveValue("");
  await page.getByRole("button", { name: "Use 2,000 IU from your search" }).click();
  await expect(amount).toHaveValue("2000");
  await expect(page.getByLabel("Vitamin D3 per serving unit")).toHaveValue("IU");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const [record] = await stored(page);
  expect(record.product.kind).toBe("supplement");
  expect(record.product.ingredients).toEqual([
    expect.objectContaining({
      matched_registry_substance: "vitamin d",
      amount: { value: 2000, unit: "IU" },
      quantity_status: "declared_exact",
    }),
  ]);
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-render")).toContainText("Vitamin D3 2,000 IU");
});

test("a searched number that is a strength sold is tapped; a number no form is sold in is dropped", async ({ page }) => {
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").filter({ hasText: "Metformin 500 mg tablet" }).click();
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue("Metformin tablet");
  const strength = page.getByLabel("Strength of one tablet", { exact: true });
  await expect(strength).toHaveValue("500");
  const choices = page.getByTestId("strength-choice");
  await expect(choices).toContainText(["500 mg tablet", "625 mg tablet", "750 mg tablet", "850 mg tablet", "1,000 mg tablet"]);
  await expect(page.locator("[data-testid=strength-choice][aria-pressed=true]")).toHaveText("500 mg tablet");
  await choices.filter({ hasText: /^850 mg tablet$/ }).click();
  await expect(strength).toHaveValue("850");
  await expect(page.getByLabel("Strength unit", { exact: true })).toHaveValue("mg");
  await expect(page.locator("[data-testid=strength-choice][aria-pressed=true]")).toHaveText("850 mg tablet");
  // "metformin 10" could be two 5 mg tablets: no row carries it and nothing is tapped.
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 10");
  await expect(page.getByTestId("med-suggestion").first()).toContainText("Metformin tablet");
  await page.getByTestId("med-suggestion").first().click();
  await expect(page.locator("[data-testid=strength-choice][aria-pressed=true]")).toHaveCount(0);
});
