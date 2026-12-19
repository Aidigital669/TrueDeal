import { Metadata } from "next";
import { ChatGPTInterface } from "@/components/chat/ChatGPTInterface";
import { getCurrentUserSession } from "@/lib/auth-actions";
import { getPublicFrontCategories } from "@/lib/front-category-service";

export const metadata: Metadata = {
  title: "TrueDeal AI - Marketplace Assistant",
  description: "Chat with TrueDeal AI to discover products, services, properties, and direct verified sellers.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default async function ChatSessionPage(props: {
  params: Promise<{ id: string }>;
}) {
  const [params, user, categoryGroups] = await Promise.all([
    props.params,
    getCurrentUserSession(),
    getPublicFrontCategories(),
  ]);

  return (
    <div className="w-full h-[100dvh] overflow-hidden bg-[#212121]">
      <ChatGPTInterface
        initialSessionId={params.id}
        initialCategoryGroups={categoryGroups}
        currentUser={
          user
            ? {
                name: user.name,
                email: user.email,
                role: user.role
              }
            : null
        }
      />
    </div>
  );
}
