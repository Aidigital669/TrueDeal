import { redirect } from "next/navigation";
import { getCurrentUserSession } from "@/lib/auth-actions";

export default async function PortfolioIndexPage() {
  const session = await getCurrentUserSession();
  if (!session) {
    redirect("/login?type=seller&redirect=/portfolio");
  }
  const slug = session.slug || (session.role === "admin" ? "anvreeality" : "");
  if (!slug) {
    redirect("/");
  }
  redirect(`/portfolio/${slug}`);
}
