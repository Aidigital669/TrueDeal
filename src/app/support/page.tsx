import Link from "next/link";
import { Mail, MessageSquare, ShieldCheck, Store } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata = {
  title: "Contact & Support | TrueDeal Marketplace",
};

export default function SupportPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-gray-900 font-sans">
      <Header />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-12 space-y-6">
        <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-xs space-y-6">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-gray-900">TrueDeal Support</h1>
            <p className="text-sm text-gray-600 mt-1">
              Help with seller onboarding, catalog imports, or buyer inquiries.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <a
              href="mailto:support@truedeal.in"
              className="p-5 rounded-2xl border border-gray-200 hover:border-indigo-300 bg-gray-50/70 transition-all flex items-start gap-3"
            >
              <Mail className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">Email Support</h2>
                <p className="text-xs text-gray-500 mt-1">support@truedeal.in</p>
              </div>
            </a>

            <Link
              href="/chat"
              className="p-5 rounded-2xl border border-gray-200 hover:border-indigo-300 bg-gray-50/70 transition-all flex items-start gap-3"
            >
              <MessageSquare className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">TrueDeal AI Concierge</h2>
                <p className="text-xs text-gray-500 mt-1">Instant search & marketplace guidance</p>
              </div>
            </Link>

            <Link
              href="/signup?type=seller"
              className="p-5 rounded-2xl border border-gray-200 hover:border-indigo-300 bg-gray-50/70 transition-all flex items-start gap-3"
            >
              <Store className="w-5 h-5 text-purple-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">Seller Onboarding</h2>
                <p className="text-xs text-gray-500 mt-1">Register a verified store & portfolio</p>
              </div>
            </Link>

            <Link
              href="/login"
              className="p-5 rounded-2xl border border-gray-200 hover:border-indigo-300 bg-gray-50/70 transition-all flex items-start gap-3"
            >
              <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-gray-900">Account Sign In</h2>
                <p className="text-xs text-gray-500 mt-1">Access customer or seller portal</p>
              </div>
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
