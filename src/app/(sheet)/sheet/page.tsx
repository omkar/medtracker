import type { Metadata } from "next";
import { SUMMARY } from "@/lib/naming";
import { PageFrame } from "@/components/shell/PageFrame";
import { SheetView } from "@/components/sheet/SheetView";

export const metadata: Metadata = {
  title: `${SUMMARY.nav} · medtracker`,
};

/**
 * Summary route (the printable list, §5.4) — the hero artifact. A thin server shell around the
 * client view, which reads the localStorage store and renders the printable,
 * significance-ordered sheet with the shared print stylesheet.
 */
export default function SheetPage() {
  return (
    <PageFrame width="default">
      <SheetView />
    </PageFrame>
  );
}
