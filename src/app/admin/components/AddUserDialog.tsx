"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { PREAPPROVE_RANKS, type PreapproveRank } from "@/lib/features/admin/adminValidators";
import type { TranslationKey } from "@/lib/utils/translations";

interface AddUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void> | void;
}

const PREAPPROVE_LABELS: Record<PreapproveRank, TranslationKey> = {
  basic: "userBasic",
  pro: "userPro",
  admin: "userAdmin",
};

const EMAIL_CHECK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AddUserDialog({ open, onOpenChange, onCreated }: AddUserDialogProps) {
  const { t } = useLanguage();
  const emailErrorId = useId();
  const [email, setEmail] = useState("");
  const [rank, setRank] = useState<PreapproveRank>("basic");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [inlineError, setInlineError] = useState("");

  const resetForm = () => {
    setEmail("");
    setRank("basic");
    setInlineError("");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !submitting) {
      resetForm();
    }
    if (!submitting) {
      onOpenChange(nextOpen);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_CHECK.test(normalized)) {
      setInlineError(t("adminAddUserEmailInvalid"));
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setInlineError("");
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalized, rank }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminAddUserFailed");
        throw new Error(msg);
      }

      toast.success(t("adminAddUserSuccess"));
      resetForm();
      onOpenChange(false);
      await onCreated();
    } catch (err: unknown) {
      logger.error("[AddUserDialog] Failed to create user:", err);
      const msg = err instanceof Error ? err.message : t("adminAddUserFailed");
      setInlineError(msg);
      toast.error(msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-full max-w-md bg-(--surface) text-(--text) border-(--line)">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus aria-hidden="true" className="w-5 h-5 text-(--accent)" />
            {t("adminAddUserTitle")}
          </DialogTitle>
          <DialogDescription className="text-(--muted)">{t("adminAddUserDesc")}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-add-user-email"
              className="block text-sm font-medium text-(--text)"
            >
              {t("adminAddUserEmailLabel")}
            </label>
            <Input
              id="admin-add-user-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (inlineError) setInlineError("");
              }}
              placeholder={t("adminAddUserEmailPlaceholder")}
              disabled={submitting}
              aria-invalid={Boolean(inlineError) || undefined}
              aria-describedby={inlineError ? emailErrorId : undefined}
              autoFocus
              className="bg-(--raised) border-(--line) text-(--text)"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-add-user-rank"
              className="block text-sm font-medium text-(--text)"
            >
              {t("adminAddUserRankLabel")}
            </label>
            <Select
              value={rank}
              onValueChange={(v) => setRank(v as PreapproveRank)}
              disabled={submitting}
            >
              <SelectTrigger id="admin-add-user-rank" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PREAPPROVE_RANKS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(PREAPPROVE_LABELS[r])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {inlineError && (
            <p id={emailErrorId} role="alert" className="text-xs text-(--danger)">
              {inlineError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" loading={submitting}>
              {t("adminAddUserSubmit")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
