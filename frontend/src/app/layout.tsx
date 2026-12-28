import type { Metadata, Viewport } from "next";
import AppShell from "@/components/AppShell";
import PwaRegistrar from "@/components/PwaRegistrar";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#143A2E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "GharAudit AI — Property Maintenance & Quotation Audits",
  description:
    "Audit property repair quotations against Telangana Schedule of Rates with photo verification.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GharAudit AI",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml", sizes: "192x192" },
      { url: "/icons/icon-512.svg", type: "image/svg+xml", sizes: "512x512" },
    ],
    apple: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F7F4] text-[#18231F] antialiased">
        <PwaRegistrar />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
