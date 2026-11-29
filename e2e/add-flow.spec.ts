import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => { await page.goto("/add"); });
test("metformin 500 shows four consumer buckets, without raw normalization jargon", async ({page}) => {
  await page.getByTestId("med-search-input").fill("metformin 500");
  const rows = page.getByTestId("med-suggestion");
  await expect(rows).toHaveCount(4);
  await expect(rows).toContainText(["Metformin 500 mg tablet", "Metformin ER/XR 500 mg tablet", "Metformin oral solution", "Not sure which one"]);
  for (const text of await rows.allInnerTexts()) expect(text).not.toMatch(/\brxnorm\b|\bcui\b|\d{5,}/i);
});
test("Glucophage resolves to the consumer metformin buckets", async ({page}) => {
  await page.getByTestId("med-search-input").fill("glucophage");
  const rows = page.getByTestId("med-suggestion");
  await expect(rows).toHaveCount(4);
  // The buckets are the consumer generic; the typed brand is only noted underneath.
  await expect(rows.first()).toContainText("Metformin tablet");
  await expect(rows.first()).toContainText("Brand name: Glucophage");
  await expect(page.getByTestId("med-search-results").getByText(/^Glucophage/)).toHaveCount(0);
});
test("unknown release resolves inline with coherent name and form", async ({page}) => {
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").nth(3).click();
  await page.getByRole("group", { name: "Which do you have?" }).getByRole("button", { name: "ER/XR/24HR" }).click();
  await expect(page.getByLabel("Product name", {exact: true})).toHaveValue("Metformin ER/XR 500 mg tablet");
  await expect(page.getByLabel("Dose form", {exact: true})).toHaveValue("tablet");
  await expect(page.getByRole("button", {name: /^(Continue|Back|Next)$/})).toHaveCount(0);
  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!)[0]);
  expect(record.product.consumer_medication_bucket.release_bucket).toBe("extended_release");
  expect(record.regimen.dose_quantity).toBeNull();
});
test("unknown release remains saveable without inventing a form", async ({page}) => {
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").nth(3).click();
  await expect(page.getByRole("group", { name: "Which do you have?" }).getByRole("button", { name: "Not sure" })).toHaveAttribute("aria-pressed", "true");
  // The open question never leaks into the product name.
  await expect(page.getByLabel("Product name", {exact: true})).toHaveValue("Metformin 500 mg");
  await page.getByRole("button", {name: "Save to my list", exact: true}).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products")!)[0]);
  expect(record.product.consumer_medication_bucket.user_needs_to_choose_release_profile).toBe(true);
  expect(record.product.form).toBeNull();
});
test("atorvastatin only offers supported inline release choices", async ({page}) => {
  await page.getByTestId("med-search-input").fill("atorvastatin 20");
  await page.getByTestId("med-suggestion").filter({hasText: "Not sure"}).click();
  await expect(page.getByRole("group", { name: "Which do you have?" }).getByRole("button")).toHaveText(["Standard tablet", "Not sure"]);
});
