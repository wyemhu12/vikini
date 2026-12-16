// /lib/features/novelcrafter/streamRouting.server.ts
// SSE framing helpers, finish-reason normalization, and GEM/Persona instruction resolver for Novelcrafter streams.

import { getGemsForUser } from "@/lib/features/gems/gems";
import { getPersonasForUser } from "@/lib/features/personas/personas";
import type { PersonaPromptInput } from "@/lib/features/personas/prompt-builder";
import { logger } from "@/lib/utils/logger";
import type { PersonaTone } from "@/types/persona";
import { buildNovelcrafterSystemInstruction, resolveEffectivePersonaId } from "./promptBuilder";
import type { NovelcrafterFeatureSlot, NovelcrafterRoutingConfig } from "./types";

const routingLogger = logger.withContext("novelcrafterStreamRouting");
const textEncoder = new TextEncoder();

const VALID_PERSONA_TONES: ReadonlySet<string> = new Set([
  "default",
  "professional",
  "friendly",
  "candid",
  "quirky",
  "efficient",
  "cynical",
  "lawyer",
]);

function isValidPersonaTone(tone: string): tone is PersonaTone {
  return VALID_PERSONA_TONES.has(tone);
}

export type NovelcrafterSseEventType = "meta" | "thinking" | "token" | "done" | "error";

export type NovelcrafterStreamFinishReason = "stop" | "length" | "safety";

export type EmitModelOutputFn = (type: "thinking" | "token", content: string) => void;

export interface ResolvedNovelcrafterRouting {
  systemInstruction: string;
  gemName: string | null;
  personaName: string | null;
}

export function formatSseEvent(
  event: NovelcrafterSseEventType,
  data: Record<string, unknown>
): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return textEncoder.encode(payload);
}

export function normalizeFinishReason(raw?: string): NovelcrafterStreamFinishReason {
  const upper = (raw || "").toUpperCase();
  if (upper.includes("MAX_TOKENS") || upper.includes("LENGTH")) return "length";
  if (upper.includes("SAFETY") || upper.includes("BLOCK") || upper.includes("PROHIBITED")) {
    return "safety";
  }
  return "stop";
}

export async function resolveNovelcrafterRouting(
  userId: string,
  feature: NovelcrafterFeatureSlot,
  routing: NovelcrafterRoutingConfig
): Promise<ResolvedNovelcrafterRouting> {
  const masterGemId = routing.masterGemId?.trim();
  const effectivePersonaId = resolveEffectivePersonaId(feature, routing);

  const loadGems = async () => {
    if (!masterGemId) return null;
    try {
      return await getGemsForUser(userId);
    } catch (err: unknown) {
      routingLogger.warn("Failed to load Master GEM, falling back to default:", err);
      return null;
    }
  };

  const loadPersonas = async () => {
    if (!effectivePersonaId) return null;
    try {
      return await getPersonasForUser(userId);
    } catch (err: unknown) {
      routingLogger.warn("Failed to load Persona, falling back to null:", err);
      return null;
    }
  };

  const [gems, personas] = await Promise.all([loadGems(), loadPersonas()]);

  let masterGemInstructions: string | null = null;
  let gemName: string | null = null;
  if (masterGemId && gems) {
    const foundGem = gems.find((g) => g.id === masterGemId);
    if (foundGem) {
      gemName = typeof foundGem.name === "string" ? foundGem.name : null;
      masterGemInstructions =
        (typeof foundGem.instructions === "string" && foundGem.instructions) ||
        (typeof foundGem.instruction === "string" && foundGem.instruction) ||
        null;
    }
  }

  let personaInput: PersonaPromptInput | null = null;
  let personaName: string | null = null;
  if (effectivePersonaId && personas) {
    const foundPersona = personas.find((p) => p.id === effectivePersonaId);
    if (foundPersona) {
      personaName = foundPersona.name || null;
      personaInput = {
        tone: isValidPersonaTone(foundPersona.tone) ? foundPersona.tone : "default",
        useEmojis: foundPersona.use_emojis ?? true,
        useHeadersLists: foundPersona.use_headers_lists ?? true,
        userContext: foundPersona.user_context ?? "",
        customInstructions: foundPersona.custom_instructions ?? "",
      };
    }
  }

  const systemInstruction = buildNovelcrafterSystemInstruction({
    masterGemInstructions,
    persona: personaInput,
  });

  return { systemInstruction, gemName, personaName };
}
