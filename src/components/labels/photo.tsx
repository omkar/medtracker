"use client";

import { useEffect, useRef } from "react";
import type { LineBox } from "@/lib/extraction/types";

/**
 * A person's photo of their bottle, held in memory only for as long as the
 * bottle check is open (docs/PLAN.md §8: images are never stored). The photo
 * is scaled down in the browser before it is sent to be read, and the same
 * pixels are kept so a line can be shown beside what was read from it.
 */

export interface PreparedPhoto {
  /** JPEG bytes as base64 (no data: prefix), for the reader. */
  base64: string;
  mediaType: "image/jpeg";
  /** An in-memory URL of the same picture. Revoke it when the check closes. */
  url: string;
  width: number;
  height: number;
}

/** Long edge sent to the reader: enough for small label print, well under the 5 MB limit. */
const MAX_EDGE = 2200;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("That photo couldn't be opened."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
  });
}

/** Decode a chosen photo upright, scale it down and re-encode it as a JPEG. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`${file.name || "That photo"} couldn't be opened. Try a JPEG or PNG photo.`);
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("That photo couldn't be prepared. Try another one.");
  return { base64: await toBase64(blob), mediaType: "image/jpeg", url: URL.createObjectURL(blob), width, height };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * One line of the person's photo: the band around `box`, with a little of its
 * neighbours for context, turned so the text reads upright. Drawn on a canvas
 * from the in-memory picture; nothing is uploaded or saved.
 */
export function LineCrop({ photo, box, turn, label }: {
  photo: PreparedPhoto;
  box: LineBox;
  /** Degrees clockwise the photo must be turned to read upright. */
  turn: 0 | 90 | 180 | 270;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      const canvas = ref.current;
      if (cancelled || !canvas) return;
      // A line's own height above and below it; a sliver either side.
      const sideways = turn % 180 !== 0;
      const padX = sideways ? Math.max(box.w * 0.6, 0.012) : 0.03;
      const padY = sideways ? 0.03 : Math.max(box.h * 0.6, 0.012);
      const left = clamp01(box.x - padX) * image.naturalWidth;
      const top = clamp01(box.y - padY) * image.naturalHeight;
      const w = clamp01(box.x + box.w + padX) * image.naturalWidth - left;
      const h = clamp01(box.y + box.h + padY) * image.naturalHeight - top;
      canvas.width = Math.round(sideways ? h : w);
      canvas.height = Math.round(sideways ? w : h);
      const ctx = canvas.getContext("2d")!;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((turn * Math.PI) / 180);
      ctx.drawImage(image, left, top, w, h, -w / 2, -h / 2, w, h);
    };
    image.src = photo.url;
    return () => { cancelled = true; };
  }, [photo.url, box.x, box.y, box.w, box.h, turn]);
  return <canvas ref={ref} role="img" aria-label={label} data-testid="line-crop"
    className="block h-auto max-h-36 w-auto max-w-full rounded border border-border bg-background" />;
}
