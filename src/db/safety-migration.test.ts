import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { it, expect } from "vitest";

it("upgrades a populated original database without changing clinical facts", async () => {
  const client = new PGlite();
  try {
    const journal = JSON.parse(
      await readFile("drizzle/meta/_journal.json", "utf8"),
    );
    await client.exec(
      await readFile(`drizzle/${journal.entries[0].tag}.sql`, "utf8"),
    );
    await client.exec(`INSERT INTO person (id, created_at) VALUES ('p', '2026-09-04');
      INSERT INTO product (id, person_id, label_name, kind, form, source, consumer_medication_bucket, ingredients)
      VALUES ('m', 'p', 'Legacy injection label', 'rx', 'tablet', 'extraction', '{"display_name":"Legacy injection label","release_bucket":"standard","confidence":1}', '[]');
      INSERT INTO regimen (product_id, dose_quantity, dose_unit, schedule, notes) VALUES ('m', 1, 'tablet', 'daily', 'Original directions');`);
    for (const entry of journal.entries.slice(1))
      await client.exec(await readFile(`drizzle/${entry.tag}.sql`, "utf8"));
    const result = await client.query(
      "SELECT form, strength, facts_confirmed, active, dose_quantity, schedule, confirmed, notes FROM product JOIN regimen ON product.id = regimen.product_id",
    );
    expect(result.rows).toEqual([
      {
        form: "tablet",
        strength: null,
        facts_confirmed: false,
        active: true,
        dose_quantity: 1,
        schedule: "daily",
        confirmed: false,
        notes: "Original directions",
      },
    ]);
    await client.exec(
      "UPDATE product SET form = NULL; UPDATE regimen SET dose_quantity = NULL, dose_unit = NULL, schedule = NULL, prn = NULL;",
    );
    expect(
      (await client.query("SELECT dose_quantity, schedule FROM regimen")).rows,
    ).toEqual([{ dose_quantity: null, schedule: null }]);
  } finally {
    await client.close();
  }
});
