import type { Metadata } from "next";
import { PageFrame } from "@/components/shell/PageFrame";
import { ExtractFlow } from "@/components/extract/ExtractFlow";

export const metadata: Metadata = {
  title: "Scan a label — medtracker",
};

/**
 * Extraction review route (§5.2). Thin server shell around the client flow,
 * which posts to the extraction endpoint and lets the user review and correct
 * the parsed label before it is saved (anonymous-first localStorage, §7).
 */
export default function ExtractPage() {
  return (
    <PageFrame width="narrow">
      <ExtractFlow />
    </PageFrame>
  );
}
