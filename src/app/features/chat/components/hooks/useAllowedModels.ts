import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import type { ImageAccessContext } from "@/lib/features/image-gen/modelCapabilities";
import { logger } from "@/lib/utils/logger";

export interface SaveDefaultModelResult {
  ok: boolean;
  defaultModel: string | null;
}

export interface UseAllowedModelsResult {
  allowedModelIds: Set<string>;
  features: Record<string, boolean>;
  rank: ImageAccessContext["rank"];
  defaultModel: string | null;
  saveDefaultModel: (nextModelId: string | null) => Promise<SaveDefaultModelResult>;
  isSavingDefaultModel: boolean;
  loading: boolean;
  isResolved: boolean;
}

const VALID_RANKS: ReadonlySet<string> = new Set(["not_whitelisted", "basic", "pro", "admin"]);

function normalizeRank(raw: unknown): ImageAccessContext["rank"] {
  if (typeof raw === "string" && VALID_RANKS.has(raw)) {
    return raw as ImageAccessContext["rank"];
  }
  return "basic";
}

// Hook to fetch allowed models and per-user default model for the current user
export function useAllowedModels(isAuthed: boolean): UseAllowedModelsResult {
  const [allowedModelIds, setAllowedModelIds] = useState<Set<string>>(new Set());
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [rank, setRank] = useState<ImageAccessContext["rank"]>("basic");
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  const [isSavingDefaultModel, setIsSavingDefaultModel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isResolved, setIsResolved] = useState(false);

  const confirmedDefaultRef = useRef<string | null>(null);
  const saveSeqRef = useRef(0);
  const inFlightCountRef = useRef(0);

  useEffect(() => {
    if (!isAuthed) {
      setAllowedModelIds(new Set());
      setFeatures({});
      setRank("basic");
      setDefaultModel(null);
      confirmedDefaultRef.current = null;
      setLoading(false);
      setIsResolved(false);
      return;
    }

    let cancelled = false;

    async function fetchAllowedModels() {
      try {
        setLoading(true);
        setIsResolved(false);
        const res = await fetch("/api/user/allowed-models");
        if (!res.ok) throw new Error("Failed to fetch allowed models");

        const json = await res.json();
        const data = json.data || json;
        const allowed = data.allowed_models || [];
        const feats = data.features || {};
        const userDefault =
          typeof data.default_model === "string" && data.default_model.trim()
            ? data.default_model.trim()
            : null;

        if (cancelled) return;

        setAllowedModelIds(new Set(allowed));
        setFeatures(feats);
        setRank(normalizeRank(data.rank));
        confirmedDefaultRef.current = userDefault;
        setDefaultModel(userDefault);
        setIsResolved(true);
      } catch (error) {
        logger.warn("Error fetching allowed models:", error);
        // Fail closed to default model on error
        if (!cancelled) {
          setAllowedModelIds(new Set([DEFAULT_MODEL]));
          setRank("basic");
          confirmedDefaultRef.current = null;
          setDefaultModel(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchAllowedModels();

    return () => {
      cancelled = true;
    };
  }, [isAuthed]);

  const saveDefaultModel = useCallback(
    async (nextModelId: string | null): Promise<SaveDefaultModelResult> => {
      const seq = ++saveSeqRef.current;
      inFlightCountRef.current += 1;
      setIsSavingDefaultModel(true);
      setDefaultModel(nextModelId);

      try {
        const res = await fetch("/api/user/default-model", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ default_model: nextModelId }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const json = (await res.json()) as {
          data?: { default_model?: string | null };
          default_model?: string | null;
        };
        const payload = json.data ?? json;
        const persisted =
          typeof payload.default_model === "string" && payload.default_model.trim()
            ? payload.default_model.trim()
            : null;

        if (seq === saveSeqRef.current) {
          confirmedDefaultRef.current = persisted;
          setDefaultModel(persisted);
        }

        return { ok: true, defaultModel: persisted };
      } catch (err: unknown) {
        logger.error("Failed to save default model:", err);
        const fallback = confirmedDefaultRef.current;
        if (seq === saveSeqRef.current) {
          setDefaultModel(fallback);
        }
        return { ok: false, defaultModel: fallback };
      } finally {
        inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        if (inFlightCountRef.current === 0) {
          setIsSavingDefaultModel(false);
        }
      }
    },
    []
  );

  return {
    allowedModelIds,
    features,
    rank,
    defaultModel,
    saveDefaultModel,
    isSavingDefaultModel,
    loading,
    isResolved,
  };
}
