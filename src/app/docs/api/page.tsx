import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata = {
  title: "API & Integration Docs | TrueDeal Marketplace",
};

export default function ApiDocsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-gray-900 font-sans">
      <Header />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-12 space-y-6">
        <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-xs space-y-5">
          <h1 className="text-3xl font-black tracking-tight text-gray-900">
            TrueDeal Platform Endpoints
          </h1>
          <p className="text-sm text-gray-600">
            Core runtime and catalog endpoints powering TrueDeal Marketplace.
          </p>
          <div className="space-y-3 text-xs font-mono bg-gray-950 text-gray-100 rounded-2xl p-5 overflow-x-auto">
            <div>GET  /api/db-status — Live Prisma 8 PostgreSQL health & row counts</div>
            <div>POST /api/search-listings — Natural-language product & vendor search</div>
            <div>POST /api/scrape-pdf — Authenticated seller PDF extraction & catalog import</div>
            <div>GET  /portfolio/[slug] — Public verified merchant storefront</div>
          </div>
          <div className="pt-2">
            <Link href="/connect" className="text-xs font-bold text-indigo-600 hover:underline">
              Go to Import &amp; Scraper Console →
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
