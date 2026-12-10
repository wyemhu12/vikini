import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lock, Eye, EyeOff, Save, Trash2, Key } from "lucide-react";
import { toast } from "@/lib/store/toastStore";
import { useLanguage } from "../../chat/hooks/useLanguage";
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

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onKeySaved?: () => void;
}

export default function SettingsModal({ open, onOpenChange, onKeySaved }: SettingsModalProps) {
  const { t } = useLanguage();
  const [geminiKey, setGeminiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Load Gemini BYOK key on open (and clean legacy non-Gemini keys if still present)
  useEffect(() => {
    if (open) {
      setGeminiKey(localStorage.getItem("vikini-gemini-key") || "");
    }
  }, [open]);

  const handleSave = () => {
    try {
      const trimmed = geminiKey.trim();
      if (trimmed) localStorage.setItem("vikini-gemini-key", trimmed);
      else localStorage.removeItem("vikini-gemini-key");

      localStorage.removeItem("vikini-openai-key");
      localStorage.removeItem("vikini-replicate-key");

      toast.success(t("studioSettingsSaved"));
      onKeySaved?.();
      onOpenChange(false);
    } catch {
      toast.error(t("studioSettingsFailed"));
    }
  };

  const handleClearRequest = () => {
    setShowClearConfirm(true);
  };

  const handleClearConfirm = () => {
    localStorage.removeItem("vikini-gemini-key");
    localStorage.removeItem("vikini-openai-key");
    localStorage.removeItem("vikini-replicate-key");
    setGeminiKey("");
    toast.success(t("studioAllKeysCleared"));
    setShowClearConfirm(false);
    onKeySaved?.();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="w-5 h-5 text-(--accent)" />
              {t("studioSettingsTitle")}
            </DialogTitle>
            <DialogDescription>{t("studioSettingsDesc")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 py-4">
            {/* Gemini BYOK Key */}
            <div className="space-y-2">
              <Label htmlFor="gemini">{t("studioGeminiKey")}</Label>
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 h-4 w-4 text-(--muted)" />
                <Input
                  id="gemini"
                  type={showKey ? "text" : "password"}
                  placeholder="AIzaSy..."
                  className="pl-9 pr-10"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? t("studioHideKey") : t("studioShowKey")}
                  className="absolute right-2.5 top-2 p-0.5 rounded text-(--muted) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {showKey ? (
                    <EyeOff aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-xs text-(--muted)">{t("studioGeminiKeyDesc")}</p>
            </div>
          </div>

          <div className="flex justify-between">
            <Button
              variant="ghost"
              onClick={handleClearRequest}
              className="text-(--danger) hover:text-(--danger) hover:bg-(--danger)/10"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {t("studioClearAll")}
            </Button>
            <Button onClick={handleSave}>
              <Save className="w-4 h-4 mr-2" />
              {t("studioSaveSettings")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Clear Keys Confirmation Modal */}
      <AlertDialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("studioClearAll")}</AlertDialogTitle>
            <AlertDialogDescription>{t("studioClearKeysConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearConfirm}
              className="bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover)"
            >
              {t("studioClearAll")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
