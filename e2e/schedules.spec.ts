import { expect, test, type Page } from "@playwright/test";

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"));
const howOften = (page: Page) => page.getByLabel("How often?", { exact: true });

/** An iron tablet from the substance list, one tablet per serving and per dose, on the schedule tapped. */
async function addIron(page: Page, mg: number, schedule: string) {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill(`iron ${mg} mg`);
  await page.getByTestId("med-suggestion").filter({ hasText: "Vitamin or mineral" }).click();
  await page.getByRole("button", { name: "tablet", exact: true }).click();
  await page.getByTestId("serving-size").getByRole("button", { name: "1 tablet", exact: true }).click();
  await page.getByRole("button", { name: `Use ${mg} mg from your search` }).click();
  await page.getByTestId("dose-choice").and(page.getByRole("button", { name: "1 tablet", exact: true })).click();
  await howOften(page).getByRole("button", { name: schedule, exact: true }).click();
}
const save = async (page: Page) => {
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
};

for (const width of [1280, 390]) {
  test.describe(`${width}px schedules with days off`, () => {
    test.use({ viewport: { width, height: 900 } });
    test("every other day is one tap, and the sheet gives the average and the amount on days taken", async ({ page }) => {
      await addIron(page, 65, "Every other day");
      await expect(howOften(page).getByRole("button", { name: "Every other day", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("dose-summary")).toContainText("1 tablet every other day");
      // Both rows of counts and the chips fit a phone without sideways scrolling.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/schedule-days-off-${width}.png`, fullPage: true });
      await save(page);
      const [record] = await stored(page);
      expect(record.regimen).toMatchObject({ dose_quantity: 1, dose_unit: "tablet", schedule: "every_other_day", schedule_note: null });
      await expect(page.getByTestId("product-row")).toContainText("1 tablet every other day");
      await page.goto("/sheet");
      const sheet = page.getByTestId("sheet-render");
      // Its own ingredients are what one day taken holds, and say so.
      await expect(sheet).toContainText("on days taken, from 1 tablet every other day (label serving: 1 tablet)");
      await expect(sheet).toContainText("Iron 65 mg");
      await expect(sheet).not.toContainText("daily amounts need a confirmed dose");
      // 65 mg on a day taken is over the 45 mg level though the average is not: the note says which.
      const iron = sheet.locator('tr[data-substance="iron"]');
      await expect(iron).toContainText("32.5 mg on average, up to 65 mg on days taken");
      await expect(iron).toContainText("Amount on days taken exceeds NIH upper intake level (45 mg); the daily average does not");

      // A daily product with the same ingredient adds to both figures.
      await addIron(page, 18, "Once daily");
      await save(page);
      await page.goto("/sheet");
      await expect(sheet).toContainText("per day, from 1 tablet once daily (label serving: 1 tablet)");
      await expect(iron).toContainText("50.5 mg on average, up to 83 mg on days taken");
      await expect(iron).toContainText("Daily average exceeds NIH upper intake level (45 mg)");
      await expect(iron).toContainText("32.5 mg on average (65 mg every other day)");
      await expect(iron).toContainText("Iron 18 mg");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

test("times a week are one tap each, and a second tap clears the choice", async ({ page }) => {
  await page.goto("/add");
  await page.getByTestId("med-search-input").fill("metformin 500");
  await page.getByTestId("med-suggestion").filter({ hasText: "Metformin 500 mg tablet" }).click();
  await page.getByRole("button", { name: "2 tablets", exact: true }).click();
  const often = howOften(page);
  await expect(often.getByRole("button")).toHaveText(["1×", "2×", "3×", "4×", "1×", "2×", "3×", "Every other day", "Every 2 weeks", "Once a month", "As needed", "Other"]);
  await often.getByRole("button", { name: "Twice a week", exact: true }).click();
  await expect(page.getByTestId("dose-summary")).toContainText("2 × 500 mg tablets, twice a week");
  // A dose that is not taken every day has no "per day" total to misread.
  await expect(page.getByTestId("dose-summary")).toContainText("1,000 mg per dose");
  await expect(page.getByTestId("dose-summary")).not.toContainText("per day");
  await often.getByRole("button", { name: "3 times a week", exact: true }).click();
  await expect(often.locator("[aria-pressed=true]")).toHaveAccessibleName("3 times a week");
  await expect(page.getByTestId("dose-summary")).toContainText("2 × 500 mg tablets, 3 times a week");
  await often.getByRole("button", { name: "3 times a week", exact: true }).click();
  await expect(often.locator("[aria-pressed=true]")).toHaveCount(0);
  await expect(page.getByTestId("dose-summary")).toContainText("frequency not recorded");
  await often.getByRole("button", { name: "Twice a week", exact: true }).click();
  await save(page);
  const [record] = await stored(page);
  expect(record.regimen).toMatchObject({ dose_quantity: 2, dose_unit: "tablet", schedule: "twice_weekly" });
  await expect(page.getByTestId("product-row")).toContainText("2 × 500 mg tablets, twice a week · 1,000 mg per dose");
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-render")).toContainText("2 × 500 mg tablets, twice a week · 1,000 mg per dose");
});
