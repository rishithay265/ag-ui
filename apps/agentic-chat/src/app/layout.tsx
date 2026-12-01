import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AG-UI Agentic Chat · Neon AI Gateway",
  description: "Minimalistic agentic AI application built on AG-UI and Neon AI Gateway",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full overflow-hidden antialiased">{children}</body>
    </html>
  );
}
