"use client";
import { useState, type ReactNode } from "react";
import { labelImageUrls } from "@/lib/labels/urls";
import { LabelViewer } from "./LabelViewer";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * The published label a product was filled in from: the database's own scan
 * as a thumbnail that opens full size in the label viewer, and which label it
 * is. Shown when the label is picked on `/add` and again on the saved product,
 * so the person can compare it with their bottle at any time. If the thumbnail
 * does not load, the button stands alone; the viewer says so when the scan
 * itself cannot be shown.
 */
export function LabelSource({
  id,
  entryDate,
  name,
  lead = "From",
  testId = "label-source",
  children,
}: {
  /** The label's id in the NIH Dietary Supplement Label Database. */
  id: string;
  entryDate: string | null;
  name: string;
  /** "From" while adding; "Added from" on a saved product. */
  lead?: string;
  testId?: string;
  children?: ReactNode;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [viewing, setViewing] = useState(false);
  const date = entryDate ? new Date(entryDate) : null;
  const dated = date && !Number.isNaN(date.getTime()) ? ` (${MONTH.format(date)} label)` : "";
  return <div data-testid={testId} className="flex flex-col gap-3 rounded-md bg-accent p-4 text-sm">
    <button type="button" data-testid="label-image" onClick={() => setViewing(true)}
      className="flex min-h-11 flex-col justify-center gap-1 self-start rounded text-left font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      {/* DSLD's own scan, a few KB; next/image would proxy a third-party file for no gain. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!imageFailed && <img src={labelImageUrls(id).thumbnail} alt="" width={400} height={121} onError={() => setImageFailed(true)}
        className="h-auto w-full max-w-[400px] rounded border border-border bg-background" />}
      <span>Open the full-size label</span>
    </button>
    <p>{lead} the NIH Supplement Label Database{dated}.</p>
    {children}
    {viewing && <LabelViewer id={id} name={name} onClose={() => setViewing(false)} />}
  </div>;
}
