import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GharAudit AI — Inspect. Verify. Protect.",
  description:
    "Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F7F4] text-[#18231F] antialiased">
        {children}
      </body>
    </html>
  );
}
