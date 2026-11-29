import type { Metadata } from "next";
import "./globals.css";
import { AppHeader } from "@/components/shell/AppHeader";

export const metadata: Metadata = {
  title: "medtracker",
  description:
    "Keep one list of your prescriptions, over-the-counter medicines and supplements, and print it.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AppHeader />
        {children}
      </body>
    </html>
  );
}
