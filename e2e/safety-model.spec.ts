import { test, expect, type Page } from "@playwright/test";

/** A phone opens the editor straight from the row; a wide screen opens the side rail first. */
const wide = (page: Page) => page.viewportSize()!.width >= 1024;
async function openRow(page: Page) {
  const row = page.getByTestId("product-row");
  if (await row.isVisible()) await row.click();
}
async function edit(page: Page) {
  await openRow(page);
  if (wide(page)) await page.getByRole("button", { name: "Edit details", exact: true }).click();
}
async function stored(page: Page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"),
  );
}
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}px clinical correction flows`, () => {
    test.use({ viewport });
    test("free-form supplement supports unknowns, full corrections, inactive, reactivate and confirmed deletion", async ({
      page,
    }) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("Unlisted botanical");
      await expect(page.getByTestId("med-search-empty")).toContainText(
        "No match",
      );
      await page
        .getByRole("button", {
          name: /Enter .*manually/,
        })
        .click();
      await page
        .getByLabel("Product name", { exact: true })
        .fill("Unlisted botanical");
      await page.getByLabel("Product type").selectOption("supplement");
      await page.getByText("Directions and optional details", {exact: true}).click();
      await page
        .getByLabel("Prescribed directions", { exact: true })
        .fill("Instructions on separate label");
      await page
        .getByLabel("Actual use / notes", { exact: true })
        .fill("Not started yet");
      await page
        .getByRole("button", { name: "Save to my list", exact: true })
        .click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      expect((await stored(page))[0]).toMatchObject({
        product: {
          form: null,
          strength_text: null,
          kind: "supplement",
          consumer_medication_bucket: { release_bucket: "unknown" },
        },
        regimen: {
          dose_quantity: null,
          dose_unit: null,
          schedule: null,
          prn: null,
          prescribed_directions: "Instructions on separate label",
          notes: "Not started yet",
        },
      });
      await expect(page).toHaveURL(/\/medications(?:\?|$)/);
      await edit(page);
      await page.getByText("Directions and optional details", {exact: true}).click();
      await page
        .getByLabel("Actual use / notes", { exact: true })
        .fill("Taking only when needed");
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      await edit(page);
      await page.getByText("Other label details", {exact: true}).click();
      await page.getByLabel("Strength as written on label").fill("200 mg");
      await page.getByLabel("Dose form", { exact: true }).fill("capsule");
      await page.getByTestId("regimen-dose").fill("1");
      await page.getByText("Other amount/unit", {exact: true}).click();
      await page
        .getByLabel("Unit taken", {exact: true})
        .selectOption("capsule");
      await page
        .getByLabel("How often?", {exact: true}).getByRole("button", {name: "As needed", exact: true}).click();
      // A record the person typed themselves is theirs to change: no review step.
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      expect((await stored(page))[0].product.strength_text).toBe("200 mg");
      await page.reload();
      await page.getByTestId("product-row").click();
      if (wide(page)) {
        await expect(page.getByTestId("detail-body")).toContainText("200 mg");
        await page.getByRole("button", { name: "Edit details", exact: true }).click();
      } else {
        await expect(page.getByLabel("Strength as written on label")).toHaveValue("200 mg");
      }
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once a week", exact: true}).click();
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      await page.screenshot({
        path: `test-results/safety-${viewport.width}-list.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await openRow(page);
      await page
        .getByRole("button", { name: "Mark inactive", exact: true })
        .click();
      await expect(page.getByTestId("home-list")).toHaveAttribute(
        "data-count",
        "0",
      );
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-empty")).toBeVisible();
      await page.goto("/medications");
      await page.getByTestId("product-row").click();
      await page
        .getByRole("button", { name: "Reactivate", exact: true })
        .click();
      await expect(page.getByTestId("home-list")).toHaveAttribute(
        "data-count",
        "1",
      );
      await openRow(page);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page
        .getByRole("button", { name: "Keep item", exact: true })
        .click();
      expect(await stored(page)).toHaveLength(1);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page
        .getByRole("button", { name: "Delete permanently", exact: true })
        .click();
      await page.reload();
      await expect(page.getByTestId("list-empty")).toBeVisible();
      expect(await stored(page)).toEqual([]);
    });

    test("scan preserves label strength and never invents daily tablet defaults", async ({
      page,
    }) => {
      await page.goto("/extract");
      await page
        .getByTestId("sample-label")
        .filter({ hasText: "Metformin" })
        .click();
      await page.getByLabel("Product name", {exact: true}).fill("Weekly injection label");

      await expect(page.getByLabel("Dose form", { exact: true })).toHaveValue(
        "",
      );
      await expect(page.getByTestId("regimen-schedule")).toHaveAttribute("data-value", "");
      await expect(
        page.getByTestId("regimen-dose"),
      ).toHaveValue("");
      await page.getByText("Ingredients (1)", { exact: true }).click();
      await expect(
        page.getByLabel("Ingredient 1 amount", { exact: true }),
      ).toHaveValue("500");
      await page
        .getByLabel("Ingredient 1 name", { exact: true })
        .fill("Unmatched active");
      await page.getByLabel("Dose form", { exact: true }).fill("injection");
      await page.getByLabel("How often?", {exact: true}).getByRole("button", {name: "Once a week", exact: true}).click();
      await page.screenshot({
        path: `test-results/safety-${viewport.width}-editor.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole("button", { name: "Save to my list", exact: true })
        .click();
      await expect(page).toHaveURL(/\/medications\?added=/);
      const records = await stored(page);
      expect(records[0]).toMatchObject({
        product: {
          form: "injection",
          ingredients: [
            {
              name: "Unmatched active",
              amount: { value: 500, unit: "mg" },
              matched_registry_substance: null,
            },
          ],
          consumer_medication_bucket: { release_bucket: "unknown" },
        },
        regimen: { dose_quantity: null, dose_unit: null, schedule: "weekly" },
      });
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-render")).toContainText(
        "Unmatched active",
      );
      // Listed under its product with the label amount, never added up.
      await expect(page.getByTestId("sheet-render")).toContainText(
        "per label serving",
      );
      await expect(page.getByTestId("sheet-render")).toContainText(
        "No recorded ingredient comes from more than one product.",
      );
      await expect(page.getByTestId("sheet-render")).toContainText(
        "once a week",
      );
    });

    test("manual unknown release retains entered strength and skipped regimen", async ({
      page,
    }) => {
      await page.goto("/add");
      await page.getByTestId("med-search-input").fill("metformin 500");
      await page.getByTestId("med-suggestion").nth(3).click();
      await page.getByRole("group", { name: "Which do you have?" }).getByRole("button", { name: "Not sure" }).click();

      await expect(page.getByTestId("regimen-dose")).toHaveValue("");
      await expect(page.getByTestId("regimen-schedule")).toHaveAttribute("data-value", "");
      await page.getByRole("button", {name: "Save to my list", exact: true}).click();
      expect((await stored(page))[0]).toMatchObject({
        product: { label_name: "Metformin 500 mg", strength_text: "500 mg", form: null },
        regimen: { dose_quantity: null, dose_unit: null, schedule: null },
      });
      await page.goto("/sheet");
      await expect(page.getByTestId("sheet-render")).toContainText("500 mg");
      await expect(page.getByTestId("sheet-render")).toContainText(
        "Directions not recorded",
      );
      await expect(page.getByTestId("sheet-render")).not.toContainText(
        "once daily",
      );
    });
  });
}
