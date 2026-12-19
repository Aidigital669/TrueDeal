"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Tags,
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  ExternalLink,
  RotateCcw,
  Layers,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getAdminCategoriesList,
  saveAdminCategoryAction,
  deleteAdminCategoryAction,
  reorderAdminCategoryAction,
  restoreDefaultConstructionCategoriesAction,
} from "@/lib/admin-actions";
import {
  FA_ICON_CATALOG,
  FontAwesomeCategoryIcon,
} from "@/components/chat/ConstructionCategoryIcons";
import {
  FRONT_CATEGORY_COLORS,
  FrontCategoryItem,
  getAccentStyle,
} from "@/lib/front-categories";

interface AdminCategoryRecord {
  _id: string;
  name: string;
  slug: string;
  icon: string;
  accentColor: string;
  items: FrontCategoryItem[];
  tags: string[];
  isFeatured: boolean;
  order: number;
}

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<AdminCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<AdminCategoryRecord | null>(null);
  const [iconSearch, setIconSearch] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    icon: "faHelmetSafety",
    accentColor: "amber",
    order: 1,
    isFeatured: true,
    items: [{ category: "", products: "", query: "" }] as FrontCategoryItem[],
  });

  const showNotice = (type: "success" | "error", text: string) => {
    setActionNotice({ type, text });
    setTimeout(() => setActionNotice(null), 4000);
  };

  const loadCategories = async () => {
    setLoading(true);
    try {
      const res = await getAdminCategoriesList();
      if (res.success) {
        setCategories(res.categories as AdminCategoryRecord[]);
      } else if (res.error) {
        showNotice("error", res.error);
      }
    } catch (err) {
      console.error("Error loading categories:", err);
      showNotice("error", "Failed to load categories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const handleOpenAdd = () => {
    setEditingCategory(null);
    setIconSearch("");
    const nextOrder =
      categories.reduce((max, c) => Math.max(max, c.order || 0), 0) + 1;
    setFormData({
      name: "",
      slug: "",
      icon: "faHelmetSafety",
      accentColor: "amber",
      order: nextOrder,
      isFeatured: true,
      items: [{ category: "", products: "", query: "" }],
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (
    cat: AdminCategoryRecord,
    appendBlankItem: boolean = false
  ) => {
    setEditingCategory(cat);
    setIconSearch("");
    const existingItems =
      cat.items && cat.items.length > 0
        ? cat.items.map((item) => ({ ...item }))
        : [];
    if (appendBlankItem || existingItems.length === 0) {
      existingItems.push({ category: "", products: "", query: "" });
    }
    setFormData({
      name: cat.name,
      slug: cat.slug,
      icon: cat.icon || "faTags",
      accentColor: cat.accentColor || "indigo",
      order: cat.order || 1,
      isFeatured: cat.isFeatured !== false,
      items: existingItems,
    });
    setIsModalOpen(true);
  };

  const handleAddItemRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, { category: "", products: "", query: "" }],
    }));
  };

  const handleUpdateItemRow = (
    idx: number,
    field: "category" | "products",
    value: string
  ) => {
    setFormData((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, items: next };
    });
  };

  const handleRemoveItemRow = (idx: number) => {
    setFormData((prev) => {
      const next = prev.items.filter((_, i) => i !== idx);
      return {
        ...prev,
        items: next.length > 0 ? next : [{ category: "", products: "", query: "" }],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    setSaving(true);
    try {
      const cleanItems: FrontCategoryItem[] = formData.items
        .map((item) => {
          const category = item.category.trim();
          const products = item.products.trim();
          if (!category) return null;
          return {
            category,
            products: products || category,
            query: products ? `${category}: ${products}` : category,
          };
        })
        .filter((x): x is FrontCategoryItem => x !== null);

      const res = await saveAdminCategoryAction({
        _id: editingCategory?._id,
        name: formData.name,
        slug:
          formData.slug ||
          formData.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        icon: formData.icon,
        accentColor: formData.accentColor,
        order: Number(formData.order) || 1,
        items: cleanItems,
        isFeatured: formData.isFeatured,
      });

      if (res.success) {
        showNotice("success", `Saved "${formData.name}" and updated live front screen.`);
        setIsModalOpen(false);
        await loadCategories();
      } else {
        showNotice("error", res.error || "Failed to save category");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFeatured = async (cat: AdminCategoryRecord) => {
    const res = await saveAdminCategoryAction({
      _id: cat._id,
      name: cat.name,
      slug: cat.slug,
      icon: cat.icon,
      accentColor: cat.accentColor,
      order: cat.order,
      items: cat.items,
      isFeatured: !cat.isFeatured,
    });
    if (res.success) {
      showNotice(
        "success",
        `"${cat.name}" is now ${!cat.isFeatured ? "visible" : "hidden"} on the customer front screen.`
      );
      loadCategories();
    }
  };

  const handleReorder = async (catId: string, direction: "up" | "down") => {
    const res = await reorderAdminCategoryAction(catId, direction);
    if (res.success) {
      loadCategories();
    }
  };

  const handleDelete = async (cat: AdminCategoryRecord) => {
    if (!confirm(`Delete category "${cat.name}"?`)) return;
    const res = await deleteAdminCategoryAction(cat._id);
    if (res.success) {
      showNotice("success", `Category "${cat.name}" deleted.`);
      loadCategories();
    }
  };

  const handleRestoreDefaults = async () => {
    if (
      !confirm(
        "Restore default Construction Sections (2 through 7) and their Font Awesome icons? Existing custom slugs will stay intact."
      )
    ) {
      return;
    }
    setRestoring(true);
    try {
      const res = await restoreDefaultConstructionCategoriesAction();
      if (res.success) {
        showNotice("success", "Default construction taxonomy restored cleanly.");
        await loadCategories();
      } else {
        showNotice("error", res.error || "Failed to restore defaults");
      }
    } finally {
      setRestoring(false);
    }
  };

  const activeFrontIconsCount = categories.filter((c) => c.isFeatured).length;
  const totalProductOptionsCount = categories.reduce(
    (sum, c) => sum + (c.items?.length || 0),
    0
  );

  const filteredIcons = FA_ICON_CATALOG.filter((entry) => {
    const q = iconSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.label.toLowerCase().includes(q) ||
      entry.key.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Tags className="w-6 h-6 text-pink-400" />
            Front Screen Icons &amp; Categories
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Add or increase front-screen Font Awesome category icons, reorder sections, and expand product options inside chat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/" target="_blank">
            <Button
              type="button"
              variant="outline"
              className="bg-gray-900 border-gray-800 text-gray-300 hover:text-white text-xs font-bold rounded-xl h-10 px-3 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Preview Front
            </Button>
          </Link>

          <Button
            type="button"
            onClick={handleRestoreDefaults}
            disabled={restoring}
            variant="outline"
            className="bg-gray-900 border-gray-800 text-gray-300 hover:text-white text-xs font-bold rounded-xl h-10 px-3 cursor-pointer"
          >
            {restoring ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            )}
            Restore Defaults (2–7)
          </Button>

          <Button
            type="button"
            onClick={loadCategories}
            variant="outline"
            className="bg-gray-900 border-gray-800 text-gray-300 hover:text-white text-xs font-bold rounded-xl h-10 px-3 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>

          <Button
            type="button"
            onClick={handleOpenAdd}
            className="bg-gradient-to-r from-pink-600 to-indigo-600 hover:from-pink-500 hover:to-indigo-500 text-white text-xs font-black rounded-xl h-10 px-4 shadow-md shadow-pink-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Increase / Add Icon
          </Button>
        </div>
      </div>

      {/* Live Telemetry Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0f1118] border border-gray-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Active Front Icons
            </p>
            <p className="text-2xl font-black text-white mt-0.5">
              {activeFrontIconsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <Eye className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#0f1118] border border-gray-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Total Category Groups
            </p>
            <p className="text-2xl font-black text-white mt-0.5">
              {categories.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center">
            <Tags className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#0f1118] border border-gray-800 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Chat Product Options
            </p>
            <p className="text-2xl font-black text-white mt-0.5">
              {totalProductOptionsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
        </div>
      </div>

      {actionNotice && (
        <div
          className={`p-3 border text-xs font-bold rounded-2xl flex items-center gap-2 animate-in fade-in ${
            actionNotice.type === "error"
              ? "bg-red-500/10 border-red-500/30 text-red-300"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionNotice.text}</span>
        </div>
      )}

      {/* Categories Grid */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-2 text-gray-400">
          <Loader2 className="w-6 h-6 animate-spin text-pink-500" />
          <span className="text-xs font-bold">
            Loading Front Icons &amp; Categories...
          </span>
        </div>
      ) : categories.length === 0 ? (
        <div className="py-16 text-center text-gray-500 text-xs font-semibold bg-[#0f1118] border border-gray-800 rounded-3xl space-y-3">
          <p>No category icons found.</p>
          <Button
            type="button"
            onClick={handleOpenAdd}
            className="bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold rounded-xl"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add First Icon
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat, idx) => {
            const accent = getAccentStyle(cat.accentColor);
            return (
              <div
                key={cat._id}
                className="bg-[#0f1118] border border-gray-800 hover:border-gray-700 rounded-3xl p-5 shadow-xl transition-all space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  {/* Top Icon + Title + Visibility Toggle */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-2xl bg-[#181c28] border border-gray-700/80 flex items-center justify-center shrink-0 ${accent.iconClass}`}
                      >
                        <FontAwesomeCategoryIcon iconKey={cat.icon} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-900 text-gray-400 border border-gray-800">
                            #{cat.order || idx + 1}
                          </span>
                          <h3 className="font-bold text-white text-sm truncate">
                            {cat.name}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-gray-500 block truncate mt-0.5">
                          /{cat.slug}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(cat)}
                      title="Toggle visibility on front homepage"
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                        cat.isFeatured
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                          : "bg-gray-900 text-gray-400 border-gray-800 hover:text-white"
                      }`}
                    >
                      {cat.isFeatured ? (
                        <>
                          <Eye className="w-3 h-3" /> Front On
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" /> Hidden
                        </>
                      )}
                    </button>
                  </div>

                  {/* Product Category Options List */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                        Chat Text Options ({cat.items?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(cat, true)}
                        className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Item
                      </button>
                    </div>

                    <div className="max-h-36 overflow-y-auto pr-1 space-y-1.5 custom-scrollbar">
                      {(cat.items || []).length === 0 ? (
                        <p className="text-[11px] text-gray-500 italic">
                          No product options added yet. Click &quot;Add Item&quot; to add.
                        </p>
                      ) : (
                        cat.items.map((item, i) => (
                          <div
                            key={i}
                            className="p-2 rounded-xl bg-gray-900/70 border border-gray-800/80"
                          >
                            <div className="text-[11px] font-semibold text-gray-200 truncate">
                              {item.category}
                            </div>
                            <div className="text-[10px] text-gray-400 truncate mt-0.5">
                              {item.products}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-gray-800/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleReorder(cat._id, "up")}
                      className="p-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 disabled:opacity-30 text-gray-300 hover:text-white border border-gray-800 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      title="Move earlier"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === categories.length - 1}
                      onClick={() => handleReorder(cat._id, "down")}
                      className="p-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 disabled:opacity-30 text-gray-300 hover:text-white border border-gray-800 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      title="Move later"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(cat, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-gray-200 hover:text-white border border-gray-800 transition-colors text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      title="Edit Icon, Products & Details"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit All
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(cat)}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 border border-red-500/20 transition-colors cursor-pointer"
                      title="Delete Category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#12151f] border border-gray-800 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95 overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 shrink-0">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl bg-gray-900 border border-gray-700 flex items-center justify-center ${
                    getAccentStyle(formData.accentColor).iconClass
                  }`}
                >
                  <FontAwesomeCategoryIcon iconKey={formData.icon} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    {editingCategory
                      ? `Edit "${editingCategory.name}"`
                      : "Increase / Add New Front Icon & Category"}
                  </h2>
                  <p className="text-[11px] text-gray-400">
                    Choose a Font Awesome icon, accent color, and manage all product category items.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Form Body */}
            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-6 space-y-5 text-xs"
            >
              {/* Title, Slug & Order */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="text-gray-400 font-semibold mb-1 block">
                    Category / Icon Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 8. HVAC & Mechanical Systems"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-800 text-white font-semibold focus:border-pink-500 outline-none"
                    required
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="text-gray-400 font-semibold mb-1 block">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    placeholder="auto-generated-slug"
                    value={formData.slug}
                    onChange={(e) =>
                      setFormData({ ...formData, slug: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-800 text-white font-mono focus:border-pink-500 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-gray-400 font-semibold mb-1 block">
                    Order #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.order}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        order: parseInt(e.target.value || "1", 10),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-800 text-white font-mono focus:border-pink-500 outline-none"
                  />
                </div>
              </div>

              {/* Font Awesome Visual Icon Picker */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-gray-400 font-semibold">
                    Select Real Font Awesome Icon
                  </label>
                  <input
                    type="text"
                    placeholder="Filter icons (e.g. solar, brick, truck)..."
                    value={iconSearch}
                    onChange={(e) => setIconSearch(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-gray-900 border border-gray-800 text-white text-[11px] focus:border-indigo-500 outline-none w-full sm:w-56"
                  />
                </div>

                <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-2 max-h-40 overflow-y-auto p-2.5 rounded-2xl bg-gray-900/70 border border-gray-800">
                  {filteredIcons.map((entry) => {
                    const selected = formData.icon === entry.key;
                    const accentClass = getAccentStyle(
                      formData.accentColor
                    ).iconClass;
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, icon: entry.key })
                        }
                        title={entry.label}
                        className={`h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                          selected
                            ? `bg-indigo-600/25 border-indigo-400 ring-2 ring-indigo-500/40 ${accentClass}`
                            : "bg-gray-900 border-gray-800 text-gray-300 hover:border-gray-600 hover:text-white"
                        }`}
                      >
                        <FontAwesomeCategoryIcon iconKey={entry.key} />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color Picker */}
              <div className="space-y-2">
                <label className="text-gray-400 font-semibold block">
                  Icon Accent Color
                </label>
                <div className="flex flex-wrap gap-2">
                  {Object.values(FRONT_CATEGORY_COLORS).map((c) => {
                    const active = formData.accentColor === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, accentColor: c.key })
                        }
                        className={`px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                          active
                            ? "bg-gray-800 border-white text-white"
                            : "bg-gray-900 border-gray-800 text-gray-400 hover:text-white"
                        }`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${c.swatchClass}`}
                        />
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sub-categories / Products Items Manager */}
              <div className="space-y-2.5 pt-2 border-t border-gray-800">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-white font-bold text-xs block">
                      Product Categories &amp; Items ({formData.items.length})
                    </label>
                    <p className="text-[11px] text-gray-400">
                      Shown as clickable text options in chat when a customer clicks this icon.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={handleAddItemRow}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold rounded-xl h-8 px-3 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Product Category
                  </Button>
                </div>

                <div className="space-y-2">
                  {formData.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-2xl bg-gray-900/70 border border-gray-800 items-start"
                    >
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          placeholder="Product Category (e.g. Cement)"
                          value={item.category}
                          onChange={(e) =>
                            handleUpdateItemRow(idx, "category", e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-gray-950 border border-gray-800 text-white font-semibold focus:border-indigo-500 outline-none text-[11px]"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          placeholder="Products (e.g. OPC, PPC, white cement...)"
                          value={item.products}
                          onChange={(e) =>
                            handleUpdateItemRow(idx, "products", e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-gray-950 border border-gray-800 text-gray-200 focus:border-indigo-500 outline-none text-[11px]"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveItemRow(idx)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 cursor-pointer"
                          title="Remove this option"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Show on Front Screen Toggle */}
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isFeatured}
                    onChange={(e) =>
                      setFormData({ ...formData, isFeatured: e.target.checked })
                    }
                    className="rounded accent-pink-500"
                  />
                  <span className="font-semibold text-gray-300">
                    Show this Icon on Customer Front Screen (Homepage &amp; Chat)
                  </span>
                </label>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-gray-800">
                <Button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  variant="outline"
                  className="bg-gray-900 border-gray-800 text-gray-300 hover:text-white text-xs rounded-xl h-9 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-gradient-to-r from-pink-600 to-indigo-600 hover:from-pink-500 hover:to-indigo-500 text-white text-xs font-bold rounded-xl h-9 px-5 shadow-md shadow-pink-600/20 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Icon & Options"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
