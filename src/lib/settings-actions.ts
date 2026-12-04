"use server";

import { db } from "@/prisma/db";
import { getCurrentUserSession } from "@/lib/auth-actions";
import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isHttpsRequest } from "./cookie-utils";

export interface UserSettingsData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  avatar: string;
  role: string;
  storeName: string;
  security: {
    twoFactorEnabled: boolean;
    lastPasswordChange: string;
  };
  billing: {
    plan: "Free" | "Pro" | "Enterprise";
    status: "Active" | "Trial" | "Expired";
    billingCycle: "Monthly" | "Annual";
    nextBillingDate: string;
    amount: string;
  };
  apiKeys: Array<{
    id: string;
    name: string;
    key: string;
    maskedKey: string;
    createdAt: string;
    lastUsed: string;
  }>;
}

const DEFAULT_SETTINGS: UserSettingsData = {
  firstName: "Store",
  lastName: "Owner",
  email: "",
  phone: "",
  avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=200&q=80",
  role: "Store Owner",
  storeName: "My Store",
  security: {
    twoFactorEnabled: false,
    lastPasswordChange: "Recently updated",
  },
  billing: {
    plan: "Pro",
    status: "Active",
    billingCycle: "Annual",
    nextBillingDate: "01 Sep 2027",
    amount: "₹9,999/yr",
  },
  apiKeys: [],
};

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
}

/**
 * Fetch current user settings from database
 */
export async function getAccountSettings(): Promise<{ success: boolean; data: UserSettingsData }> {
  try {
    const session = await getCurrentUserSession();

    let userDoc = null;
    let sellerDoc = null;

    if (session?.userId) {
      userDoc = await db.orm.public.User.where({ id: session.userId }).first();
      sellerDoc = await db.orm.public.Seller.where({ userId: session.userId }).first();
    }

    if (!userDoc && session?.email) {
      userDoc = await db.orm.public.User.where({
        email: session.email.toLowerCase().trim(),
      }).first();
    }
    if (!sellerDoc && session?.email) {
      sellerDoc = await db.orm.public.Seller.where({
        email: session.email.toLowerCase().trim(),
      }).first();
    }

    const nameParts = (userDoc?.name || sellerDoc?.storeName || session?.name || "Store Owner").split(" ");
    const firstName = nameParts[0] || "Store";
    const lastName = nameParts.slice(1).join(" ") || "Owner";

    const data: UserSettingsData = {
      firstName: userDoc?.firstName || firstName,
      lastName: userDoc?.lastName || lastName,
      email: userDoc?.email || session?.email || "",
      phone: userDoc?.phone || sellerDoc?.phone || "",
      avatar: userDoc?.avatar || DEFAULT_SETTINGS.avatar,
      role: userDoc?.role === "seller" ? "Store Owner / Merchant" : userDoc?.role || "Store Owner",
      storeName: sellerDoc?.storeName || session?.storeName || "My Store",
      security: {
        twoFactorEnabled: Boolean(userDoc?.twoFactorEnabled),
        lastPasswordChange: userDoc?.updatedAt
          ? new Date(userDoc.updatedAt).toLocaleDateString("en-IN")
          : "Recently updated",
      },
      billing: (userDoc?.billing as UserSettingsData["billing"]) || DEFAULT_SETTINGS.billing,
      apiKeys: (userDoc?.apiKeys as UserSettingsData["apiKeys"]) || DEFAULT_SETTINGS.apiKeys,
    };

    return { success: true, data };
  } catch (error: any) {
    console.error("Error loading account settings:", error);
    return { success: true, data: DEFAULT_SETTINGS };
  }
}

/**
 * Update Profile Information
 */
export async function updateProfileSettings(data: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  avatar?: string;
  storeName?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getCurrentUserSession();
    const fullName = `${data.firstName} ${data.lastName}`.trim();
    const cleanEmail = data.email.toLowerCase().trim();

    let user = session?.userId
      ? await db.orm.public.User.where({ id: session.userId }).first()
      : null;
    if (!user && session?.email) {
      user = await db.orm.public.User.where({ email: session.email.toLowerCase().trim() }).first();
    }
    if (!user && cleanEmail) {
      user = await db.orm.public.User.where({ email: cleanEmail }).first();
    }

    if (!user && !cleanEmail) {
      return { success: false, error: "Unauthorized session" };
    }

    const now = new Date();
    if (user) {
      await db.orm.public.User.where({ id: user.id }).update({
        name: fullName,
        firstName: data.firstName,
        lastName: data.lastName,
        email: cleanEmail,
        phone: data.phone,
        ...(data.avatar ? { avatar: data.avatar } : {}),
        updatedAt: now,
      });
    } else {
      user = await db.orm.public.User.create({
        name: fullName,
        firstName: data.firstName,
        lastName: data.lastName,
        email: cleanEmail,
        phone: data.phone,
        avatar: data.avatar ?? null,
        updatedAt: now,
      });
    }

    if (data.storeName) {
      const existingSeller = user
        ? await db.orm.public.Seller.where({ userId: user.id }).first()
        : await db.orm.public.Seller.where({ email: cleanEmail }).first();
      if (existingSeller) {
        await db.orm.public.Seller.where({ id: existingSeller.id }).update({
          storeName: data.storeName,
          phone: data.phone,
          email: cleanEmail,
          updatedAt: now,
        });
      }
    }

    if (session) {
      const cookieStore = await cookies();
      const updatedSession = {
        ...session,
        name: fullName,
        email: cleanEmail,
        storeName: data.storeName || session.storeName,
      };
      cookieStore.set("truedeal_session", JSON.stringify(updatedSession), {
        httpOnly: true,
        secure: await isHttpsRequest(),
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });
    }

    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/business");

    return { success: true };
  } catch (error: any) {
    console.error("Error updating profile settings:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Change Password Action
 */
export async function changePasswordAction(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getCurrentUserSession();

    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: "New password must be at least 6 characters." };
    }

    let user = session?.userId
      ? await db.orm.public.User.where({ id: session.userId }).first()
      : null;
    if (!user && session?.email) {
      user = await db.orm.public.User.where({ email: session.email.toLowerCase().trim() }).first();
    }
    if (!session?.userId && !session?.email) {
      return { success: false, error: "Please log in to change password." };
    }
    if (!user) {
      return { success: false, error: "User account not found." };
    }

    if (user.passwordSalt && user.passwordHash) {
      const checkHash = hashPassword(currentPassword, user.passwordSalt);
      if (checkHash !== user.passwordHash) {
        return { success: false, error: "Current password does not match." };
      }
    }

    const newSalt = crypto.randomBytes(16).toString("hex");
    const newHash = hashPassword(newPassword, newSalt);

    await db.orm.public.User.where({ id: user.id }).update({
      passwordSalt: newSalt,
      passwordHash: newHash,
      updatedAt: new Date(),
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error changing password:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Generate New API Key
 */
export async function generateApiKey(
  name: string
): Promise<{ success: boolean; apiKey?: any; error?: string }> {
  try {
    const session = await getCurrentUserSession();
    const rawHex = crypto.randomBytes(20).toString("hex");
    const fullKey = `td_live_${rawHex}`;
    const maskedKey = `td_live_${rawHex.slice(0, 4)}••••••••••••${rawHex.slice(-4)}`;

    const newKeyObj = {
      id: "key-" + Date.now(),
      name: name || "New TrueDeal Webhook Key",
      key: fullKey,
      maskedKey,
      createdAt: new Date().toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      lastUsed: "Never",
    };

    const user = session?.userId
      ? await db.orm.public.User.where({ id: session.userId }).first()
      : session?.email
      ? await db.orm.public.User.where({ email: session.email.toLowerCase().trim() }).first()
      : null;

    if (!user) {
      return { success: false, error: "User account not found." };
    }

    const existingKeys = Array.isArray(user.apiKeys) ? (user.apiKeys as any[]) : [];
    await db.orm.public.User.where({ id: user.id }).update({
      apiKeys: [...existingKeys, newKeyObj],
      updatedAt: new Date(),
    });

    revalidatePath("/dashboard/settings");
    return { success: true, apiKey: newKeyObj };
  } catch (error: any) {
    console.error("Error generating API key:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Revoke API Key
 */
export async function revokeApiKey(keyId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getCurrentUserSession();
    const user = session?.userId
      ? await db.orm.public.User.where({ id: session.userId }).first()
      : session?.email
      ? await db.orm.public.User.where({ email: session.email.toLowerCase().trim() }).first()
      : null;

    if (!user) {
      return { success: false, error: "User account not found." };
    }

    const existingKeys = Array.isArray(user.apiKeys) ? (user.apiKeys as any[]) : [];
    const filtered = existingKeys.filter((k: any) => k?.id !== keyId);

    await db.orm.public.User.where({ id: user.id }).update({
      apiKeys: filtered,
      updatedAt: new Date(),
    });

    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (error: any) {
    console.error("Error revoking API key:", error);
    return { success: false, error: error.message };
  }
}
