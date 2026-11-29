import { describe, expect, it } from "vitest";
import { Regimen } from "./regimen";
import { regimenFixtures } from "../fixtures/regimens";

describe("Regimen (§6)", () => {
  it("validates every regimen fixture", () => {
    for (const regimen of regimenFixtures) {
      expect(Regimen.safeParse(regimen).success).toBe(true);
    }
  });

  it("requires prn = true for an as_needed schedule", () => {
    const bad = { product_id: "p1", dose_quantity: 1, dose_unit: "capsule", schedule: "as_needed" as const, prn: false };
    expect(Regimen.safeParse(bad).success).toBe(false);
  });

  it("applies permissive defaults so a minimally-filled regimen validates (skippable step, §5.5)", () => {
    const parsed = Regimen.parse({ product_id: "p1", dose_quantity: 1, dose_unit: "tablet", schedule: "daily" });
    expect(parsed.prn).toBeNull();
    expect(parsed.confirmed).toBe(false);
    expect(parsed.timing).toBeNull();
    expect(parsed.start_date).toBeNull();
  });
});
