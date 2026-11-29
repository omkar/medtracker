import type { Metadata } from "next";
import { PageFrame } from "@/components/shell/PageFrame";
import { ProductList } from "@/components/list/ProductList";

export const metadata: Metadata = {
  title: "My list — medtracker",
};

/**
 * My list route (/medications) (§5.4, §5.5). Thin server shell around the client list,
 * which reads the anonymous-first localStorage store the add flow writes.
 */
export default function HomePage() {
  return (
    <PageFrame width="wide">
      <ProductList />
    </PageFrame>
  );
}
