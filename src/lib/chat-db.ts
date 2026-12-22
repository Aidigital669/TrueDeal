import { db, withDbRetry } from "@/prisma/db";
import { and } from "@prisma/orm-postgres/orm-client";
import { cookies } from "next/headers";
import { getCurrentUserSession } from "./auth-actions";
import { isHttpsRequest } from "./cookie-utils";

export const GUEST_COOKIE_NAME = "truedeal_guest_id";

export interface ChatSessionDoc {
  id?: string;
  _id?: string;
  sessionId: string;
  userId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  isPinned?: boolean;
  messageCount: number;
  lastMessageSnippet?: string | null;
}

export interface ChatMessageDoc {
  id?: string;
  _id?: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata?: {
    appliedFilters?: string[];
    suggestedFollowUps?: string[];
    listings?: any[];
    companyProfile?: any;
  } | null;
  createdAt: Date;
}

/**
 * Resolve active User ID or Persistent Guest ID from cookies
 */
export async function getEffectiveUserId(): Promise<string> {
  const user = await getCurrentUserSession();
  if (user && user.userId) {
    return user.userId;
  }

  const cookieStore = await cookies();
  let guestId = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  if (!guestId) {
    guestId = `guest_${Math.random().toString(36).substring(2, 12)}_${Date.now()}`;
    cookieStore.set(GUEST_COOKIE_NAME, guestId, {
      httpOnly: true,
      secure: await isHttpsRequest(),
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
      sameSite: "lax",
    });
  }
  return guestId;
}

/**
 * Generate a friendly chat session title from the first prompt
 */
export function generateChatTitle(query: string): string {
  if (!query) return "New Conversation";
  const clean = query.trim().replace(/^["']|["']$/g, "");
  if (clean.length <= 42) {
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  return clean.slice(0, 40).trim() + "...";
}

/**
 * List all chat sessions for the current user/guest
 */
export async function listUserChatSessions(
  userId: string,
  searchQuery?: string
): Promise<ChatSessionDoc[]> {
  const baseQuery =
    searchQuery && searchQuery.trim()
      ? db.orm.public.ChatSession.where((s) =>
        and(s.userId.eq(userId), s.title.ilike(`%${searchQuery.trim()}%`))
      )
      : db.orm.public.ChatSession.where({ userId });

  const sessions = await withDbRetry(() =>
    baseQuery
      .orderBy((s) => s.updatedAt.desc())
      .limit(100)
      .all()
  );

  sessions.sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)));

  return sessions.map((s) => ({
    ...s,
    _id: s.id,
  }));
}

/**
 * Get or create a chat session
 */
export async function getOrCreateChatSession(
  sessionId: string | undefined,
  userId: string,
  initialPrompt?: string
): Promise<ChatSessionDoc> {
  if (sessionId) {
    const existing = await withDbRetry(() =>
      db.orm.public.ChatSession.where({ sessionId, userId }).first()
    );
    if (existing) {
      return { ...existing, _id: existing.id };
    }
  }

  const newSessionId =
    sessionId || `session_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`;
  const title = generateChatTitle(initialPrompt || "New Conversation");
  const now = new Date();

  const created = await withDbRetry(() =>
    db.orm.public.ChatSession.create({
      sessionId: newSessionId,
      userId,
      title,
      createdAt: now,
      updatedAt: now,
      isPinned: false,
      messageCount: 0,
      lastMessageSnippet: "",
    })
  );

  return { ...created, _id: created.id };
}

/**
 * Fetch messages for a specific session
 */
export async function getSessionMessages(
  sessionId: string,
  userId: string
): Promise<ChatMessageDoc[]> {
  const session = await withDbRetry(() =>
    db.orm.public.ChatSession.where({ sessionId, userId }).first()
  );
  if (!session) return [];

  const messages = await withDbRetry(() =>
    db.orm.public.ChatMessage.where({ sessionId })
      .orderBy((m) => m.createdAt.asc())
      .all()
  );

  return messages.map((m) => ({
    ...m,
    _id: m.id,
    role: m.role as "user" | "assistant" | "system",
    metadata: (m.metadata as ChatMessageDoc["metadata"]) ?? undefined,
  }));
}

/**
 * Append a message to session and update session timestamp & count
 */
export async function saveChatMessage(
  sessionId: string,
  userId: string,
  role: "user" | "assistant",
  content: string,
  metadata?: ChatMessageDoc["metadata"]
): Promise<ChatMessageDoc> {
  const now = new Date();

  const created = await withDbRetry(() =>
    db.orm.public.ChatMessage.create({
      sessionId,
      role,
      content,
      metadata: metadata ?? null,
      createdAt: now,
    })
  );

  const snippet = content.length > 80 ? content.slice(0, 80) + "..." : content;
  const session = await withDbRetry(() =>
    db.orm.public.ChatSession.where({ sessionId, userId }).first()
  );
  if (session) {
    await withDbRetry(() =>
      db.orm.public.ChatSession.where({ sessionId, userId }).update({
        updatedAt: now,
        lastMessageSnippet: snippet,
        messageCount: (session.messageCount || 0) + 1,
      })
    );
  }

  return {
    ...created,
    _id: created.id,
    role: created.role as "user" | "assistant" | "system",
    metadata: (created.metadata as ChatMessageDoc["metadata"]) ?? undefined,
  };
}

/**
 * Rename session title
 */
export async function renameChatSession(
  sessionId: string,
  userId: string,
  newTitle: string
): Promise<boolean> {
  const updated = await db.orm.public.ChatSession.where({ sessionId, userId }).update({
    title: newTitle.trim(),
    updatedAt: new Date(),
  });
  return updated !== null;
}

/**
 * Toggle pin status of session
 */
export async function togglePinChatSession(
  sessionId: string,
  userId: string,
  isPinned?: boolean
): Promise<boolean> {
  const session = await db.orm.public.ChatSession.where({ sessionId, userId }).first();
  if (!session) return false;

  const newPinned = typeof isPinned === "boolean" ? isPinned : !session.isPinned;
  const updated = await db.orm.public.ChatSession.where({ sessionId, userId }).update({
    isPinned: newPinned,
  });
  return updated !== null;
}

/**
 * Delete a single session and all its messages
 */
export async function deleteChatSession(
  sessionId: string,
  userId: string
): Promise<boolean> {
  const session = await db.orm.public.ChatSession.where({ sessionId, userId }).first();
  if (!session) return false;

  await db.orm.public.ChatMessage.where({ sessionId }).deleteAll();
  await db.orm.public.ChatSession.where({ sessionId, userId }).delete();
  return true;
}

/**
 * Clear all chat history for a user
 */
export async function clearAllUserChatSessions(userId: string): Promise<number> {
  const sessions = await db.orm.public.ChatSession.where({ userId }).all();
  const sessionIds = sessions.map((s) => s.sessionId);

  if (sessionIds.length > 0) {
    await db.orm.public.ChatMessage.where((m) => m.sessionId.in(sessionIds)).deleteAll();
  }
  const deletedCount = await db.orm.public.ChatSession.where({ userId }).deleteAndCount();
  return deletedCount;
}
