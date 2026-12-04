"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Mail,
  Lock,
  ArrowRight,
  Loader2,
  Store,
  ShoppingBag,
  Eye,
  EyeOff,
  Smartphone,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  loginUserAction,
  sendCustomerOtpAction,
  verifyCustomerOtpAction,
} from "@/lib/auth-actions";

function getSafeRedirectPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

function LoginFormContent() {
  const searchParams = useSearchParams();
  const initialType = searchParams.get("type") === "seller" ? "seller" : "customer";
  const requestedRedirect = getSafeRedirectPath(
    searchParams.get("redirect") || searchParams.get("callbackUrl")
  );

  const [accountType, setAccountType] = useState<"customer" | "seller">(initialType);
  const [authMethod, setAuthMethod] = useState<"password" | "otp">("password");

  // Password form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // OTP form state
  const [otpIdentifier, setOtpIdentifier] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!email.trim() || !password) {
      setErrorMessage("Please enter both email address and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await loginUserAction({
        email: email.trim(),
        password,
        accountType,
      });

      if (res.success) {
        const defaultDestination = res.redirect || (accountType === "seller" ? "/dashboard" : "/");
        const target =
          requestedRedirect && (res.user?.role !== "customer" || !requestedRedirect.startsWith("/dashboard"))
            ? requestedRedirect
            : defaultDestination;
        router.push(target);
        router.refresh();
      } else {
        setErrorMessage(res.error || "Invalid email or password. Please try again.");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setOtpHint("");

    if (!otpIdentifier.trim()) {
      setErrorMessage("Please enter your mobile number or email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await sendCustomerOtpAction({ identifier: otpIdentifier.trim() });
      if (res.success && "message" in res) {
        setOtpSent(true);
        const hint =
          "devOtp" in res && res.devOtp
            ? `${res.message} (Dev OTP: ${res.devOtp})`
            : res.message || "OTP sent successfully.";
        setOtpHint(hint);
      } else {
        setErrorMessage(("error" in res && res.error) || "Failed to send OTP.");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!otpCode.trim()) {
      setErrorMessage("Please enter the 6-digit OTP.");
      return;
    }

    setLoading(true);
    try {
      const res = await verifyCustomerOtpAction({
        identifier: otpIdentifier.trim(),
        otp: otpCode.trim(),
      });
      if (res.success) {
        const target = requestedRedirect || res.redirect || "/";
        router.push(target);
        router.refresh();
      } else {
        setErrorMessage(res.error || "Invalid or expired OTP.");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const signupHref = requestedRedirect
    ? `/signup?type=${accountType}&redirect=${encodeURIComponent(requestedRedirect)}`
    : `/signup?type=${accountType}`;

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-b from-gray-50 via-indigo-50/30 to-gray-100 py-12 px-4 sm:px-6 font-sans">
      <div className="w-full max-w-[440px] flex flex-col items-center">
        {/* Header Branding */}
        <div className="text-center mb-6">
          <Link href="/" className="inline-flex items-center gap-2.5 mb-2 group">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-black text-lg flex items-center justify-center shadow-lg shadow-indigo-600/20 group-hover:scale-105 transition-transform">
              TD
            </div>
            <div className="flex flex-col text-left">
              <span className="text-2xl font-black text-gray-900 tracking-tight leading-none">
                TrueDeal
              </span>
              <span className="text-[10px] font-bold text-gray-400 tracking-wider">
                Direct Marketplace
              </span>
            </div>
          </Link>
          <p className="text-gray-500 font-medium text-xs sm:text-sm">
            {accountType === "customer"
              ? "Sign in with your password or mobile/email OTP"
              : "Sign in to manage your store, catalog & AI visibility"}
          </p>
        </div>

        {/* Main Authentication Card */}
        <div className="w-full bg-white rounded-3xl shadow-xl shadow-indigo-500/5 border border-gray-200/90 p-5 sm:p-8 backdrop-blur-md">
          {/* Account Type Switcher */}
          <div className="flex items-center p-1 bg-gray-100 border border-gray-200 rounded-2xl mb-4">
            <button
              type="button"
              onClick={() => {
                setAccountType("customer");
                setErrorMessage("");
              }}
              className={`flex-1 py-2 sm:py-2.5 px-2 text-[11px] sm:text-xs font-bold rounded-xl transition-all duration-200 flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
                accountType === "customer"
                  ? "bg-white text-indigo-900 shadow-sm border border-gray-200/80 font-black"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate">Customer Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAccountType("seller");
                setAuthMethod("password");
                setErrorMessage("");
              }}
              className={`flex-1 py-2 sm:py-2.5 px-2 text-[11px] sm:text-xs font-bold rounded-xl transition-all duration-200 flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
                accountType === "seller"
                  ? "bg-white text-indigo-900 shadow-sm border border-gray-200/80 font-black"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              <Store className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate">Seller Portal</span>
            </button>
          </div>

          {/* Auth Method Toggle (Customer) */}
          {accountType === "customer" && (
            <div className="flex items-center justify-center gap-2 mb-5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthMethod("password");
                  setErrorMessage("");
                }}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  authMethod === "password"
                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Email & Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMethod("otp");
                  setErrorMessage("");
                }}
                className={`px-3 py-1 rounded-full transition-colors flex items-center gap-1 cursor-pointer ${
                  authMethod === "otp"
                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <Smartphone className="w-3 h-3" /> Quick OTP Login
              </button>
            </div>
          )}

          {/* Error Notice */}
          {errorMessage && (
            <div className="mb-5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0"></span>
              <span>{errorMessage}</span>
            </div>
          )}

          {/* OTP Hint Notice */}
          {otpHint && (
            <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{otpHint}</span>
            </div>
          )}

          {authMethod === "otp" && accountType === "customer" ? (
            !otpSent ? (
              <form className="space-y-4" onSubmit={handleSendOtp}>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700">
                    Mobile Number or Email Address
                  </label>
                  <div className="relative">
                    <Smartphone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="+91 98200 12345 or email@example.com"
                      value={otpIdentifier}
                      onChange={(e) => setOtpIdentifier(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-gray-400 text-xs font-semibold text-gray-900 bg-white shadow-2xs"
                      required
                      autoFocus
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-xl font-black text-xs shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 h-12 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Sending OTP...
                    </>
                  ) : (
                    <>
                      Send Verification Code <ArrowRight className="w-4 h-4 ml-1" />
                    </>
                  )}
                </Button>
              </form>
            ) : (
              <form className="space-y-4" onSubmit={handleVerifyOtp}>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-gray-700">6-Digit OTP Code</label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode("");
                        setOtpHint("");
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Change number/email
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-gray-400 text-sm tracking-widest text-center font-black text-gray-900 bg-white shadow-2xs"
                    required
                    autoFocus
                  />
                </div>
                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3.5 rounded-xl font-black text-xs shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 h-12 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Verifying OTP...
                    </>
                  ) : (
                    <>
                      Verify & Sign In <ArrowRight className="w-4 h-4 ml-1" />
                    </>
                  )}
                </Button>
              </form>
            )
          ) : (
            <form className="space-y-4" onSubmit={handleLogin}>
              {/* Email / ID Field */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {accountType === "seller" ? "Seller Work Email or Username" : "Email Address or User ID"}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder={accountType === "seller" ? "seller@company.com" : "customer@truedeal.in"}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-gray-400 text-xs font-semibold text-gray-900 bg-white shadow-2xs"
                    required
                    autoFocus
                  />
                </div>
              </div>

              {/* Password Field */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-700">Password</label>
                  {accountType === "customer" && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod("otp");
                        setOtpIdentifier(email);
                        setErrorMessage("");
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Use OTP instead?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-gray-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-gray-400 text-xs font-semibold text-gray-900 bg-white shadow-2xs"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                disabled={loading}
                className={`w-full text-white py-3.5 rounded-xl font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 h-12 cursor-pointer active:scale-98 ${
                  accountType === "seller"
                    ? "bg-black hover:bg-gray-800"
                    : "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20"
                }`}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Signing in...
                  </>
                ) : (
                  <>
                    Sign In to Account <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </Button>
            </form>
          )}
        </div>

        {/* Footer Link */}
        <p className="mt-6 text-xs text-gray-500 font-semibold text-center">
          Don&apos;t have an account yet?{" "}
          <Link href={signupHref} className="font-bold text-indigo-600 hover:underline">
            Create {accountType === "seller" ? "Seller Store" : "Customer Account"}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50 font-sans">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-600">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading sign in...</span>
          </div>
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
