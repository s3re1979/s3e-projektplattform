import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "S3E Projektplattform",
  description: "Stempel-App, Bautagesbericht und Management-Dashboard von S3 Real Estate Engineering",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "S3E Stempel", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f3d5e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
