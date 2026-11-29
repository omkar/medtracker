import { describe, expect, it } from "vitest";
import {
  AGGREGATION_COMPLETENESS_VALUES,
  QUANTITY_STATUS_VALUES,
  QuantityStatus,
  RELEASE_BUCKET_VALUES,
  ReleaseBucket,
  SIGNIFICANCE_TIER_VALUES,
} from "./enums";

describe("enums (§6)", () => {
  it("QuantityStatus has exactly 11 values including the blend-child status", () => {
    expect(QUANTITY_STATUS_VALUES).toHaveLength(11);
    expect(QUANTITY_STATUS_VALUES).toContain("included_in_parent_total_not_declared");
    expect(new Set(QUANTITY_STATUS_VALUES).size).toBe(11);
    expect(QuantityStatus.parse("declared_exact")).toBe("declared_exact");
    expect(() => QuantityStatus.parse("made_up")).toThrow();
  });

  it("ReleaseBucket carries the six carried-verbatim values", () => {
    expect([...RELEASE_BUCKET_VALUES].sort()).toEqual(
      [
        "delayed_release",
        "enteric_coated",
        "extended_release",
        "liquid",
        "standard",
        "unknown",
      ].sort(),
    );
    expect(ReleaseBucket.parse("extended_release")).toBe("extended_release");
  });

  it("SignificanceTier is the four §4.2 tiers", () => {
    expect([...SIGNIFICANCE_TIER_VALUES]).toEqual(["rx", "notable", "routine", "minor"]);
  });

  it("AggregationCompleteness covers exact / partial_unknown / units_not_combined (§5.3)", () => {
    expect([...AGGREGATION_COMPLETENESS_VALUES]).toEqual([
      "exact",
      "partial_unknown",
      "units_not_combined",
    ]);
  });
});
