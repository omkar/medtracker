import type { Metadata } from "next";
import { PageFrame } from "@/components/shell/PageFrame";
import { AddFlow } from "@/components/add/AddFlow";

export const metadata: Metadata = {
  title: "Add a medication — medtracker",
};

/**
 * Manual add route (§5.1). The flow itself is a client component; this route is
 * a thin server shell so the page stays static and fast (perf budget §7.2).
 */
export default function AddPage() {
  return (
    <PageFrame width="narrow">
      <AddFlow />
    </PageFrame>
  );
}
