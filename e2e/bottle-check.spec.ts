import { expect, test, type Page } from "@playwright/test";

/**
 * "Is this your bottle?" (docs/CLINICAL_DATA.md, "Checking a label against the
 * bottle"). A database label is one printing of a product, so a pick by name
 * is labelled as unchecked until the bottle's barcode, the person's photos, or
 * their own comparison settles it.
 *
 * Offline: the label database answers from saved labels, and the photo reader
 * is the fixture "hsn-bottle", a later printing of Hair/Skin/Nails Ultra with
 * lower biotin and zinc, a new vitamin D3 line, no PABA, and glare over the
 * manganese amount. The page's own request is given that fixture key; nothing
 * else about the flow is stubbed.
 */

test.describe.configure({ mode: "serial" });
test.beforeEach(({}, testInfo) => {
  testInfo.setTimeout(120_000);
});

const HSN_BARCODE = "766298013572";
const B_COMPLEX_BARCODE = "031604013387";
const NO_SUCH_BARCODE = "305734181934";

async function pickByName(page: Page) {
  await page.goto("/add");
  const input = page.getByTestId("med-search-input");
  // Typing before hydration is lost; retype until the label results show.
  await expect(async () => {
    await input.fill("");
    await input.fill("hair skin nails");
    await expect(page.getByTestId("label-result").first()).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });
  await page.getByTestId("label-result").filter({ hasText: "Hair/Skin/Nails Ultra" }).click();
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "unchecked");
}

/** Read every uploaded photo as the later printing of the bottle. */
async function readPhotosAsLaterPrinting(page: Page) {
  await page.route("**/api/extract", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    // The photo itself is what the page sent: downsized, as a JPEG, and nothing else.
    expect(Object.keys(body).sort()).toEqual(["imageBase64", "mediaType"]);
    expect(body.mediaType).toBe("image/jpeg");
    await route.continue({ postData: JSON.stringify({ ...body, fixtureKey: "hsn-bottle" }) });
  });
}

/** A real picture to upload: the saved scan of the database label. */
async function photoOfBottle(page: Page) {
  const scan = await page.request.get("/api/labels/277703/image");
  expect(scan.ok()).toBe(true);
  return { name: "my-bottle.jpg", mimeType: "image/jpeg", buffer: await scan.body() };
}

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("medtracker.products") ?? "[]"));

test("typing the barcode on the bottle settles a pick by name", async ({ page }) => {
  await pickByName(page);
  const panel = page.getByTestId("bottle-check");
  await expect(panel).toContainText("Is this your bottle?");
  await expect(panel).toContainText("The database entered this label in Nov 2022.");

  // Not a barcode: said plainly, and nothing changes.
  await page.getByTestId("bottle-barcode-input").fill("12345");
  await page.getByTestId("bottle-barcode-check").click();
  await expect(page.getByTestId("bottle-error")).toContainText("That isn't a 12 or 13 digit barcode number.");
  await expect(panel).toHaveAttribute("data-state", "unchecked");

  // Enter checks the barcode; it does not save the form the panel sits in.
  await page.getByTestId("bottle-barcode-input").fill(HSN_BARCODE);
  await page.getByTestId("bottle-barcode-input").press("Enter");
  await expect(panel).toHaveAttribute("data-state", "barcode");
  await expect(page).toHaveURL(/\/add/);
  await expect(page.getByTestId("bottle-checked")).toHaveText("Checked against your bottle by its barcode.");
  await expect(page.getByTestId("bottle-unchecked-save")).toHaveCount(0);

  // A check can be undone, and the person can vouch for the label themselves.
  await panel.getByRole("button", { name: "Undo this check", exact: true }).click();
  await expect(panel).toHaveAttribute("data-state", "unchecked");
  await page.getByTestId("bottle-by-eye").click();
  await expect(panel).toHaveAttribute("data-state", "by_eye");
  await expect(page.getByTestId("bottle-checked")).toHaveText("You compared this label with your bottle.");

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await expect(page.getByTestId("product-row")).toContainText("Hair/Skin/Nails Ultra");
  await expect(page.getByTestId("bottle-unchecked")).toHaveCount(0);
  const [record] = await saved(page);
  expect(record.product.bottle_check).toMatchObject({ method: "by_eye" });
});

test("a barcode that belongs to another label offers that label", async ({ page }) => {
  await pickByName(page);
  await page.getByTestId("bottle-barcode-input").fill(B_COMPLEX_BARCODE);
  await page.getByTestId("bottle-barcode-check").click();

  const other = page.getByTestId("bottle-other-label");
  await expect(other).toContainText("That barcode belongs to a different label");
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "unchecked");
  await other.getByRole("button", { name: /Use B-Complex/u }).click();

  // The other label opens in its place, already checked by the barcode just typed.
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue("B-Complex");
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "barcode");
});

test("photos of the bottle show only the lines that differ, and one tap settles them", async ({ page }) => {
  await readPhotosAsLaterPrinting(page);
  await pickByName(page);
  const panel = page.getByTestId("bottle-check");

  // No label carries this barcode: the closest match by name is what we have.
  await page.getByTestId("bottle-barcode-input").fill(NO_SUCH_BARCODE);
  await page.getByTestId("bottle-barcode-check").click();
  await expect(panel).toContainText("We don't have your exact bottle");
  await expect(panel).toContainText("this is the closest match by name, entered in Nov 2022");
  await expect(page.getByTestId("bottle-photo")).toHaveText("Take or choose photos");

  await page.getByTestId("bottle-photo-input").setInputFiles(await photoOfBottle(page));
  await expect(panel).toHaveAttribute("data-state", "comparing", { timeout: 30_000 });
  await expect(page.getByTestId("bottle-summary")).toHaveText("10 of this label's 14 lines match your photos. 5 to look at.");

  // Three lines to settle, each beside the person's own picture of it.
  const differences = page.getByTestId("bottle-difference");
  await expect(differences).toHaveCount(3);
  const biotin = differences.filter({ hasText: "Biotin" });
  await expect(biotin).toHaveAttribute("data-kind", "amount");
  await expect(biotin).toContainText("Database label: 6,000 mcg. Your bottle: 5,000 mcg.");
  await expect(biotin.getByTestId("line-crop")).toBeVisible();
  await expect(biotin.getByRole("button", { name: "Use 5,000 mcg", exact: true })).toHaveAttribute("aria-pressed", "true");
  const zinc = differences.filter({ hasText: "Zinc" });
  await expect(zinc).toContainText("Database label: 30 mg. Your bottle: 25 mg.");
  const d3 = differences.filter({ hasText: "Vitamin D3" });
  await expect(d3).toHaveAttribute("data-kind", "added");
  await expect(d3).toContainText("On your bottle (25 mcg), not on the database label.");

  // An amount the photo could not show stays as the label has it, and says so.
  const unread = page.getByTestId("bottle-unread");
  await expect(unread).toContainText("One amount we couldn't read");
  await expect(unread).toContainText("Manganese (as Manganese Citrate): the label says 2 mg");

  // A label line in no photo is never assumed gone: the check waits for an answer.
  const missing = page.getByTestId("bottle-missing");
  await expect(missing).toContainText("One line on this label isn't in your photos");
  await expect(missing).toContainText("PABA 150 mg");
  const apply = page.getByTestId("bottle-apply");
  await expect(apply).toBeDisabled();
  await expect(page.getByTestId("bottle-waiting")).toBeVisible();
  await missing.getByRole("button", { name: "It's not on my bottle", exact: true }).click();
  await expect(apply).toBeEnabled();
  await expect(apply).toHaveText("Update 4 lines to match my bottle");

  // The person can keep the label's side of any line.
  await zinc.getByRole("button", { name: "Keep 30 mg", exact: true }).click();
  await expect(apply).toHaveText("Update 3 lines to match my bottle");
  await zinc.getByRole("button", { name: "Use 25 mg", exact: true }).click();
  await apply.click();

  await expect(panel).toHaveAttribute("data-state", "photo");
  await expect(page.getByTestId("bottle-checked")).toHaveText("Checked against your photo of the bottle.");
  await expect(page.getByTestId("bottle-outcome")).toHaveText("4 lines updated to match your bottle.");

  // The editor now holds the bottle's facts.
  await page.getByText(/^Ingredients \(\d+\)$/u).click();
  const amountOf = (name: string) => page.getByTestId("ingredient").filter({ has: page.locator(`input[value="${name}"]`) }).getByLabel(/amount$/u);
  await expect(amountOf("Biotin")).toHaveValue("5000");

  // Undoing the check takes its changes back with it: an unchecked item never carries
  // amounts the database label does not have.
  await expect(page.getByTestId("bottle-undo")).toHaveText("Undo, and go back to the label's amounts");
  await page.getByTestId("bottle-undo").click();
  await expect(panel).toHaveAttribute("data-state", "unchecked");
  await expect(amountOf("Biotin")).toHaveValue("6000");
  await expect(amountOf("PABA")).toHaveValue("150");
  await expect(page.locator('input[value="Vitamin D3 (as cholecalciferol)"]')).toHaveCount(0);

  // Checked again, the same photo gives the same answer.
  await page.getByTestId("bottle-photo-input").setInputFiles(await photoOfBottle(page));
  await expect(panel).toHaveAttribute("data-state", "comparing", { timeout: 30_000 });
  await missing.getByRole("button", { name: "It's not on my bottle", exact: true }).click();
  await apply.click();
  await expect(panel).toHaveAttribute("data-state", "photo");
  await expect(amountOf("Biotin")).toHaveValue("5000");
  await expect(amountOf("Zinc (as zinc citrate)")).toHaveValue("25");
  await expect(amountOf("Vitamin D3 (as cholecalciferol)")).toHaveValue("25");
  await expect(amountOf("Manganese (as Manganese Citrate)")).toHaveValue("2");
  await expect(page.locator('input[value="PABA"]')).toHaveCount(0);

  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  await expect(page.getByTestId("bottle-unchecked")).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("medtracker.products") ?? "");
  const [record] = JSON.parse(stored);
  expect(record.product).toMatchObject({ facts_confirmed: true, bottle_check: { method: "photo" }, label_reference: { id: "277703" } });
  const names = record.product.ingredients.map((n: { name: string }) => n.name);
  expect(names).toContain("Vitamin D3 (as cholecalciferol)");
  expect(names).not.toContain("PABA");
  // The photo was read and discarded: nothing of it is kept (§8).
  expect(stored).not.toContain("data:image");
  expect(stored.length).toBeLessThan(40_000);
});

test("an unchecked item says so on the list and the summary, and is checked from the list", async ({ page }) => {
  await readPhotosAsLaterPrinting(page);
  await pickByName(page);
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);

  // The list and the printed summary both say where the amounts came from.
  await expect(page.getByTestId("bottle-unchecked")).toHaveText("From a 2022 database label, not checked against your bottle");
  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-view")).toContainText("from a 2022 database label, not checked against the bottle");

  // Its details lead with the check.
  await page.goto("/medications");
  await page.getByTestId("product-row").click();
  await expect(page.getByTestId("bottle-unchecked-detail")).toHaveText("These amounts are from a 2022 database label, not checked against your bottle. Labels change between printings.");
  await page.getByTestId("check-bottle").click();
  const panel = page.getByTestId("bottle-check");
  await expect(panel).toHaveAttribute("data-state", "unchecked");

  await page.getByTestId("bottle-photo-input").setInputFiles(await photoOfBottle(page));
  await expect(panel).toHaveAttribute("data-state", "comparing", { timeout: 30_000 });
  // PABA may simply be out of frame: saying it is on the bottle keeps it.
  await page.getByTestId("bottle-missing").getByRole("button", { name: "It is on my bottle", exact: true }).click();
  await expect(page.getByTestId("bottle-apply")).toHaveText("Update 3 lines to match my bottle");
  await page.getByTestId("bottle-apply").click();
  await expect(panel).toHaveAttribute("data-state", "photo");

  // The person settled each line beside their own photo; saving does not ask again.
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "Confirm clinical changes" })).toHaveCount(0);
  await expect(page.getByTestId("bottle-checked-detail")).toHaveText("Checked against your photo of the bottle.");
  await expect(page.getByTestId("check-bottle")).toHaveCount(0);
  // Reopened later, there is no "before" to go back to: the person checks again instead.
  await page.getByRole("button", { name: "Edit details", exact: true }).click();
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "photo");
  await expect(page.getByTestId("bottle-undo")).toHaveCount(0);
  await expect(page.getByTestId("bottle-check").getByRole("button", { name: "Check again with a photo", exact: true })).toBeVisible();
  const [record] = await saved(page);
  expect(record.product.bottle_check).toMatchObject({ method: "photo" });
  const amounts = Object.fromEntries(record.product.ingredients.map((n: { name: string; amount: { value: number | null } }) => [n.name, n.amount.value]));
  expect(amounts).toMatchObject({ Biotin: 5000, PABA: 150, "Vitamin D3 (as cholecalciferol)": 25, "Manganese (as Manganese Citrate)": 2 });

  await page.goto("/sheet");
  await expect(page.getByTestId("sheet-view")).not.toContainText("not checked against the bottle");
  await expect(page.getByTestId("sheet-view")).toContainText("Vitamin D3 (as cholecalciferol)");
});

test("other ingredients cut off in a photo are kept, and a new one is added", async ({ page }) => {
  // The same read, plus the part of the other-ingredients list this photo shows:
  // one name the label has, reworded, and one it does not. The rest of the
  // label's list runs around the side of the bottle.
  await page.route("**/api/extract", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const response = await route.fetch({ postData: JSON.stringify({ ...body, fixtureKey: "hsn-bottle" }) });
    const read = await response.json();
    const other = (name: string) => ({ ...read.extraction.ingredients[0], name, matched_registry_substance: null,
      amount: { value: null, unit: null }, quantity_status: "not_declared", label_section: "other",
      provenance: { method: "seed_fixture", source_text: name, has_source_evidence: true } });
    read.extraction.ingredients.push(other("Potato Starches (non-GMO)"), other("Rice Flour"));
    await route.fulfill({ response, json: read });
  });
  await pickByName(page);
  const panel = page.getByTestId("bottle-check");
  await page.getByTestId("bottle-photo-input").setInputFiles(await photoOfBottle(page));
  await expect(panel).toHaveAttribute("data-state", "comparing", { timeout: 30_000 });

  const differences = page.getByTestId("bottle-difference");
  // What the bottle adds is added unless the person leaves it out.
  const added = differences.and(page.locator("[data-kind=other_added]"));
  await expect(added).toContainText("Other ingredients on your bottle");
  await expect(added).toContainText("On your bottle's list, not on the database label: Rice Flour.");
  await expect(added.getByRole("button", { name: "Add it", exact: true })).toHaveAttribute("aria-pressed", "true");
  // What the photo does not show is kept unless the person says it is gone; the reworded name is not listed.
  const unseen = differences.and(page.locator("[data-kind=other_unseen]"));
  await expect(unseen).toContainText("Other ingredients not in your photos");
  await expect(unseen).toContainText("Vegetarian Capsule");
  await expect(unseen).toContainText("Ascorbyl Palmitate");
  await expect(unseen).not.toContainText("Potato Starch");
  await expect(unseen).toContainText("This list wraps around the bottle, so a photo often cuts part of it off. They are kept unless you say otherwise.");
  await expect(unseen.getByRole("button", { name: "Keep them", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(unseen.getByRole("button", { name: "They're not on my bottle", exact: true })).toHaveAttribute("aria-pressed", "false");

  await panel.screenshot({ path: "test-results/bottle-other-ingredients.png" });
  await page.getByTestId("bottle-missing").getByRole("button", { name: "It is on my bottle", exact: true }).click();
  // Biotin, zinc, the new vitamin D3 line and Rice Flour; the unseen names change nothing.
  await expect(page.getByTestId("bottle-apply")).toHaveText("Update 4 lines to match my bottle");
  await page.getByTestId("bottle-apply").click();
  await expect(panel).toHaveAttribute("data-state", "photo");
  await page.getByRole("button", { name: "Save to my list", exact: true }).click();
  await expect(page).toHaveURL(/\/medications\?added=/);
  const [record] = await saved(page);
  const others = record.product.ingredients.filter((n: { label_section: string }) => n.label_section === "other").map((n: { name: string }) => n.name);
  expect(others).toHaveLength(4);
  expect(others.slice(1)).toEqual(["Potato Starch", "Ascorbyl Palmitate", "Rice Flour"]);
  expect(others[0]).toContain("Vegetarian Capsule");
});

test("a photo that cannot be read says why and checks nothing", async ({ page }) => {
  await page.route("**/api/extract", (route) =>
    route.fulfill({ status: 502, json: { error: "Claude Code isn't signed in on this computer. Run `claude` in a terminal, sign in, and try the photo again." } }));
  await pickByName(page);
  await page.getByTestId("bottle-photo-input").setInputFiles(await photoOfBottle(page));
  await expect(page.getByTestId("bottle-error")).toContainText("Claude Code isn't signed in on this computer.");
  await expect(page.getByTestId("bottle-check")).toHaveAttribute("data-state", "unchecked");
  await expect(page.getByTestId("bottle-unchecked-save")).toBeVisible();
});
