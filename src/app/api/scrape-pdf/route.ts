import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { scrapePdfCatalog } from "@/lib/pdf-scraper";
import { resolveAuthenticatedSellerScope } from "@/lib/auth-actions";
import { cleanSellerSlug } from "@/lib/slug-utils";
import {
  buildImportedProductDoc,
  ensureSellerAccountForSlug,
  persistProductsToPostgres,
} from "@/lib/catalog-import";

export const maxDuration = 300; // 300s max execution for large multi-page PDF analysis

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    // 1. Multipart Form Data (Direct File Upload)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const fileUrl = formData.get("fileUrl") as string | null;
      const requestedSlug = (formData.get("sellerSlug") as string) || undefined;
      const scope = await resolveAuthenticatedSellerScope(requestedSlug);
      if (!scope.authorized || !scope.slug) {
        return NextResponse.json(
          { success: false, error: "Unauthorized: Please sign in as a seller to scrape PDFs." },
          { status: 401 }
        );
      }
      const sellerSlug = scope.slug;
      const mode = (formData.get("mode") as any) || "auto";
      const autoImport = formData.get("autoImport") === "true";

      if (file) {
        // Enforce max 200MB file size limit
        if (file.size > 200 * 1024 * 1024) {
          return NextResponse.json(
            { success: false, error: "File exceeds maximum size limit of 200MB." },
            { status: 400 }
          );
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const result = await scrapePdfCatalog({
          buffer,
          filename: file.name,
          sellerSlug,
          mode,
          autoImport
        });

        if (autoImport && result.stats?.totalImported > 0) {
          const slugClean = cleanSellerSlug(sellerSlug);
          revalidatePath("/dashboard/catalog");
          revalidatePath("/dashboard");
          revalidatePath("/connect");
          revalidatePath(`/portfolio/${slugClean}`);
        }

        return NextResponse.json(result);
      } else if (fileUrl) {
        const result = await scrapePdfCatalog({
          fileUrl: fileUrl.trim(),
          sellerSlug,
          mode,
          autoImport
        });

        if (autoImport && result.stats?.totalImported > 0) {
          const slugClean = cleanSellerSlug(sellerSlug);
          revalidatePath("/dashboard/catalog");
          revalidatePath("/dashboard");
          revalidatePath("/connect");
          revalidatePath(`/portfolio/${slugClean}`);
        }

        return NextResponse.json(result);
      } else {
        return NextResponse.json(
          { success: false, error: "Please provide a PDF file upload or a valid PDF URL." },
          { status: 400 }
        );
      }
    }

    // 2. Application JSON (URL, Base64 Payload, or Save Action)
    const body = await req.json();
    const { fileUrl, base64Data, filename, sellerSlug, mode, autoImport, action, items, company } = body;

    // Direct commit action for previously previewed items
    if (action === "commit_items" && Array.isArray(items)) {
      if (items.length === 0) {
        return NextResponse.json(
          { success: false, error: "No items provided to commit." },
          { status: 400 }
        );
      }

      const scope = await resolveAuthenticatedSellerScope(sellerSlug);
      if (!scope.authorized || !scope.slug) {
        return NextResponse.json(
          { success: false, error: "Unauthorized: Please sign in as a seller to import items." },
          { status: 401 }
        );
      }

      const rawTargetSlug = scope.slug;
      const cleanSlug = await ensureSellerAccountForSlug(rawTargetSlug, company);
      const defaultBrand = scope.user?.storeName || company?.name || "Verified Brand";

      const docs = items.map((item: any, idx: number) =>
        buildImportedProductDoc(
          {
            ...item,
            sourceType: item.sourceType || "pdf_scraper",
            sourceDocument: filename || "manual_commit.pdf",
          },
          cleanSlug,
          String(item.brand || defaultBrand),
          `pdf-commit-${Date.now()}-${idx}`,
          `pdf_${cleanSlug}`
        )
      );

      const persistRes = await persistProductsToPostgres(docs, cleanSlug);

      revalidatePath("/dashboard/catalog");
      revalidatePath("/dashboard");
      revalidatePath("/connect");
      revalidatePath(`/portfolio/${cleanSlug}`);

      return NextResponse.json({
        success: true,
        sellerSlug: cleanSlug,
        savedCount: persistRes.savedCount,
        createdCount: persistRes.createdCount,
        updatedCount: persistRes.updatedCount,
        savedIds: persistRes.savedIds,
        message: `Successfully imported ${persistRes.savedCount} items for seller ${cleanSlug}.`,
      });
    }

    if (!fileUrl && !base64Data) {
      return NextResponse.json(
        { success: false, error: "Either 'fileUrl' or 'base64Data' must be provided." },
        { status: 400 }
      );
    }

    const scope = await resolveAuthenticatedSellerScope(sellerSlug);
    if (!scope.authorized || !scope.slug) {
      return NextResponse.json(
        { success: false, error: "Unauthorized: Please sign in as a seller to scrape PDFs." },
        { status: 401 }
      );
    }
    const resolvedSlug = scope.slug;

    const result = await scrapePdfCatalog({
      fileUrl: fileUrl?.trim(),
      base64Data,
      filename,
      sellerSlug: resolvedSlug,
      mode: mode || "auto",
      autoImport: !!autoImport
    });

    if (autoImport && result.stats?.totalImported > 0) {
      const slugClean = cleanSellerSlug(resolvedSlug);
      revalidatePath("/dashboard/catalog");
      revalidatePath("/dashboard");
      revalidatePath("/connect");
      revalidatePath(`/portfolio/${slugClean}`);
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("API /api/scrape-pdf error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to parse and scrape PDF document.",
        products: [],
        stats: { totalExtracted: 0, totalImported: 0, categories: [], processingTimeMs: 0, fileSizeKb: 0 },
        logs: [`[Error] ${error.message}`]
      },
      { status: 500 }
    );
  }
}
