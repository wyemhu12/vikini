"use client";

import { useState, useCallback, useRef, useEffect, type DragEvent } from "react";
import { Upload, Loader2, Sparkles, RefreshCw, ImageIcon, Clock, Trash2 } from "lucide-react";
import { CopyIconMorph } from "@/components/ui/MotionIcon";
import Image from "next/image";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import AppFrame from "../../layout/components/AppFrame";
import { ImageSectionHeader } from "./ImageSectionHeader";
import { useTheme } from "../../chat/hooks/useTheme";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useRouter } from "next/navigation";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";
import { DURATION, EASE, TRANSITION } from "@/lib/utils/motion";

export function DescribeImageView() {
  const { theme: _theme } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const shouldReduce = useReducedMotion();

  // Core state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
        copyTimeoutRef.current = null;
      }
    };
  }, []);

  // History (localStorage)
  const HISTORY_KEY = "vikini-describe-history";
  const MAX_HISTORY = 20;

  interface DescribeHistoryItem {
    thumbnail: string; // small base64 preview
    prompt: string;
    timestamp: number;
  }

  const [history, setHistory] = useState<DescribeHistoryItem[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved) as DescribeHistoryItem[]);
    } catch {
      /* ignore */
    }
  }, []);

  const addToHistory = useCallback((thumbnail: string, prompt: string) => {
    setHistory((prev) => {
      const item: DescribeHistoryItem = { thumbnail, prompt, timestamp: Date.now() };
      const next = [item, ...prev].slice(0, MAX_HISTORY);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch (err: unknown) {
        logger.warn("[DescribeImageView] failed to persist history:", err);
      }
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch (err: unknown) {
      logger.warn("[DescribeImageView] failed to clear history:", err);
    }
  }, []);

  const handleFileSelect = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        toast.error(t("describeInvalidImage"));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(t("describeFileTooLarge"));
        return;
      }
      setImageFile(file);
      setResult(null);
      setCopied(false);

      const reader = new FileReader();
      reader.onload = (e) => {
        if (!mountedRef.current) return;
        const dataUrl = typeof e.target?.result === "string" ? e.target.result : null;
        if (dataUrl) {
          setImagePreview(dataUrl);
        } else {
          setImageFile(null);
          setImagePreview(null);
          toast.error(t("describeReadFailed"));
        }
      };
      reader.onerror = () => {
        if (!mountedRef.current) return;
        logger.error("[DescribeImageView] FileReader failed for:", file.name);
        setImageFile(null);
        setImagePreview(null);
        toast.error(t("describeReadFailed"));
      };
      reader.readAsDataURL(file);
    },
    [t]
  );

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFileSelect(file);
    },
    [handleFileSelect]
  );

  const handleDragEnter = useCallback((e: DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes("Files")) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDragOver(false);
    }
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!imageFile) return;
    setAnalyzing(true);
    setResult(null);

    try {
      // API expects JSON { imageUrl: string } - send base64 data URL
      const res = await fetch("/api/describe-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: imagePreview }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.error || "Failed to analyze image");
      }

      // API returns success({ description }) → json.data.description
      const desc = json.data?.description || "";
      if (!mountedRef.current) return;
      setResult(desc);

      // Save to history
      if (desc && imagePreview) {
        // Create small thumbnail (max 100px) to save storage; guard onerror so corrupt images never hang analyzing
        const thumbnail = await new Promise<string>((resolve) => {
          const canvas = document.createElement("canvas");
          const img = document.createElement("img");
          img.onload = () => {
            try {
              const scale = Math.min(
                100 / Math.max(1, img.width),
                100 / Math.max(1, img.height),
                1
              );
              canvas.width = Math.max(1, Math.round(img.width * scale));
              canvas.height = Math.max(1, Math.round(img.height * scale));
              canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL("image/jpeg", 0.6));
            } catch {
              resolve("");
            }
          };
          img.onerror = () => resolve("");
          img.src = imagePreview;
        });
        if (mountedRef.current) {
          addToHistory(thumbnail, desc);
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.error("[DescribeImageView] analyze failed:", message);
      toast.error(message);
    } finally {
      if (mountedRef.current) {
        setAnalyzing(false);
      }
    }
  }, [imageFile, imagePreview, addToHistory]);

  const handleCopy = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      toast.success(t("describeCopied"));
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => {
        copyTimeoutRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, 2000);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.error("[DescribeImageView] copy failed:", message);
      toast.error(t("describeCopyFailed"));
    }
  }, [result, t]);

  const handleUseInStudio = useCallback(() => {
    if (!result) return;
    const encoded = encodeURIComponent(result);
    router.push(`/images?prompt=${encoded}`);
  }, [result, router]);

  const handleReset = useCallback(() => {
    setImageFile(null);
    setImagePreview(null);
    setResult(null);
    setCopied(false);
  }, []);

  return (
    <AppFrame>
      <ImageSectionHeader />
      <div className="p-4 md:p-8">
        <div className="max-w-2xl mx-auto space-y-8">
          <p className="text-sm text-(--muted)">{t("describeSubtitle")}</p>

          {/* Upload / Preview Area */}
          <AnimatePresence mode="wait">
            {!(imagePreview || result) ? (
              <motion.div
                key="upload"
                initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "scale(0.95)" }}
                animate={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "scale(1)" }}
                exit={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "scale(0.95)" }}
                transition={
                  shouldReduce
                    ? TRANSITION.REDUCED_FADE
                    : { duration: DURATION.NORMAL, ease: EASE.ENTER }
                }
              >
                <div
                  onDrop={handleDrop}
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  className="relative"
                >
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative block w-full cursor-pointer rounded-2xl border-2 border-dashed p-12 md:p-16 text-center transition-[border-color,background-color,box-shadow] duration-200 backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                      isDragOver
                        ? "border-(--accent) bg-(--soft) shadow-lg ring-2 ring-(--accent)/30"
                        : "border-(--line) bg-(--raised)/50 hover:border-(--accent) hover:bg-(--soft)"
                    }`}
                  >
                    <div className="relative space-y-4">
                      <div className="mx-auto w-16 h-16 rounded-2xl bg-(--soft) flex items-center justify-center border border-(--accent)/30">
                        <Upload aria-hidden="true" className="w-8 h-8 text-(--accent)" />
                      </div>
                      <div>
                        <p className="text-lg font-semibold">{t("describeUpload")}</p>
                        <p className="text-sm text-(--muted) mt-1">{t("describeUploadHint")}</p>
                      </div>
                    </div>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label={t("describeUpload")}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) handleFileSelect(file);
                    }}
                    className="hidden"
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="preview"
                initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "scale(0.95)" }}
                animate={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "scale(1)" }}
                exit={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "scale(0.95)" }}
                transition={
                  shouldReduce
                    ? TRANSITION.REDUCED_FADE
                    : { duration: DURATION.NORMAL, ease: EASE.ENTER }
                }
                className="space-y-6"
              >
                {/* Image Preview (guarded when history item has no thumbnail) */}
                {imagePreview && (
                  <div className="relative rounded-2xl overflow-hidden border border-(--line) bg-(--raised) shadow-(--shadow-elevated)">
                    <div className="relative aspect-video w-full">
                      <Image
                        src={imagePreview}
                        alt={t("describeUploadedAlt")}
                        fill
                        className="object-contain"
                        unoptimized
                      />
                    </div>
                    {/* Subtle gradient overlay at bottom */}
                    <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-(--overlay) to-transparent pointer-events-none" />
                  </div>
                )}

                {/* Analyze Button */}
                {!result && imagePreview && (
                  <motion.button
                    type="button"
                    initial={
                      shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(10px)" }
                    }
                    animate={
                      shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }
                    }
                    transition={
                      shouldReduce
                        ? TRANSITION.REDUCED_FADE
                        : { duration: DURATION.FAST, ease: EASE.ENTER }
                    }
                    onClick={handleAnalyze}
                    disabled={analyzing}
                    className="w-full py-4 rounded-xl font-bold text-lg text-(--on-accent) bg-(--accent) hover:brightness-110 shadow-lg transition-[background-color,color,filter,scale] duration-150 ease-out disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-3 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
                        {t("describeAnalyzing")}
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5" />
                        {t("describeAnalyze")}
                      </>
                    )}
                  </motion.button>
                )}

                {/* Result */}
                <AnimatePresence>
                  {result && (
                    <motion.div
                      initial={
                        shouldReduce
                          ? { opacity: 0 }
                          : { opacity: 0, transform: "translateY(12px)" }
                      }
                      animate={
                        shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }
                      }
                      exit={
                        shouldReduce
                          ? { opacity: 0 }
                          : { opacity: 0, transform: "translateY(-12px)" }
                      }
                      transition={
                        shouldReduce
                          ? TRANSITION.REDUCED_FADE
                          : { duration: DURATION.NORMAL, ease: EASE.ENTER }
                      }
                      className="space-y-4"
                    >
                      {/* Result Label */}
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-(--accent)" />
                        <h2 className="text-sm font-semibold text-(--muted)">
                          {t("describeResult")}
                        </h2>
                      </div>

                      {/* Result Text */}
                      <div className="relative rounded-xl border border-(--line) bg-(--raised)/80 backdrop-blur-sm p-5">
                        <p className="text-sm leading-relaxed whitespace-pre-wrap pr-10">
                          {result}
                        </p>
                        {/* Copy Button */}
                        <button
                          type="button"
                          onClick={handleCopy}
                          aria-label={t("describeCopy")}
                          className="absolute top-3 right-3 p-2 rounded-lg hover:bg-(--raised-hover) transition-[background-color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                          title={t("describeCopy")}
                        >
                          <CopyIconMorph
                            copied={copied}
                            className="w-4 h-4"
                            copyClassName="text-(--muted)"
                          />
                        </button>
                      </div>

                      {/* Action Buttons */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={handleUseInStudio}
                          className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-(--on-accent) bg-(--accent) hover:brightness-110 shadow-sm transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                        >
                          <ImageIcon className="w-4 h-4" />
                          {t("describeUseInStudio")}
                        </button>
                        <button
                          type="button"
                          onClick={handleReset}
                          className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-medium bg-(--raised) border border-(--line) hover:bg-(--raised-hover) transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                        >
                          <RefreshCw className="w-4 h-4 vikini-icon-spin-hover" />
                          {t("describeNewImage")}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          {/* History Section */}
          {history.length > 0 && !(imagePreview || result) && (
            <div className="mt-8 w-full max-w-2xl">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-(--muted)">
                  <Clock className="w-4 h-4" />
                  {t("describeHistory") || "History"}
                  <span className="text-xs font-normal">({history.length})</span>
                </div>
                <button
                  type="button"
                  onClick={clearHistory}
                  className="text-xs text-(--danger) hover:underline transition-colors flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded px-1"
                >
                  <Trash2 className="w-3 h-3" />
                  {t("studioClearHistory") || "Clear"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {history.map((item, idx) => (
                  <button
                    type="button"
                    key={idx}
                    onClick={() => {
                      setImageFile(null);
                      setImagePreview(item.thumbnail || null);
                      setResult(item.prompt);
                      setCopied(false);
                    }}
                    className="flex items-start gap-3 p-3 rounded-xl border border-(--line) bg-(--raised)/50 hover:bg-(--raised-hover) transition-colors text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="w-12 h-12 rounded-lg object-cover shrink-0 border border-(--line)"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-(--surface) border border-(--line) flex items-center justify-center shrink-0">
                        <ImageIcon aria-hidden className="w-5 h-5 text-(--muted)" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-(--text) line-clamp-2 leading-relaxed">
                        {item.prompt}
                      </p>
                      <p className="text-xs text-(--muted) mt-1">
                        {new Date(item.timestamp).toLocaleDateString()}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppFrame>
  );
}
