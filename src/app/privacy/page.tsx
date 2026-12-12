import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata = {
  title: "Privacy Policy | TrueDeal Marketplace",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-gray-900 font-sans">
      <Header />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-12 space-y-6">
        <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-xs space-y-5">
          <h1 className="text-3xl font-black tracking-tight text-gray-900">Privacy Policy</h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            TrueDeal Marketplace protects account credentials, merchant catalog data, and buyer
            inquiries stored in our PostgreSQL database.
          </p>
          <section className="space-y-2">
            <h2 className="text-base font-extrabold text-gray-900">1. Information We Collect</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Account registration collects your name, email address, optional phone number, and for
              verified sellers, store details such as company name, city, GSTIN, and catalog listings.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-extrabold text-gray-900">2. Password & Session Security</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Passwords are salted and hashed with PBKDF2-SHA512 before storage and are never kept
              in plaintext. Authentication cookies are strictly HTTP-only for session tokens.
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
