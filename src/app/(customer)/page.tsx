import { Metadata } from "next";
import { ChatGPTInterface } from "@/components/chat/ChatGPTInterface";
import { getCurrentUserSession } from "@/lib/auth-actions";
import { getPublicFrontCategories } from "@/lib/front-category-service";

export async function generateMetadata(props: {
  searchParams?: Promise<{ q?: string; seller?: string }>;
}): Promise<Metadata> {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const q = searchParams?.q?.trim();

  if (q) {
    const title = `${q} - TrueDeal Search & Verified Marketplace`;
    const description = `Discover verified real estate, commercial spaces, and direct builder listings for "${q}" on TrueDeal.`;
    return {
      title,
      description,
      alternates: {
        canonical: `https://truedeal.in/chat?q=${encodeURIComponent(q)}`,
      },
      openGraph: {
        title: `${q} | TrueDeal Marketplace`,
        description,
        url: `https://truedeal.in/chat?q=${encodeURIComponent(q)}`,
        siteName: "TrueDeal",
        images: [{ url: "/Logoo.png" }],
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title: `${q} | TrueDeal`,
        description,
      },
      other: {
        "business-profile-verification": "aQBSflTMxTG_fdJI-2nj3rnr0zV1zG7FA5M_TT3gIsk",
      },
    };
  }

  return {
    title: "TrueDeal AI - Marketplace Assistant",
    description: "Chat with TrueDeal AI to discover products, services, properties, and direct verified sellers.",
    alternates: {
      canonical: "https://truedeal.in",
    },
    other: {
      "business-profile-verification": "aQBSflTMxTG_fdJI-2nj3rnr0zV1zG7FA5M_TT3gIsk",
    },
  };
}

export default async function HomePage(props: {
  searchParams?: Promise<{ q?: string; seller?: string }>;
}) {
  const [user, searchParams, categoryGroups] = await Promise.all([
    getCurrentUserSession(),
    props.searchParams ? props.searchParams : Promise.resolve(undefined),
    getPublicFrontCategories(),
  ]);

  return (
    <div className="w-full h-full overflow-hidden bg-[#212121]">
      <ChatGPTInterface
        initialQuery={searchParams?.q}
        initialSeller={searchParams?.seller}
        initialCategoryGroups={categoryGroups}
        currentUser={
          user
            ? {
                name: user.name,
                email: user.email,
                role: user.role,
              }
            : null
        }
      />
    </div>
  );
}
