"use client";

import ProductMediaEditor from "./ProductMediaEditor";
import type { getAdminProductsList, getCategories, getBrands } from "@/lib/actions";
import React, { useState, useTransition, useDeferredValue, useEffect } from "react";
import { useRouter } from "next/navigation";
import { updateStockInline, updatePriceInline, createProductAdmin, updateProductAdmin } from "@/lib/actions";
import { setProductFlags, deleteProductAdmin } from "@/lib/adminActions";
import { compressImageToDataUrl } from "@/lib/clientImage";
import { toast } from "@/components/admin/Toaster";
import { Search, Save, X, Edit2, CheckCircle2, ShieldAlert, Loader, Plus, Upload, Download, Eye, EyeOff, Star, Trash2, ExternalLink, ChevronDown, RotateCcw } from "lucide-react";

interface ProductsManagementClientProps {
  products: Awaited<ReturnType<typeof getAdminProductsList>>;
  categories: Awaited<ReturnType<typeof getCategories>>;
  brands: Awaited<ReturnType<typeof getBrands>>;
}

export default function ProductsManagementClient({
  products,
  categories,
  brands,
}: ProductsManagementClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [paging, setPaging] = useState({key:'',limit:50});
  const [categoryFilter, setCategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const pageKey = `${deferredSearchQuery}|${categoryFilter}|${brandFilter}|${statusFilter}`;
  const visibleCount = paging.key === pageKey ? paging.limit : 50;

  // Table Inline Edit States
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<number>(0);

  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [editingStockVal, setEditingStockVal] = useState<number>(0);

  const [loadingRowId, setLoadingRowId] = useState<string | null>(null);
  const [successRowId, setSuccessRowId] = useState<string | null>(null);

  // --- Modal Add/Edit Product States ---
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [editProductId, setEditProductId] = useState<string | null>(null);

  const [formName, setFormName] = useState("");
  const [formNameML, setFormNameML] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formSku, setFormSku] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formDescriptionML, setFormDescriptionML] = useState("");
  const [formMrp, setFormMrp] = useState<number>(0);
  const [formPrice, setFormPrice] = useState<number>(0);
  const [formCostPrice, setFormCostPrice] = useState<number>(0);
  const [formGstRate, setFormGstRate] = useState<number>(18);
  const [formUnit, setFormUnit] = useState("piece");
  const [formStock, setFormStock] = useState<number>(0);
  const [originalStock,setOriginalStock]=useState<number|undefined>(undefined);
  const [formCategoryId, setFormCategoryId] = useState("");
  const [formBrandId, setFormBrandId] = useState("");
  const [formPhotos, setFormPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  // Lock background page scroll while any modal is open
  useEffect(() => {
    if (!isModalOpen && !deleteTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && deleteTarget && !isPending) setDeleteTarget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isModalOpen, deleteTarget, isPending]);

  const clearSelectedPhoto = () => {
    setFormPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.preview));
      return [];
    });
  };

  const removeSelectedPhoto = (index: number) => {
    setFormPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!picked.length) return;
    const remaining = 4 - formPhotos.length;
    if (remaining <= 0) {
      toast.error("You can add up to 4 photos per product.");
      return;
    }
    const valid: { file: File; preview: string }[] = [];
    for (const file of picked.slice(0, remaining)) {
      if (!file.type.startsWith("image/")) {
        toast.error(`"${file.name}" is not a JPG, PNG, or WebP image.`);
        continue;
      }
      if (file.size > 8 * 1024 * 1024) {
        toast.error(`"${file.name}" is larger than 8 MB.`);
        continue;
      }
      valid.push({ file, preview: URL.createObjectURL(file) });
    }
    if (picked.length > remaining) {
      toast.error(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} allowed (max 4).`);
    }
    if (valid.length) setFormPhotos((prev) => [...prev, ...valid]);
  };

  // Client-side Filter
  const filteredProducts = products.filter((prod) => {
    const matchesSearch =
      prod.name.toLowerCase().includes(deferredSearchQuery.toLowerCase()) ||
      prod.sku.toLowerCase().includes(deferredSearchQuery.toLowerCase()) ||
      prod.barcode?.toLowerCase().includes(deferredSearchQuery.toLowerCase()) ||
      prod.brand?.name.toLowerCase().includes(deferredSearchQuery.toLowerCase());
    const matchesCategory = categoryFilter ? prod.category?.slug === categoryFilter : true;
    const matchesBrand = brandFilter ? prod.brand?.slug === brandFilter : true;
    const matchesStatus =
      statusFilter === "visible" ? prod.isActive :
      statusFilter === "hidden" ? !prod.isActive :
      statusFilter === "featured" ? prod.isFeatured :
      statusFilter === "low" ? prod.stock <= prod.lowStockAlert :
      statusFilter === "no-price" ? !(prod.price > 0) : true;
    return matchesSearch && matchesCategory && matchesBrand && matchesStatus;
  });

  // Handle price save inline
  const handleSavePrice = (productId: string, variantId: string | null, newPrice: number) => {
    const uniqueId = variantId ? `${productId}-${variantId}` : productId;
    setLoadingRowId(uniqueId);

    startTransition(async () => {
      const res = await updatePriceInline(productId, variantId, newPrice);
      setLoadingRowId(null);
      if (res.success) {
        setEditingPriceId(null);
        setSuccessRowId(uniqueId);
        router.refresh();
        setTimeout(() => setSuccessRowId(null), 1500);
      } else {
        toast.error(res.error || "Failed to update price.");
      }
    });
  };

  // Handle stock save inline
  const handleSaveStock = (productId: string, variantId: string | null, newStock: number) => {
    const uniqueId = variantId ? `${productId}-${variantId}` : productId;
    setLoadingRowId(uniqueId);

    startTransition(async () => {
      const res = await updateStockInline(productId, variantId, newStock, products.find(p=>p.id===productId)?.variants.find(v=>v.id===variantId)?.stock ?? products.find(p=>p.id===productId)?.stock);
      setLoadingRowId(null);
      if (res.success) {
        setEditingStockId(null);
        setSuccessRowId(uniqueId);
        router.refresh();
        setTimeout(() => setSuccessRowId(null), 1500);
      } else {
        toast.error(res.error || "Failed to update stock.");
      }
    });
  };

  const handleFlags = (prodId: string, flags: { isActive?: boolean; isFeatured?: boolean }, message: string) => {
    setLoadingRowId(prodId);
    startTransition(async () => {
      const res = await setProductFlags(prodId, flags);
      setLoadingRowId(null);
      if (res.success) {
        toast.success(message);
        router.refresh();
      } else toast.error(res.error);
    });
  };

  const handleDelete = (prod: { id: string; name: string }) => {
    setDeleteTarget(prod);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setLoadingRowId(target.id);
    startTransition(async () => {
      const res = await deleteProductAdmin(target.id);
      setLoadingRowId(null);
      setDeleteTarget(null);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(res.archived ? "Product is on past orders, so it was hidden instead." : "Product deleted.");
        router.refresh();
      }
    });
  };

  const handleExportCSV = () => {
    if (products.length === 0) {
      toast.error("No products available to export.");
      return;
    }
    const header = "Name,SKU,Price,MRP,Stock,Category,Brand\n";
    const rows = products
      .map(
        (p) =>
          `"${p.name}","${p.sku}",${p.price},${p.mrp},${p.stock},"${p.category?.name || ""}","${
            p.brand?.name || ""
          }"`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Goodwill_Inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        toast.error("CSV file must have a header row and at least 1 product row.");
        return;
      }
      const rows = [];
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(",");
        if (parts.length >= 3) {
          rows.push({
            name: parts[0]?.trim(),
            sku: parts[1]?.trim(),
            price: parseFloat(parts[2]),
            mrp: parseFloat(parts[3] || parts[2]),
            stock: parseInt(parts[4] || "10"),
            categoryName: parts[5]?.trim() || "Electrical",
            brandName: parts[6]?.trim() || "General",
            imageUrl: parts[7]?.trim() || "",
          });
        }
      }
      const { bulkImportProducts } = await import("@/lib/actions");
      const res = await bulkImportProducts(rows);
      if (res.success) {
        toast.success(`Import finished: ${res.createdCount} products imported successfully.`);
      } else {
        toast.error(res.error || "Failed to import CSV.");
      }
    } catch (err: unknown) {
      toast.error("Error reading CSV file: " + (err instanceof Error ? err.message : "Unexpected error"));
    } finally {
      e.target.value = "";
    }
  };

  // Open modal for Adding
  const handleOpenAddModal = () => {
    setModalMode("add");
    setEditProductId(null);
    setFormName("");
    setFormNameML("");
    setFormSlug("");
    setFormSku("");
    setFormDescription("");
    setFormDescriptionML("");
    setFormMrp(0);
    setFormPrice(0);
    setFormCostPrice(0);
    setFormGstRate(18);
    setFormUnit("piece");
    setFormStock(0); setOriginalStock(undefined);
    setFormCategoryId(categories[0]?.id || "");
    setFormBrandId(brands[0]?.id || "");
    clearSelectedPhoto();
    setIsModalOpen(true);
  };

  // Open modal for Editing
  const handleOpenEditModal = (prod: Awaited<ReturnType<typeof getAdminProductsList>>[number]) => {
    setModalMode("edit");
    setEditProductId(prod.id);
    setFormName(prod.name);
    setFormNameML(prod.nameML || "");
    setFormSlug(prod.slug);
    setFormSku(prod.sku);
    setFormDescription(prod.description || "");
    setFormDescriptionML(prod.descriptionML || "");
    setFormMrp(prod.mrp);
    setFormPrice(prod.price);
    setFormCostPrice(prod.costPrice || 0);
    setFormGstRate(prod.gstRate);
    setFormUnit(prod.unit);
    setFormStock(prod.stock); setOriginalStock(prod.stock);
    setFormCategoryId(prod.categoryId);
    setFormBrandId(prod.brandId || "");
    clearSelectedPhoto();
    setIsModalOpen(true);
  };

  // Handle Modal Form Submit
  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingRowId("modal");

    const payload = {
      name: formName,
      nameML: formNameML,
      slug: formSlug || formName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      sku: formSku,
      description: formDescription,
      descriptionML: formDescriptionML,
      mrp: Number(formMrp),
      price: Number(formPrice),
      costPrice: Number(formCostPrice),
      gstRate: Number(formGstRate),
      unit: formUnit,
      stock: Number(formStock),
      expectedStock: originalStock,
      categoryId: formCategoryId,
      brandId: formBrandId || undefined,
    };

    startTransition(async () => {
      const wasAdd = modalMode === "add";
      let res;
      if (wasAdd) {
        res = await createProductAdmin(payload);
      } else {
        res = await updateProductAdmin(editProductId!, payload);
      }
      setLoadingRowId(null);
      if (res.success) {
        if (res.product) setOriginalStock(res.product.stock);
        if (wasAdd && res.product) {
          const newId = res.product.id;
          if (formPhotos.length > 0) {
            setIsUploadingPhoto(true);
            try {
              let failedCount = 0;
              for (const [idx, photo] of formPhotos.entries()) {
                try {
                  const dataUrl = await compressImageToDataUrl(photo.file, { fit: "contain", ratio: "square" });
                  const fd = new FormData();
                  fd.set("productId", newId);
                  fd.set("dataUrl", dataUrl);
                  fd.set("alt", idx === 0 ? formName : `${formName} (${idx + 1})`);
                  fd.set("fit", "contain");
                  fd.set("ratio", "square");
                  const up = await fetch("/api/admin/media", { method: "POST", body: fd });
                  const data = await up.json().catch(() => null);
                  if (!up.ok || !data?.success) failedCount += 1;
                } catch {
                  failedCount += 1;
                }
              }
              if (failedCount > 0) {
                toast.error(`Product saved, but ${failedCount} photo${failedCount === 1 ? "" : "s"} failed to upload.`);
              }
            } finally {
              setIsUploadingPhoto(false);
              clearSelectedPhoto();
            }
          }
          setOriginalStock(res.product.stock);
        }
        toast.success(wasAdd ? "Product added." : "Product updated.");
        setIsModalOpen(false);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to save product.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Search, Filters & Management Actions Card */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-col gap-4">
        {/* Top Tier: Expanded Search Bar + Action Buttons Cluster */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3.5">
          {/* Prominent Search Bar */}
          <div className="relative flex-1 min-w-[260px] md:min-w-[360px] max-w-2xl group">
            <Search
              size={17}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-gold transition-colors pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products by name, SKU, brand, or barcode..."
              className="w-full h-11 pl-10 pr-9 border border-slate-200/90 rounded-xl bg-slate-50/70 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/60 transition-all shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Action Buttons: Compact & Grouped to the side */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap flex-shrink-0 self-end md:self-auto">
            <button
              type="button"
              onClick={handleExportCSV}
              title="Export catalogue as CSV"
              className="h-10 px-3.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <Download size={14} className="text-slate-500" />
              <span>Export CSV</span>
            </button>

            <label
              title="Import products from CSV"
              className="h-10 px-3.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <Upload size={14} className="text-slate-500" />
              <span>Import CSV</span>
              <input
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={handleImportCSV}
              />
            </label>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="h-10 px-4 rounded-xl bg-ink hover:bg-gold text-white hover:text-ink font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer ml-0.5"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Add Product</span>
            </button>
          </div>
        </div>

        {/* Bottom Tier: Filter Dropdowns + Reset Button + Count Badge */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category Filter */}
            <div className="relative">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`h-9 pl-3 pr-8 text-xs font-semibold rounded-xl border transition-all appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-gold/30 ${
                  categoryFilter
                    ? "bg-gold/10 border-gold/50 text-ink"
                    : "bg-slate-50 hover:bg-slate-100/70 border-slate-200 text-slate-700"
                }`}
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>

            {/* Brand Filter */}
            <div className="relative">
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className={`h-9 pl-3 pr-8 text-xs font-semibold rounded-xl border transition-all appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-gold/30 ${
                  brandFilter
                    ? "bg-gold/10 border-gold/50 text-ink"
                    : "bg-slate-50 hover:bg-slate-100/70 border-slate-200 text-slate-700"
                }`}
              >
                <option value="">All Brands</option>
                {Array.from(new Map(brands.map((br) => [br.name.trim().toLowerCase(), br])).values()).map((br) => (
                  <option key={br.id} value={br.slug}>
                    {br.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>

            {/* Status Filter */}
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={`h-9 pl-3 pr-8 text-xs font-semibold rounded-xl border transition-all appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-gold/30 ${
                  statusFilter
                    ? "bg-gold/10 border-gold/50 text-ink"
                    : "bg-slate-50 hover:bg-slate-100/70 border-slate-200 text-slate-700"
                }`}
              >
                <option value="">All Status</option>
                <option value="visible">Visible on site</option>
                <option value="hidden">Hidden</option>
                <option value="featured">Featured</option>
                <option value="low">Low stock</option>
                <option value="no-price">No price set</option>
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>

            {/* Clear Filters Button */}
            {(searchQuery || categoryFilter || brandFilter || statusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("");
                  setBrandFilter("");
                  setStatusFilter("");
                }}
                className="h-9 px-2.5 text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                title="Reset all filters and search"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Product Count Pill */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200/80 text-xs text-slate-600 font-medium">
            <span className="font-bold text-ink">{filteredProducts.length}</span>
            <span className="text-slate-400">of</span>
            <span className="font-semibold text-slate-700">{products.length}</span>
            <span className="text-slate-500">products</span>
          </div>
        </div>
      </div>

      {/* Inventory Table Card */}
      <div className="bg-white rounded-3xl border border-slate-200/60 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 font-bold uppercase tracking-wider">
                <th className="py-4 px-6">Product Details</th>
                <th className="py-4 px-4">Brand</th>
                <th className="py-4 px-4">SKU</th>
                <th className="py-4 px-4">Selling Price</th>
                <th className="py-4 px-4">Stock Qty</th>
                <th className="py-4 px-4">Status</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
              {filteredProducts.length > 0 ? (
                filteredProducts.slice(0,visibleCount).map((prod) => {
                  const uniqueId = prod.id;
                  const isLoading = loadingRowId === uniqueId;
                  const isSuccess = successRowId === uniqueId;

                  return (
                    <tr key={prod.id} className="hover:bg-slate-50/50 transition-colors">
                      {/* Name & Category */}
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-100 overflow-hidden flex-shrink-0">
                            {prod.images?.[0]?.url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={prod.images[0].url} alt="" className="w-full h-full object-contain" loading="lazy" />
                            )}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className={`font-bold text-sm truncate max-w-[18rem] ${prod.isActive ? "text-slate-800" : "text-slate-400 line-through"}`}>{prod.name}</span>
                            <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                              {prod.category?.name}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Brand */}
                      <td className="py-4 px-4 text-slate-600">
                        {prod.brand?.name || "-"}
                      </td>

                      {/* SKU */}
                      <td className="py-4 px-4 font-mono text-slate-500 uppercase">
                        {prod.sku}
                      </td>

                      {/* Price (Editable) */}
                      <td className="py-4 px-4">
                        {editingPriceId === prod.id ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-400">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              autoFocus
                              onFocus={(e) => e.currentTarget.select()}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSavePrice(prod.id, null, editingPriceVal);
                                } else if (e.key === "Escape") {
                                  setEditingPriceId(null);
                                }
                              }}
                              value={editingPriceVal}
                              onChange={(e) => setEditingPriceVal(Number(e.target.value))}
                              className="w-20 px-2 py-1 border border-gold/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-gold/25 text-xs font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              title="Save price"
                              aria-label="Save price"
                              onClick={() => handleSavePrice(prod.id, null, editingPriceVal)}
                              disabled={isPending}
                              className="p-1 rounded text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            >
                              <Save size={14} />
                            </button>
                            <button
                              type="button"
                              title="Cancel"
                              aria-label="Cancel price edit"
                              onClick={() => setEditingPriceId(null)}
                              className="p-1 rounded text-red-500 hover:bg-red-50 cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingPriceId(prod.id);
                              setEditingPriceVal(prod.price);
                            }}
                            className="flex items-center gap-1.5 hover:text-ink border border-transparent hover:border-slate-200 hover:bg-white px-2 py-1 rounded transition-all group cursor-pointer"
                          >
                            <span>₹{prod.price}</span>
                            <Edit2 size={12} className="text-slate-300 group-hover:text-gold transition-colors" />
                          </button>
                        )}
                      </td>

                      {/* Stock (Editable) */}
                      <td className="py-4 px-4">
                        {editingStockId === prod.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              autoFocus
                              onFocus={(e) => e.currentTarget.select()}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveStock(prod.id, null, editingStockVal);
                                } else if (e.key === "Escape") {
                                  setEditingStockId(null);
                                }
                              }}
                              value={editingStockVal}
                              onChange={(e) => setEditingStockVal(Number(e.target.value))}
                              className="w-20 px-2 py-1 border border-gold/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-gold/25 text-xs font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              title="Save stock"
                              aria-label="Save stock"
                              onClick={() => handleSaveStock(prod.id, null, editingStockVal)}
                              disabled={isPending}
                              className="p-1 rounded text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            >
                              <Save size={14} />
                            </button>
                            <button
                              type="button"
                              title="Cancel"
                              aria-label="Cancel stock edit"
                              onClick={() => setEditingStockId(null)}
                              className="p-1 rounded text-red-500 hover:bg-red-50 cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingStockId(prod.id);
                              setEditingStockVal(prod.stock);
                            }}
                            className="flex items-center gap-1.5 hover:text-ink border border-transparent hover:border-slate-200 hover:bg-white px-2 py-1 rounded transition-all group cursor-pointer"
                          >
                            <span className={prod.stock <= prod.lowStockAlert ? "text-red-600 font-bold" : ""}>
                              {prod.stock} {prod.unit}s
                            </span>
                            <Edit2 size={12} className="text-slate-300 group-hover:text-gold transition-colors" />
                          </button>
                        )}
                      </td>

                      {/* Status / Feedbacks */}
                      <td className="py-4 px-4">
                        {isLoading ? (
                          <div className="flex items-center gap-1 text-gold-dark font-bold">
                            <Loader size={12} className="animate-spin" />
                            <span>Saving</span>
                          </div>
                        ) : isSuccess ? (
                          <div className="flex items-center gap-1 text-emerald-600 font-bold animate-fade-in">
                            <CheckCircle2 size={12} />
                            <span>Saved</span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            {prod.isActive ? (
                              <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded font-bold uppercase text-[11px] tracking-wider">Visible</span>
                            ) : (
                              <span className="text-slate-500 bg-slate-100 px-2 py-0.5 rounded font-bold uppercase text-[11px] tracking-wider">Hidden</span>
                            )}
                            {prod.stock <= prod.lowStockAlert && (
                              <span className="flex items-center gap-1 text-red-600 font-bold text-[11px]">
                                <ShieldAlert size={11} /> Low stock
                              </span>
                            )}
                            {!(prod.price > 0) && <span className="text-amber-600 font-bold text-[11px]">No price</span>}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-6">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleFlags(prod.id, { isFeatured: !prod.isFeatured }, prod.isFeatured ? "Removed from featured." : "Marked as featured.")}
                            disabled={isPending}
                            title={prod.isFeatured ? "Remove from featured" : "Mark as featured"}
                            className={`p-2 rounded-lg hover:bg-paper transition-colors cursor-pointer ${prod.isFeatured ? "text-gold" : "text-slate-300 hover:text-gold-dark"}`}
                          >
                            <Star size={15} fill={prod.isFeatured ? "currentColor" : "none"} />
                          </button>
                          <button
                            onClick={() => handleFlags(prod.id, { isActive: !prod.isActive }, prod.isActive ? "Hidden from the website." : "Now visible on the website.")}
                            disabled={isPending}
                            title={prod.isActive ? "Hide from website" : "Show on website"}
                            className="p-2 rounded-lg text-slate-400 hover:text-ink hover:bg-paper transition-colors cursor-pointer"
                          >
                            {prod.isActive ? <Eye size={15} /> : <EyeOff size={15} />}
                          </button>
                          <a
                            href={`/product/${prod.slug}`}
                            target="_blank"
                            rel="noopener"
                            title="View on website"
                            className="p-2 rounded-lg text-slate-400 hover:text-ink hover:bg-paper transition-colors"
                          >
                            <ExternalLink size={15} />
                          </a>
                          <button
                            onClick={() => handleDelete(prod)}
                            disabled={isPending}
                            title="Delete product"
                            className="p-2 rounded-lg text-slate-300 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                          <button
                            onClick={() => handleOpenEditModal(prod)}
                            className="ml-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-gold/40 hover:bg-paper hover:text-ink font-semibold text-xs transition-all cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 px-6 text-center text-slate-400 font-semibold">
                    No products matching your search criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredProducts.length > visibleCount && (
            <div className="p-4 text-center">
              <button type="button" className="btn-dark" onClick={() => setPaging({key:pageKey,limit:visibleCount+50})}>
                Show more products ({visibleCount} of {filteredProducts.length})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* --- ADD / EDIT PRODUCT MODAL --- */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-4 overscroll-contain">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 max-w-2xl w-full max-h-[90vh] overflow-y-auto overscroll-contain p-6 md:p-8 animate-fade-in relative flex flex-col gap-6">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <h2 className="text-lg font-semibold text-ink tracking-tight">
                {modalMode === "add" ? "Add New Product" : "Edit Product Details"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-full border border-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Form — clean essentials first */}
            <form onSubmit={handleModalSubmit} className="flex flex-col gap-4 text-xs font-semibold text-slate-700">
              {/* Product Name */}
              <div className="flex flex-col gap-1.5">
                <label>Product Name *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Legrand Arteor Switch"
                  className="adm-input w-full"
                />
              </div>

              {/* SKU, Category & Brand */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label>SKU *</label>
                  <input
                    type="text"
                    required
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="e.g. LEG-ART-SW"
                    className="adm-input w-full uppercase"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label>Category *</label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="adm-input w-full bg-white cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label>Brand</label>
                  <select
                    value={formBrandId}
                    onChange={(e) => setFormBrandId(e.target.value)}
                    className="adm-input w-full bg-white cursor-pointer"
                  >
                    <option value="">None</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pricing & Stock essentials */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label>Selling Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="adm-input w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label>MRP (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formMrp}
                    onChange={(e) => setFormMrp(Number(e.target.value))}
                    className="adm-input w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label>Stock Qty *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.001"
                    value={formStock}
                    onChange={(e) => setFormStock(Number(e.target.value))}
                    className="adm-input w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label>Unit *</label>
                  <input
                    type="text"
                    required
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="piece"
                    className="adm-input w-full"
                  />
                </div>
              </div>

              {/* Photo Upload for new product (up to 4 photos, replaces Product Image URL) */}
              {modalMode === "add" && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label>Product Photos (up to 4)</label>
                    <span className="text-[11px] font-normal text-slate-500">{formPhotos.length} / 4 added</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {formPhotos.map((photo, idx) => (
                      <div
                        key={photo.preview}
                        className="relative aspect-square rounded-2xl overflow-hidden border border-ink/10 bg-white group"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.preview}
                          alt={`Selected photo ${idx + 1}`}
                          className="w-full h-full object-contain p-1.5"
                        />
                        {idx === 0 && (
                          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-ink text-white text-[10px] font-semibold">
                            Main
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeSelectedPhoto(idx)}
                          aria-label={`Remove photo ${idx + 1}`}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-white/95 border border-ink/10 text-slate-600 hover:text-rose-600 flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}

                    {formPhotos.length < 4 && (
                      <label className="aspect-square flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border border-dashed border-ink/20 bg-paper/40 hover:bg-paper hover:border-gold transition-colors cursor-pointer text-center">
                        <span className="w-9 h-9 rounded-full bg-white border border-ink/10 flex items-center justify-center text-ink">
                          <Upload size={15} />
                        </span>
                        <span className="text-[11px] font-semibold text-ink">Add photo</span>
                        <span className="text-[10px] font-normal text-slate-500">JPG, PNG, WebP</span>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoSelect}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Optional extra fields tucked neatly away */}
              <details className="rounded-2xl border border-ink/10 bg-paper/30 px-4 py-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600 hover:text-ink">
                  More details (optional)
                </summary>
                <div className="mt-3.5 flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label>Description</label>
                    <textarea
                      rows={2}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Key specs, build, or features…"
                      className="adm-input w-full"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label>GST Rate (%)</label>
                      <input
                        type="number"
                        value={formGstRate}
                        onChange={(e) => setFormGstRate(Number(e.target.value))}
                        className="adm-input w-full"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label>Cost Price (₹)</label>
                      <input
                        type="number"
                        value={formCostPrice}
                        onChange={(e) => setFormCostPrice(Number(e.target.value))}
                        className="adm-input w-full"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label>URL Slug</label>
                      <input
                        type="text"
                        value={formSlug}
                        onChange={(e) => setFormSlug(e.target.value)}
                        placeholder="auto-generated"
                        className="adm-input w-full"
                      />
                    </div>
                  </div>
                </div>
              </details>

              {/* Modal footer submit */}
              <div className="flex gap-3 mt-2 border-t border-ink/[0.06] pt-4 justify-end">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="adm-btn-ghost px-5 py-2.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || isUploadingPhoto}
                  className="adm-btn px-6 py-2.5 text-xs flex items-center gap-1.5"
                >
                  {isPending || isUploadingPhoto ? (
                    <>
                      <Loader size={13} className="animate-spin" />
                      <span>{isUploadingPhoto ? "Uploading…" : "Saving…"}</span>
                    </>
                  ) : (
                    <span>Save Product</span>
                  )}
                </button>
              </div>
            </form>
            {modalMode === "edit" && products.find(p=>p.id===editProductId) && <div className="mt-6 border-t pt-6"><ProductMediaEditor key={editProductId} product={products.find(p=>p.id===editProductId)!}/></div>}
          </div>
        </div>
      )}

      {/* --- DELETE CONFIRMATION MODAL --- */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-product-title"
          onClick={() => !isPending && setDeleteTarget(null)}
          className="fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4 overscroll-contain"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-ink/10 max-w-sm w-full p-6 flex flex-col gap-4 animate-fade-in"
          >
            <div className="flex items-start gap-3.5">
              <span className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={18} />
              </span>
              <div className="min-w-0">
                <h2 id="delete-product-title" className="text-base font-semibold text-ink">
                  Delete this product?
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Are you sure you want to delete <span className="font-semibold text-ink">&ldquo;{deleteTarget.name}&rdquo;</span>? Products used on past orders will be hidden instead.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-ink/[0.06]">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeleteTarget(null)}
                className="adm-btn-ghost px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={confirmDelete}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isPending ? (
                  <>
                    <Loader size={13} className="animate-spin" />
                    <span>Deleting…</span>
                  </>
                ) : (
                  <span>Yes, Delete</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
