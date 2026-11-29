"use client";
import { Maximize, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { labelImageUrls, labelPageUrl, labelScanUrl } from "@/lib/labels/urls";
import { quietAction } from "@/components/shell/styles";
import { DEFAULT_VIEW, ZOOM_STEP, canvasHeight, clampScale, fitScale, maxScale, wholeScale, parseView, serializeView, spotIn, turn, turnPoint, turnedSize, type Point, type Rotation, type SavedView, type Size } from "./viewerMath";

/** How each label was last left, so it reopens turned, zoomed and placed the same way. */
const VIEW_KEY = "medtracker.labelView";
/** Space kept clear above and below the window, so the page behind stays in sight. */
const margin = (screenHeight: number) => Math.max(12, Math.round(screenHeight * 0.06));

function loadView(id: string): SavedView {
  try {
    return parseView((JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as Record<string, unknown>)[id]);
  } catch {
    return DEFAULT_VIEW;
  }
}

function storeView(id: string, view: SavedView) {
  try {
    const all = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as Record<string, unknown>;
    const entry = serializeView(view);
    if (entry) all[id] = entry;
    else delete all[id];
    localStorage.setItem(VIEW_KEY, JSON.stringify(all));
  } catch {
    // Private windows and full storage: the label simply opens as it comes.
  }
}

const tool = `${quietAction} min-w-11 px-2`;

/** The middle of what a scrolling element shows, in screen coordinates, leaving out its scrollbars. */
function middleOf(element: HTMLElement): [number, number] {
  const rect = element.getBoundingClientRect();
  return [rect.left + element.clientLeft + element.clientWidth / 2, rect.top + element.clientTop + element.clientHeight / 2];
}

/**
 * The scanned label, in a window over the page, to check against the bottle.
 * Label scans are flattened wrap-around labels: long strips, often with the
 * facts panel printed sideways. So the window is only as tall as the label
 * needs, leaving the page in sight behind it, and the picture turns in
 * quarter steps and zooms with the buttons, a pinch, ctrl-scroll, a double
 * tap, or the + and - keys, and drags to pan. Each label reopens the way it
 * was left.
 */
export function LabelViewer({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [image, setImage] = useState<Size>({ width: 0, height: 0 });
  /** The picture area's width, and the tallest it may grow on this screen. */
  const [frame, setFrame] = useState({ width: 0, maxHeight: 0 });
  const [saved] = useState(() => loadView(id));
  const [rotation, setRotation] = useState<Rotation>(saved.rotation);
  /** Screen pixels per picture pixel; null is the opening fit, as wide as the window. */
  const [zoom, setZoom] = useState<number | null>(null);
  /** The spot of the label to put back under a screen position after a change. */
  const anchor = useRef<{ spot: Point; at: { left: number; top: number } | null } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  /** The saved zoom and place, applied once the picture's size is known. */
  const restore = useRef<SavedView | null>(saved);
  /** The view as it stands, and a pending write of it. */
  const latest = useRef<{ view: SavedView; timer: ReturnType<typeof setTimeout> | null }>({ view: saved, timer: null });

  const viewport = { width: frame.width, height: canvasHeight(image, rotation, frame.width, frame.maxHeight) };
  const fit = fitScale(image, frame.width, rotation);
  const whole = wholeScale(image, viewport, rotation);
  const scale = zoom ?? fit;
  const turned = turnedSize(image, rotation);
  const zoomed = zoom !== null;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    // The list behind must not scroll while the label is being moved around.
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const box = dialog.current;
    const view = scroller.current;
    if (!box || !view) return;
    const measure = () => {
      // Everything in the window that is not the picture: the title bar and the controls.
      const chrome = box.offsetHeight - view.offsetHeight;
      const next = { width: view.clientWidth, maxHeight: Math.max(120, window.innerHeight - 2 * margin(window.innerHeight) - chrome) };
      setFrame((now) => (now.width === next.width && now.maxHeight === next.maxHeight ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  /** Keep the current turn, zoom and place for next time; the write waits for a pause. */
  const remember = useCallback(() => {
    if (state !== "ready" || !fit) return;
    const view = scroller.current;
    const box = content.current?.getBoundingClientRect();
    const centre = zoom !== null && view && box ? spotIn(box, ...middleOf(view)) : DEFAULT_VIEW.centre;
    const pending = latest.current;
    pending.view = { rotation, zoom: zoom === null ? null : zoom / fit, centre };
    if (pending.timer) clearTimeout(pending.timer);
    pending.timer = setTimeout(() => {
      pending.timer = null;
      storeView(id, pending.view);
    }, 200);
  }, [fit, id, rotation, state, zoom]);

  useEffect(() => remember(), [remember]);

  // Closing the window must not lose a change made a moment before.
  useEffect(() => {
    const pending = latest.current;
    return () => {
      if (!pending.timer) return;
      clearTimeout(pending.timer);
      pending.timer = null;
      storeView(id, pending.view);
    };
  }, [id]);

  /** Note which spot of the label sits at a screen position (default: the middle). */
  const holdSpot = useCallback((at?: { x: number; y: number }, direction?: 1 | -1) => {
    const element = scroller.current;
    const view = element?.getBoundingClientRect();
    const box = content.current?.getBoundingClientRect();
    if (!element || !view || !box || !box.width || !box.height) return;
    const [x, y] = at ? [at.x, at.y] : middleOf(element);
    const spot = { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
    // With no position given, the spot goes back to the middle, wherever that is by then.
    anchor.current = { spot: direction ? turnPoint(spot, direction) : spot, at: at ? { left: x - view.left, top: y - view.top } : null };
  }, []);

  useLayoutEffect(() => {
    const held = anchor.current;
    const view = scroller.current;
    const box = content.current;
    anchor.current = null;
    if (!held || !view || !box) return;
    view.scrollLeft = box.offsetLeft + held.spot.x * box.offsetWidth - (held.at?.left ?? view.clientWidth / 2);
    view.scrollTop = box.offsetTop + held.spot.y * box.offsetHeight - (held.at?.top ?? view.clientHeight / 2);
  }, [zoom, rotation]);

  const zoomTo = useCallback((next: number, at?: { x: number; y: number }) => {
    holdSpot(at);
    setZoom(clampScale(next, fit, whole));
  }, [fit, holdSpot, whole]);

  const zoomToFit = useCallback(() => {
    holdSpot();
    setZoom(null);
  }, [holdSpot]);

  const rotate = useCallback((direction: 1 | -1) => {
    // A zoomed label keeps the same spot in the middle; one at its opening fit starts from its top.
    if (zoom !== null) holdSpot(undefined, direction);
    else anchor.current = { spot: { x: 0.5, y: 0 }, at: { left: (scroller.current?.clientWidth ?? 0) / 2, top: 0 } };
    const next = turn(rotation, direction);
    // A zoomed label stays at its size; a fitted one is fitted again once turned.
    if (zoom !== null) {
      const height = canvasHeight(image, next, frame.width, frame.maxHeight);
      setZoom(clampScale(zoom, fitScale(image, frame.width, next), wholeScale(image, { width: frame.width, height }, next)));
    }
    setRotation(next);
  }, [frame, holdSpot, image, rotation, zoom]);

  // Trackpad pinch arrives as ctrl+wheel, and stopping the page's own zoom
  // needs a listener that is allowed to cancel the event.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(scale * Math.exp(-event.deltaY / 200), { x: event.clientX, y: event.clientY });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [scale, zoomTo]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...pointers.current.values()];
    pinch.current = a && b ? { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale } : null;
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...pointers.current.values()];
    if (a && b && pinch.current) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomTo(pinch.current.scale * (distance / pinch.current.distance), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    } else {
      event.currentTarget.scrollLeft -= event.clientX - previous.x;
      event.currentTarget.scrollTop -= event.clientY - previous.y;
    }
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    pinch.current = null;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || state !== "ready") return;
    if (event.key === "+" || event.key === "=") zoomTo(scale * ZOOM_STEP);
    else if (event.key === "-" || event.key === "_") zoomTo(scale / ZOOM_STEP);
    else if (event.key === "0") zoomToFit();
    else if (event.key === "r") rotate(1);
    else if (event.key === "R") rotate(-1);
    else return;
    event.preventDefault();
  }

  const ready = state === "ready";
  const links = "font-medium text-primary underline underline-offset-4";
  return <dialog
    ref={dialog}
    data-testid="label-viewer"
    data-state={state}
    data-rotation={rotation}
    data-scale={scale.toFixed(3)}
    data-zoomed={zoomed}
    aria-label={`Label for ${name}`}
    onClose={onClose}
    onKeyDown={onKeyDown}
    // A click on the dimmed page around the window closes it.
    onClick={(event) => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    }}
    className="fixed inset-0 m-auto hidden h-fit max-h-none w-[min(calc(100vw-1.5rem),72rem)] max-w-none flex-col overflow-hidden rounded-lg border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/40 open:flex"
  >
    <header className="flex items-center gap-2 border-b border-border py-1 pl-4 pr-2">
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</h2>
      <a href={labelImageUrls(id).full} target="_blank" rel="noreferrer" className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
        Original PDF
      </a>
      <button type="button" className={tool} onClick={() => dialog.current?.close()} aria-label="Close label">
        <X aria-hidden className="size-5" />
      </button>
    </header>
    <div
      ref={scroller}
      data-testid="label-viewer-canvas"
      // Focusable so the arrow keys scroll a zoomed label.
      tabIndex={0}
      aria-label="Label image. Drag to move it, pinch or use the zoom buttons to enlarge it."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDoubleClick={(event) => (zoomed ? zoomToFit() : zoomTo(fit * 2.5, { x: event.clientX, y: event.clientY }))}
      onScroll={remember}
      style={{ height: viewport.height }}
      // The gutter is kept even with nothing to scroll, so a scrollbar appearing never changes the fit.
      className={`relative flex shrink-0 touch-none select-none overflow-auto overscroll-contain bg-muted [scrollbar-gutter:stable] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${zoomed ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      {state === "loading" && <p role="status" className="m-auto text-sm text-muted-foreground">Loading the label…</p>}
      {state === "failed" && <p role="alert" data-testid="label-viewer-failed" className="m-auto max-w-prose p-6 text-sm">
        This label&apos;s picture can&apos;t be shown here.{" "}
        <a href={labelImageUrls(id).full} target="_blank" rel="noreferrer" className={links}>Open the PDF</a>
        {" "}or{" "}
        <a href={labelPageUrl(id)} target="_blank" rel="noreferrer" className={links}>see it at the NIH database</a>.
      </p>}
      {state !== "failed" && <div
        ref={content}
        className={`relative m-auto shrink-0 overflow-hidden ${ready ? "" : "hidden"}`}
        style={{ width: turned.width * scale, height: turned.height * scale }}
      >
        {/* The app's own copy of the scan; next/image would re-encode a label people read for exact amounts. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={labelScanUrl(id)}
          alt={`Scanned label for ${name}`}
          draggable={false}
          onLoad={(event) => {
            const natural = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
            setImage(natural);
            setState("ready");
            // Back to the zoom and the spot this label was left at.
            const last = restore.current;
            restore.current = null;
            if (!last?.zoom || !frame.width) return;
            const height = canvasHeight(natural, rotation, frame.width, frame.maxHeight);
            const fitNow = fitScale(natural, frame.width, rotation);
            const next = clampScale(last.zoom * fitNow, fitNow, wholeScale(natural, { width: frame.width, height }, rotation));
            if (next === null) return;
            anchor.current = { spot: last.centre, at: null };
            setZoom(next);
          }}
          onError={() => setState("failed")}
          className="absolute left-1/2 top-1/2 max-w-none bg-white"
          style={{ width: image.width * scale, height: image.height * scale, transform: `translate(-50%, -50%) rotate(${rotation}deg)` }}
        />
      </div>}
    </div>
    <footer className="flex items-center justify-center gap-1 border-t border-border px-2 py-1">
      <button type="button" className={tool} disabled={!ready} onClick={() => rotate(-1)} aria-label="Rotate left">
        <RotateCcw aria-hidden className="size-5" />
      </button>
      <button type="button" className={tool} disabled={!ready} onClick={() => rotate(1)} aria-label="Rotate right">
        <RotateCw aria-hidden className="size-5" /> <span>Rotate</span>
      </button>
      <span aria-hidden className="mx-1 h-6 w-px bg-border" />
      <button type="button" className={tool} disabled={!ready || scale <= whole * 1.001} onClick={() => zoomTo(scale / ZOOM_STEP)} aria-label="Zoom out">
        <ZoomOut aria-hidden className="size-5" />
      </button>
      <button type="button" className={tool} disabled={!ready || scale >= maxScale(fit)} onClick={() => zoomTo(scale * ZOOM_STEP)} aria-label="Zoom in">
        <ZoomIn aria-hidden className="size-5" />
      </button>
      <button type="button" className={tool} disabled={!ready || !zoomed} onClick={zoomToFit} aria-label="Fit to the window">
        <Maximize aria-hidden className="size-5" /> <span>Fit</span>
      </button>
    </footer>
  </dialog>;
}
