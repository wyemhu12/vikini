"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { purgeLegacyLocalByokKeys, validateGeminiApiKeyFormat } from "@/lib/core/byokHelpers";
import { useByokStore } from "@/lib/store/byokStore";
import { toast } from "@/lib/store/toastStore";
import { formatDate } from "@/lib/utils/dateFormat";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../chat/hooks/useLanguage";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onKeySaved?: () => void;
}

export default function SettingsModal({ open, onOpenChange, onKeySaved }: SettingsModalProps) {
  const { t, language } = useLanguage();
  const configured = useByokStore((s) => s.configured);
  const keyHint = useByokStore((s) => s.keyHint);
  const updatedAt = useByokStore((s) => s.updatedAt);
  const loading = useByokStore((s) => s.loading);
  const error = useByokStore((s) => s.error);
  const fetchStatus = useByokStore((s) => s.fetchStatus);
  const saveKey = useByokStore((s) => s.saveKey);
  const deleteKey = useByokStore((s) => s.deleteKey);

  const [geminiKey, setGeminiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    if (!open) return;
    purgeLegacyLocalByokKeys();
    setGeminiKey("");
    setShowKey(false);
    setDeleteConfirmText("");
    setShowDeleteAccountConfirm(false);
    void fetchStatus({ force: true });
  }, [fetchStatus, open]);

  const handleExportData = async () => {
    try {
      setExporting(true);
      const res = await fetch("/api/user/export", { cache: "no-store" });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(errJson?.error?.message || t("dataPrivacyExportError"));
      }
      const text = await res.text();
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "vikini-account-export.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(t("dataPrivacyExportSuccess"));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("dataPrivacyExportError");
      logger.error("[SettingsModal] Failed to export account data:", msg);
      toast.error(msg || t("dataPrivacyExportError"));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccountConfirm = async () => {
    if (deleteConfirmText.trim() !== "DELETE") return;
    try {
      setDeletingAccount(true);
      const res = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ confirmText: "DELETE" }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || t("dataPrivacyDeleteError"));
      }
      useByokStore.getState().reset();
      setShowDeleteAccountConfirm(false);
      onOpenChange(false);
      toast.success(t("dataPrivacyDeleteSuccess"));
      await signOut({ callbackUrl: "/auth/signin" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("dataPrivacyDeleteError");
      logger.error("[SettingsModal] Failed to delete account:", msg);
      toast.error(msg || t("dataPrivacyDeleteError"));
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSave = async () => {
    const trimmed = geminiKey.trim();
    if (!validateGeminiApiKeyFormat(trimmed)) {
      toast.error(t("studioByokInvalidFormat"));
      return;
    }

    try {
      setSaving(true);
      await saveKey(trimmed);
      setGeminiKey("");
      toast.success(t("studioSettingsSaved"));
      onKeySaved?.();
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("studioSettingsFailed");
      logger.error("[SettingsModal] Failed to save BYOK key:", msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleClearConfirm = async () => {
    try {
      setDeleting(true);
      await deleteKey();
      setGeminiKey("");
      setShowClearConfirm(false);
      toast.success(t("studioAllKeysCleared"));
      onKeySaved?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("studioSettingsFailed");
      logger.error("[SettingsModal] Failed to delete BYOK key:", msg);
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const formattedUpdatedAt = updatedAt
    ? formatDate(new Date(updatedAt), language === "vi" ? "vi-VN" : "en-GB")
    : null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto bg-(--surface) border-(--line) text-(--text)">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-(--text)">
              <Key aria-hidden="true" className="h-5 w-5 text-(--accent)" />
              {t("studioSettingsTitle")}
            </DialogTitle>
            <DialogDescription className="text-(--muted)">
              {t("studioSettingsDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-3">
            {loading ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">{t("loading")}</span>
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            ) : error ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-(--danger)/30 bg-(--danger)/10 p-3 text-xs text-(--danger)"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>{error || t("studioByokLoadError")}</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchStatus({ force: true })}
                  className="shrink-0"
                >
                  <RotateCcw aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                  {t("tryAgain")}
                </Button>
              </div>
            ) : (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  configured
                    ? "border-(--success)/35 bg-(--success)/10 text-(--text)"
                    : "border-(--line) bg-(--raised) text-(--muted)"
                }`}
              >
                <div className="flex items-center gap-2">
                  {configured ? (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-(--success)" />
                  ) : (
                    <Lock aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                  )}
                  <span className="font-semibold">
                    {configured
                      ? t("studioByokConfiguredBadge")
                      : t("studioByokNotConfiguredBadge")}
                  </span>
                </div>
                {configured && keyHint && (
                  <span className="rounded-md border border-(--line) bg-(--bg) px-2 py-0.5 font-mono text-(--text)">
                    {keyHint}
                  </span>
                )}
                {configured && formattedUpdatedAt && (
                  <div className="w-full text-xs text-(--muted)">
                    {t("studioByokUpdatedAt").replace("{date}", formattedUpdatedAt)}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="gemini" className="text-(--text)">
                {t("studioGeminiKey")}
              </Label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 h-4 w-4 text-(--muted)"
                />
                <Input
                  id="gemini"
                  type={showKey ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={configured ? t("studioByokReplacePlaceholder") : "AIzaSy..."}
                  className="pl-9 pr-10"
                  value={geminiKey}
                  disabled={saving || deleting}
                  onChange={(e) => setGeminiKey(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? t("studioHideKey") : t("studioShowKey")}
                  className="absolute right-2.5 top-2 rounded p-0.5 text-(--muted) hover:text-(--text) cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {showKey ? (
                    <EyeOff aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-xs text-(--muted) leading-relaxed">{t("studioGeminiKeyDesc")}</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={!configured || loading || saving || deleting}
              onClick={() => setShowClearConfirm(true)}
              className="text-(--danger) hover:bg-(--danger)/10 hover:text-(--danger)"
            >
              {deleting ? (
                <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" className="mr-2 h-4 w-4" />
              )}
              {deleting ? t("studioByokDeleting") : t("studioClearAll")}
            </Button>

            <Button
              type="button"
              disabled={loading || saving || deleting || !geminiKey.trim()}
              onClick={() => void handleSave()}
            >
              {saving ? (
                <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="mr-2 h-4 w-4" />
              )}
              {saving ? t("studioByokSaving") : t("studioSaveSettings")}
            </Button>
          </div>

          <div className="mt-4 space-y-3 border-t border-(--line) pt-4">
            <div className="space-y-1">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                {t("dataPrivacyTitle")}
              </h3>
              <p className="text-xs leading-relaxed text-(--muted)">{t("dataPrivacyDesc")}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exporting}
                disabled={exporting || deletingAccount}
                onClick={() => void handleExportData()}
              >
                <Download aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                {exporting ? t("dataPrivacyExporting") : t("dataPrivacyExportBtn")}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={exporting || deletingAccount}
                onClick={() => {
                  setDeleteConfirmText("");
                  setShowDeleteAccountConfirm(true);
                }}
                className="text-(--danger) hover:bg-(--danger)/10 hover:text-(--danger)"
              >
                <Trash2 aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                {t("dataPrivacyDeleteBtn")}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-(--muted)">
              <Link
                href="/privacy"
                className="underline-offset-4 hover:text-(--text) hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
              >
                {t("legalPrivacyLink")}
              </Link>
              <Link
                href="/terms"
                className="underline-offset-4 hover:text-(--text) hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
              >
                {t("legalTermsLink")}
              </Link>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("studioClearAll")}</AlertDialogTitle>
            <AlertDialogDescription>{t("studioClearKeysConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleClearConfirm()}
              className="bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover)"
            >
              {t("studioClearAll")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showDeleteAccountConfirm} onOpenChange={setShowDeleteAccountConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dataPrivacyDeleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("dataPrivacyDeleteDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="delete-account-confirm" className="text-xs text-(--text)">
              {t("dataPrivacyDeleteConfirmLabel")}
            </Label>
            <Input
              id="delete-account-confirm"
              value={deleteConfirmText}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("dataPrivacyDeleteConfirmPlaceholder")}
              disabled={deletingAccount}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingAccount}>{t("cancel")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              loading={deletingAccount}
              disabled={deleteConfirmText.trim() !== "DELETE" || deletingAccount}
              onClick={() => void handleDeleteAccountConfirm()}
            >
              {deletingAccount ? t("dataPrivacyDeleting") : t("dataPrivacyDeleteAction")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
