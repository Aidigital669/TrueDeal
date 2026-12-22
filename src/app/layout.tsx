import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import VisitorTracker from "@/components/telemetry/VisitorTracker";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://truedeal.in"),
  title: "TrueDeal Marketplace",
  description: "The premium marketplace for independent businesses, discerning buyers, and professional services.",
  icons: {
    icon: "/Logoo.png",
    apple: "/Logoo.png",
  },
  openGraph: {
    images: [{ url: "/Logoo.png" }],
  },
  other: {
    "business-profile-verification": "aQBSflTMxTG_fdJI-2nj3rnr0zV1zG7FA5M_TT3gIsk",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <VisitorTracker />
        {children}
      </body>
    </html>
  );
}

