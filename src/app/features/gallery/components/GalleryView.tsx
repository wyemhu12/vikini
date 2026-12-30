"use client";

import {
  Search,
  Image as ImageIcon,
  Loader2,
  Calendar,
  Filter,
  GitCompare,
  Check,
  X,
  Heart,
  AlertCircle,
  RotateCcw,
  FileCode2,
  Layers,
  ScanEye,
} from "lucide-react";
import Image from "next/image";
import AppFrame from "../../layout/components/AppFrame";
import { useTheme } from "../../chat/hooks/useTheme";
import { ImageSectionHeader } from "../../image-gen/components/ImageSectionHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveImageModelDisplay } from "@/lib/features/image-gen/modelCapabilities";
import ImageCompareModal from "./ImageCompareModal";
import { GalleryDetailDialog } from "./GalleryDetailDialog";
import {
  useGalleryController,
  DATE_FILTER_OPTIONS,
  MODE_FILTER_OPTIONS,
  type DateFilter,
} from "./hooks/useGalleryController";

export function GalleryView() {
  const { theme: _theme } = useTheme();
  const g = useGalleryController();
  const isEmptyLibrary = !g.loading && !g.error && g.images.length === 0 && !g.showFavoritesOnly;
  const isEmptyFavorites = g.showFavoritesOnly && g.images.length === 0;

  return (
    <AppFrame>
      <ImageSectionHeader />
      <div className="p-4 md:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {!isEmptyLibrary && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row gap-4">
                {/* Search */}
                <div className="relative flex-1 max-w-xl">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-(--muted)" />
                  <input
                    type="text"
                    placeholder={g.t("gallerySearch")}
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-(--raised) border border-(--line) focus:ring-2 focus:ring-(--accent) focus:outline-none transition-colors"
                    value={g.searchQuery}
                    onChange={(e) => g.setSearchQuery(e.target.value)}
                  />
                </div>

                {/* Filters */}
                <div className="flex gap-2 flex-wrap">
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--muted) pointer-events-none" />
                    <select
                      aria-label={g.t("galleryDateFilter")}
                      value={g.dateFilter}
                      onChange={(e) => g.setDateFilter(e.target.value as DateFilter)}
                      className="h-10 pl-9 pr-8 rounded-xl bg-(--raised) border border-(--line) focus:ring-2 focus:ring-(--accent) focus:outline-none appearance-none cursor-pointer text-sm"
                    >
                      {DATE_FILTER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {g.t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(g.availableModels.length > 0 || g.loading) && (
                    <div className="relative">
                      <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--muted) pointer-events-none" />
                      <select
                        aria-label={g.t("galleryModelFilter")}
                        value={g.modelFilter}
                        disabled={g.loading && g.availableModels.length === 0}
                        onChange={(e) => g.setModelFilter(e.target.value)}
                        className="w-44 sm:w-48 truncate h-10 pl-9 pr-8 rounded-xl bg-(--raised) border border-(--line) focus:ring-2 focus:ring-(--accent) focus:outline-none appearance-none cursor-pointer disabled:opacity-60 disabled:cursor-wait text-sm"
                      >
                        <option value="all">{g.t("galleryAllModels")}</option>
                        {g.availableModels.map((model) => (
                          <option key={model} value={model}>
                            {resolveImageModelDisplay(model).label}
                          </option>
                        ))}
                        {g.hasLegacyModels && (
                          <option value="legacy">{g.t("galleryLegacyModels")}</option>
                        )}
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    aria-pressed={g.showFavoritesOnly}
                    onClick={() => g.setShowFavoritesOnly(!g.showFavoritesOnly)}
                    className={`flex h-10 items-center gap-1.5 px-3 rounded-xl border text-sm font-medium transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 ${
                      g.showFavoritesOnly
                        ? "bg-(--soft) border-(--accent) text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${g.showFavoritesOnly ? "fill-current" : ""}`} />
                    {g.t("galleryFavorites") || "Favorites"}
                  </button>
                </div>
              </div>

              {/* Studio Mode Filter Pills */}
              {MODE_FILTER_OPTIONS.length > 0 && (
                <div
                  role="group"
                  aria-label={g.t("galleryModeFilter")}
                  className="flex items-center gap-2 overflow-x-auto pb-1 pr-6 scrollbar-hide [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] sm:[mask-image:none] sm:pr-0"
                >
                  {MODE_FILTER_OPTIONS.map((opt) => {
                    const active = g.modeFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => g.setModeFilter(opt.value)}
                        className={`touch-target-44 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 ${
                          active
                            ? "border-(--accent) bg-(--soft) text-(--accent)"
                            : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                        }`}
                      >
                        {g.t(opt.labelKey)}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Results Count + Compare Button */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-(--muted) min-w-0">
                  {g.t("galleryYourCreations")}
                  {!g.loading && (
                    <span className="ml-2 text-sm font-normal whitespace-nowrap">
                      ({g.filteredImages.length} {g.t("galleryImagesCount")})
                    </span>
                  )}
                </h2>

                <div className="flex items-center gap-2 shrink-0">
                  {g.compareMode && (
                    <>
                      <span className="text-sm text-(--muted) whitespace-nowrap">
                        {[g.compareImages[0], g.compareImages[1]].filter(Boolean).length}/2{" "}
                        {g.t("compareSelected") || "selected"}
                      </span>
                      {g.compareImages[0] && g.compareImages[1] && (
                        <button
                          type="button"
                          onClick={g.handleOpenCompare}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-(--accent) text-(--on-accent) font-bold whitespace-nowrap shrink-0 shadow-sm hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100"
                        >
                          <GitCompare className="w-4 h-4 shrink-0" />
                          {g.t("compareNow") || "Compare"}
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={g.handleToggleCompareMode}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-[background-color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 ${
                      g.compareMode
                        ? "bg-(--danger)/10 text-(--danger) border border-(--danger)/30 hover:bg-(--danger)/15"
                        : "bg-(--raised) border border-(--line) hover:bg-(--raised-hover)"
                    }`}
                  >
                    {g.compareMode ? (
                      <>
                        <X className="w-4 h-4" />
                        {g.t("cancel") || "Cancel"}
                      </>
                    ) : (
                      <>
                        <GitCompare className="w-4 h-4" />
                        {g.t("compareImages") || "Compare"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Grid */}
          {g.loading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square w-full rounded-xl" />
              ))}
            </div>
          ) : g.error && g.images.length === 0 ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-(--danger)/30 bg-(--danger)/10 px-6 py-12 text-center"
            >
              <AlertCircle aria-hidden="true" className="w-8 h-8 text-(--danger)" />
              <p className="text-sm font-medium text-(--text)">{g.error}</p>
              <button
                type="button"
                onClick={g.retryLoad}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-10 rounded-xl bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-sm font-medium text-(--text) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <RotateCcw aria-hidden="true" className="w-4 h-4" />
                {g.t("tryAgain")}
              </button>
            </div>
          ) : g.filteredImages.length === 0 ? (
            <EmptyState
              icon={<ImageIcon className="w-6 h-6" />}
              title={isEmptyFavorites ? g.t("galleryNoFavorites") : g.t("galleryNoImages")}
              action={
                isEmptyFavorites
                  ? {
                      label: g.t("galleryShowAllImages"),
                      onClick: () => g.setShowFavoritesOnly(false),
                    }
                  : g.images.length === 0
                    ? { label: g.t("galleryEmptyAction"), href: "/images" }
                    : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {g.filteredImages.map((img) => {
                const isSelectedForCompare = g.isImageSelectedForCompare(img.id);
                const isSvgOnly = Boolean(
                  img.hasSvgOnlyPreview || (!img.url && img.svgAsset?.storagePath)
                );
                const modelBadge = resolveImageModelDisplay(img.model);
                const compareDisabled = g.compareMode && isSvgOnly;
                return (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={img.prompt}
                    aria-pressed={g.compareMode ? isSelectedForCompare : undefined}
                    disabled={compareDisabled}
                    title={compareDisabled ? g.t("galleryCompareNoSvg") : undefined}
                    onClick={() => {
                      if (g.compareMode) g.handleToggleCompareImage(img);
                      else g.setSelectedImage(img);
                    }}
                    className={`group relative aspect-square rounded-xl overflow-hidden cursor-pointer border-2 p-0 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:cursor-not-allowed disabled:opacity-45 ${
                      img.hasAlpha ? "bg-checkerboard" : "bg-(--raised)"
                    } ${
                      isSelectedForCompare
                        ? "border-(--accent) ring-2 ring-(--accent)/30"
                        : "border-(--line) hover:border-(--accent)"
                    }`}
                  >
                    {isSvgOnly ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-(--accent)">
                        <FileCode2 aria-hidden="true" className="h-8 w-8" />
                        <span className="text-xs font-semibold">SVG</span>
                      </div>
                    ) : (
                      <Image
                        src={img.url}
                        alt=""
                        fill
                        className="object-cover transition-[scale] duration-200 ease-out pointer-fine:group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                        unoptimized
                      />
                    )}

                    {/* Compact NB3 Format & Legacy Badges */}
                    <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1">
                      {img.resolution && (
                        <span className="rounded bg-(--overlay) px-1.5 py-0.5 text-xs font-semibold text-(--on-overlay)">
                          {img.resolution}
                        </span>
                      )}
                      {Boolean(img.svgAsset?.storagePath) && !isSvgOnly && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-(--overlay) px-1.5 py-0.5 text-xs font-semibold text-(--on-overlay)">
                          <FileCode2 aria-hidden="true" className="h-3 w-3" />
                          SVG
                        </span>
                      )}
                      {modelBadge.isLegacy && (
                        <span className="rounded bg-(--overlay) px-1.5 py-0.5 text-xs font-medium text-(--on-overlay)">
                          {g.t("galleryLegacyBadge")}
                        </span>
                      )}
                      {img.layers && img.layers.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-(--overlay) px-1.5 py-0.5 text-xs text-(--on-overlay)">
                          <Layers aria-hidden="true" className="h-3 w-3" />
                          {img.layers.length}
                        </span>
                      )}
                      {img.perception?.type && (
                        <span className="inline-flex items-center rounded bg-(--overlay) p-1 text-(--on-overlay)">
                          <ScanEye aria-hidden="true" className="h-3 w-3" />
                        </span>
                      )}
                    </div>

                    {g.compareMode && (
                      <div
                        aria-hidden="true"
                        className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                          isSelectedForCompare
                            ? "bg-(--accent) text-(--on-accent)"
                            : "bg-(--overlay) text-(--on-overlay)/70 border border-(--on-overlay)/30"
                        }`}
                      >
                        {isSelectedForCompare ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <span className="text-xs font-bold">
                            {g.compareImages[0] === null
                              ? "1"
                              : g.compareImages[1] === null
                                ? "2"
                                : ""}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="absolute inset-0 bg-linear-to-t from-(--overlay) via-transparent to-transparent opacity-100 md:opacity-0 md:group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity p-3 flex flex-col justify-end">
                      <p className="text-(--on-overlay) text-xs line-clamp-2 font-medium">
                        {img.prompt}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!g.loading && g.hasMore && g.filteredImages.length > 0 && (
            <div ref={g.loadMoreRef} className="flex justify-center py-8">
              {g.loadingMore ? (
                <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-(--accent)" />
              ) : (
                <p className="text-sm text-(--muted)">{g.t("galleryScrollForMore")}</p>
              )}
            </div>
          )}
        </div>
      </div>

      <GalleryDetailDialog
        image={g.selectedImage}
        currentIndex={g.currentImageIndex}
        totalCount={g.filteredImages.length}
        deleting={g.deleting}
        language={g.language}
        t={g.t}
        onClose={() => g.setSelectedImage(null)}
        onPrev={g.handlePrevImage}
        onNext={g.handleNextImage}
        onRemix={g.handleRemix}
        onOpenInStudio={g.handleOpenInStudio}
        onDelete={(id) => void g.handleDelete(id)}
      />

      <ImageCompareModal
        isOpen={g.showCompareModal}
        onClose={() => g.setShowCompareModal(false)}
        leftImage={g.compareImages[0]}
        rightImage={g.compareImages[1]}
        onSwap={g.handleSwapCompareImages}
      />
    </AppFrame>
  );
}
