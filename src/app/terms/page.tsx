import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata = {
  title: "Terms of Service | TrueDeal Marketplace",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-gray-900 font-sans">
      <Header />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-12 space-y-6">
        <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-xs space-y-5">
          <h1 className="text-3xl font-black tracking-tight text-gray-900">Terms of Service</h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            By creating an account or publishing listings on TrueDeal, merchants and buyers agree to
            provide accurate product, pricing, and contact information.
          </p>
          <section className="space-y-2">
            <h2 className="text-base font-extrabold text-gray-900">1. Seller Responsibilities</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Verified sellers manage their own catalog, pricing, inventory, and direct buyer
              communications. Only authorized store owners may import or modify their store catalog.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-extrabold text-gray-900">2. Marketplace Discovery</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              TrueDeal connects buyers directly with verified merchants and service providers across
              India without brokerage fees.
            </p>
          </section>
          <div className="pt-4 border-t border-gray-100">
            <Link href="/" className="text-xs font-bold text-indigo-600 hover:underline">
              ← Back to TrueDeal Marketplace
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
