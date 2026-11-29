/** Geometry for the label viewer, kept apart from the component so it can be tested. */

export type Rotation = 0 | 90 | 180 | 270;
export interface Size {
  width: number;
  height: number;
}
/** A point as fractions (0 to 1) of the picture as it is currently turned. */
export interface Point {
  x: number;
  y: number;
}

export const ZOOM_STEP = 1.5;

export function isRotation(value: unknown): value is Rotation {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

/** A quarter turn clockwise (1) or counter-clockwise (-1). */
export function turn(rotation: Rotation, direction: 1 | -1): Rotation {
  return ((rotation + direction * 90 + 360) % 360) as Rotation;
}

/** The space the picture takes up once turned. */
export function turnedSize(image: Size, rotation: Rotation): Size {
  return rotation % 180 === 0 ? image : { width: image.height, height: image.width };
}

/** Where a point of the picture ends up after a quarter turn. */
export function turnPoint(point: Point, direction: 1 | -1): Point {
  return direction === 1 ? { x: 1 - point.y, y: point.x } : { x: point.y, y: 1 - point.x };
}

/**
 * The scale a label opens at: as wide as the window, never enlarged past its
 * own pixels. A long strip is then seen whole; the same strip stood on end
 * is readable at once and scrolls down, like a page.
 */
export function fitScale(image: Size, width: number, rotation: Rotation): number {
  const turned = turnedSize(image, rotation);
  if (!turned.width || !width) return 1;
  return Math.min(width / turned.width, 1);
}

/** The scale at which the whole turned picture is in view: as far out as zoom goes. */
export function wholeScale(image: Size, viewport: Size, rotation: Rotation): number {
  const turned = turnedSize(image, rotation);
  const fit = fitScale(image, viewport.width, rotation);
  if (!turned.height || !viewport.height) return fit;
  return Math.min(fit, viewport.height / turned.height);
}

/** Far enough in to read fine print on a small screen, never absurdly far. */
export function maxScale(fit: number): number {
  return Math.max(3, fit * 4);
}

/**
 * A requested scale, held between "the whole label is in view" and the
 * maximum. Null means the opening fit, so the picture keeps fitting when the
 * window changes size.
 */
export function clampScale(scale: number, fit: number, whole: number): number | null {
  const held = Math.min(Math.max(scale, Math.min(whole, fit)), maxScale(fit));
  return Math.abs(held / fit - 1) < 0.01 ? null : held;
}

/** The window never shrinks below this, so the controls and a failure message have room. */
const MIN_CANVAS_HEIGHT = 220;
/**
 * How tall the picture area should be: just tall enough for the turned label
 * at the window's width, so a long strip gets a short window and the same
 * label stood on end gets a tall one, up to what the screen allows.
 */
export function canvasHeight(image: Size, rotation: Rotation, width: number, maxHeight: number): number {
  const floor = Math.min(MIN_CANVAS_HEIGHT, maxHeight);
  const turned = turnedSize(image, rotation);
  if (!turned.width || !turned.height || !width) return floor;
  const ideal = turned.height * fitScale(image, width, rotation);
  return Math.round(Math.max(floor, Math.min(ideal, maxHeight)));
}

/**
 * How a label was last left. Zoom is a multiple of the opening fit (null
 * when it is simply that), so it means the same on a phone and a wide screen;
 * `centre` is the spot of the turned label that sat in the middle.
 */
export interface SavedView {
  rotation: Rotation;
  zoom: number | null;
  centre: Point;
}

const MIDDLE: Point = { x: 0.5, y: 0.5 };
export const DEFAULT_VIEW: SavedView = { rotation: 0, zoom: null, centre: MIDDLE };

const fraction = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5);

/** The spot of a box that sits under a point, as fractions held within the box. */
export function spotIn(box: { left: number; top: number; width: number; height: number }, x: number, y: number): Point {
  if (!box.width || !box.height) return MIDDLE;
  return { x: fraction((x - box.left) / box.width), y: fraction((y - box.top) / box.height) };
}

/** A stored view, read defensively: anything unexpected falls back to the default. */
export function parseView(value: unknown): SavedView {
  if (typeof value !== "object" || value === null) return DEFAULT_VIEW;
  const { rotation, zoom, x, y } = value as Record<string, unknown>;
  const zoomed = typeof zoom === "number" && Number.isFinite(zoom) && zoom > 0 && zoom !== 1;
  return {
    rotation: isRotation(rotation) ? rotation : 0,
    zoom: zoomed ? zoom : null,
    centre: zoomed ? { x: fraction(x), y: fraction(y) } : MIDDLE,
  };
}

/** What to store for a view, or null when it is the default and needs no entry. */
export function serializeView(view: SavedView): { rotation: Rotation; zoom?: number; x?: number; y?: number } | null {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  if (view.zoom === null) return view.rotation === 0 ? null : { rotation: view.rotation };
  return { rotation: view.rotation, zoom: round(view.zoom), x: round(view.centre.x), y: round(view.centre.y) };
}
