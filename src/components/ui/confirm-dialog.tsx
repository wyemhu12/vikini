"use client";

import { useRef } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useConfirmStore } from "@/lib/store/confirmStore";
import { useLanguage } from "@/lib/store/languageStore";

/**
 * Single mounted host that renders confirmation prompts requested via the
 * imperative `confirm()` API (see lib/store/confirmStore). Mount once near the
 * app root, alongside <ToastContainer />.
 *
 * Built on Radix AlertDialog (role="alertdialog", z-(--z-popover)), focusing
 * the Cancel button on open when `variant === "danger"`.
 */
export default function ConfirmDialogHost() {
  const open = useConfirmStore((s) => s.open);
  const loading = useConfirmStore((s) => s.loading);
  const options = useConfirmStore((s) => s.options);
  const settle = useConfirmStore((s) => s.settle);
  const { t } = useLanguage();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const variant = options?.variant ?? "default";
  const isDanger = variant === "danger";

  const confirmLabel = options?.confirmLabel ?? t("confirmAction");
  const cancelLabel = options?.cancelLabel ?? t("cancel");

  const handleConfirm = async () => {
    try {
      await settle(true);
    } catch {
      // onConfirm failed; dialog stays open for retry. Caller surfaces the error.
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !loading && settle(false)}>
      <AlertDialogContent
        className={
          isDanger
            ? "max-w-md border-(--danger)/30 ring-(--danger)/20 shadow-[0_0_40px_-10px_color-mix(in_srgb,var(--danger)_25%,transparent)]"
            : "max-w-md"
        }
        onEscapeKeyDown={(e) => loading && e.preventDefault()}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (isDanger ? cancelBtnRef : confirmBtnRef).current?.focus();
        }}
      >
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            {isDanger && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-(--danger)/30 bg-(--danger)/10">
                <AlertTriangle aria-hidden="true" className="h-5 w-5 text-(--danger)" />
              </span>
            )}
            <AlertDialogTitle>{options?.title}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className={options?.description ? "pt-1" : "sr-only"}>
            {options?.description || options?.title || ""}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div
          role="status"
          aria-live="polite"
          className={loading ? "flex items-center gap-2 text-xs text-(--muted)" : "sr-only"}
        >
          {loading ? (
            <>
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              />
              <span>{options?.loadingLabel ?? t("working")}</span>
            </>
          ) : (
            ""
          )}
        </div>

        <AlertDialogFooter className="mt-2 gap-2">
          <Button
            ref={cancelBtnRef}
            variant="outline"
            onClick={() => settle(false)}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmBtnRef}
            variant={isDanger ? "destructive" : "default"}
            onClick={handleConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
