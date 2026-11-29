import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW, canvasHeight, clampScale, fitScale, isRotation, maxScale, parseView, serializeView, spotIn, turn, turnPoint, turnedSize, wholeScale } from "./viewerMath";

describe("label viewer geometry", () => {
  const strip = { width: 2790, height: 846 };

  it("turns in quarter steps, both ways, and wraps", () => {
    expect(turn(0, 1)).toBe(90);
    expect(turn(270, 1)).toBe(0);
    expect(turn(0, -1)).toBe(270);
    expect(isRotation(180)).toBe(true);
    expect(isRotation(45)).toBe(false);
    expect(isRotation("90")).toBe(false);
  });

  it("opens a label as wide as the window, never enlarged", () => {
    const phone = { width: 375, height: 600 };
    expect(turnedSize(strip, 90)).toEqual({ width: 846, height: 2790 });
    expect(fitScale(strip, phone.width, 0)).toBeCloseTo(375 / 2790);
    // Stood on end it is readable at once and runs off the bottom, like a page...
    expect(fitScale(strip, phone.width, 90)).toBeCloseTo(375 / 846);
    // ...and zooming out goes as far as the whole label.
    expect(wholeScale(strip, phone, 90)).toBeCloseTo(600 / 2790);
    expect(wholeScale(strip, phone, 0)).toBeCloseTo(375 / 2790);
    // A wide screen shows the scan's own pixels rather than blowing them up.
    expect(fitScale(strip, 1150, 90)).toBe(1);
    // Before the picture or the window has a size there is nothing to fit.
    expect(fitScale({ width: 0, height: 0 }, 375, 0)).toBe(1);
  });

  it("sizes the window to the label: short for a strip, tall once turned", () => {
    expect(canvasHeight(strip, 0, 1150, 740)).toBe(Math.round(846 * (1150 / 2790)));
    expect(canvasHeight(strip, 90, 1150, 740)).toBe(740);
    // Never too short for the controls and a message, even before the picture loads.
    expect(canvasHeight(strip, 0, 364, 700)).toBe(220);
    expect(canvasHeight({ width: 0, height: 0 }, 0, 364, 700)).toBe(220);
    expect(canvasHeight(strip, 0, 364, 150)).toBe(150);
  });

  it("keeps the same spot of the label in view across a turn", () => {
    // The top-right corner goes to the bottom-right when turned clockwise.
    expect(turnPoint({ x: 1, y: 0 }, 1)).toEqual({ x: 1, y: 1 });
    expect(turnPoint({ x: 1, y: 0 }, -1)).toEqual({ x: 0, y: 0 });
    const spot = { x: 0.7, y: 0.2 };
    const back = turnPoint(turnPoint(spot, 1), -1);
    expect(back.x).toBeCloseTo(spot.x);
    expect(back.y).toBeCloseTo(spot.y);
  });

  it("holds zoom between the whole label and a readable maximum", () => {
    const fit = 0.43;
    const whole = 0.215;
    expect(clampScale(fit, fit, whole)).toBeNull();
    expect(clampScale(fit * 1.005, fit, whole)).toBeNull();
    expect(clampScale(1, fit, whole)).toBe(1);
    expect(clampScale(0.3, fit, whole)).toBe(0.3);
    expect(clampScale(0.05, fit, whole)).toBe(whole);
    expect(clampScale(50, fit, whole)).toBe(3);
    // When the whole label already fits, zooming out lands back on the fit.
    expect(clampScale(0.05, 0.134, 0.134)).toBeNull();
    expect(maxScale(1)).toBe(4);
  });

  it("stores a view only when it differs from how a label opens", () => {
    expect(serializeView(DEFAULT_VIEW)).toBeNull();
    expect(serializeView({ rotation: 90, zoom: null, centre: { x: 0.2, y: 0.9 } })).toEqual({ rotation: 90 });
    expect(serializeView({ rotation: 0, zoom: 2.34567, centre: { x: 0.25, y: 0.61234 } })).toEqual({ rotation: 0, zoom: 2.346, x: 0.25, y: 0.612 });
    const view = { rotation: 90 as const, zoom: 0.5, centre: { x: 0.5, y: 0.75 } };
    expect(parseView(serializeView(view))).toEqual(view);
  });

  it("reads a stored view defensively", () => {
    expect(parseView(undefined)).toEqual(DEFAULT_VIEW);
    expect(parseView("90")).toEqual(DEFAULT_VIEW);
    expect(parseView({ rotation: 45, zoom: "big" })).toEqual(DEFAULT_VIEW);
    expect(parseView({ rotation: 270, zoom: -3, x: 9 })).toEqual({ rotation: 270, zoom: null, centre: { x: 0.5, y: 0.5 } });
    // A place outside the label is pulled back onto it.
    expect(parseView({ rotation: 0, zoom: 2, x: 7, y: -1 })).toEqual({ rotation: 0, zoom: 2, centre: { x: 1, y: 0 } });
    expect(spotIn({ left: 100, top: 50, width: 200, height: 100 }, 150, 125)).toEqual({ x: 0.25, y: 0.75 });
    expect(spotIn({ left: 0, top: 0, width: 0, height: 0 }, 5, 5)).toEqual({ x: 0.5, y: 0.5 });
  });
});
