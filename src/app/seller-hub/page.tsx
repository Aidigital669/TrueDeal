import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Box, FileUp, Store } from "lucide-react";
import { getCurrentUserSession } from "@/lib/auth-actions";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata = {
  title: "Seller Hub | TrueDeal Marketplace",
};

export default async function SellerHubPage() {
  const session = await getCurrentUserSession();
  if (session?.role === "seller" || session?.role === "admin") {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-gray-900 font-sans">
      <Header />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-12 space-y-6">
        <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-xs space-y-6">
          <div className="space-y-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200 inline-block">
              TrueDeal Seller Hub
            </span>
            <h1 className="text-3xl font-black tracking-tight text-gray-900">
              Launch Your Verified Storefront
            </h1>
            <p className="text-sm text-gray-600 max-w-2xl">
              Create your merchant store, upload PDF catalogs or website listings with AI extraction,
              and receive direct buyer inquiries.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-1.5">
              <Store className="w-5 h-5 text-indigo-600" />
              <h2 className="text-sm font-extrabold text-gray-900">Public Portfolio</h2>
              <p className="text-xs text-gray-500">Dedicated storefront URL with verified badge & leads.</p>
            </div>
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-1.5">
              <FileUp className="w-5 h-5 text-purple-600" />
              <h2 className="text-sm font-extrabold text-gray-900">AI PDF & Web Scraper</h2>
              <p className="text-xs text-gray-500">Extract brochures and import full catalogs cleanly.</p>
            </div>
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-1.5">
              <Box className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-extrabold text-gray-900">Isolated Catalog</h2>
              <p className="text-xs text-gray-500">Manage pricing, stock, and AI search visibility.</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/signup?type=seller"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-colors"
            >
              Create Seller Store <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/login?type=seller"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-gray-50 text-gray-900 border border-gray-300 font-bold text-xs transition-colors"
            >
              Seller Portal Sign In
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
