import { describe, expect, it } from "vitest";
import { pluralUnit } from "./forms";

describe("pluralUnit", () => {
  it("spells irregular plurals and leaves single units alone", () => {
    expect(pluralUnit("gummy", 2)).toBe("gummies");
    expect(pluralUnit("gummy", 1)).toBe("gummy");
    expect(pluralUnit("capsule", 2)).toBe("capsules");
    expect(pluralUnit("patch", 2)).toBe("patches");
    expect(pluralUnit("mL", 5)).toBe("mL");
  });
});
