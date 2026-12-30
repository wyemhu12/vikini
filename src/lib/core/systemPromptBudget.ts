// /lib/core/systemPromptBudget.ts

import { isStrataLocalModel } from "@/lib/core/modelRegistry";
import { STRATA_DEFAULTS } from "@/lib/utils/constants";
import { neutralizeClosingXmlTag } from "@/lib/utils/promptSanitization";

export const MAX_CLOUD_SYSTEM_PROMPT_CHARS = 50_000;
export const MAX_LOCAL_SYSTEM_PROMPT_CHARS = STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS;

const TASK_OPEN = "<task_instructions>\n";
const TASK_CLOSE = "\n</task_instructions>";
const STYLE_OPEN = "<style_preferences>\n";
const STYLE_CLOSE = "\n</style_preferences>";
const BLOCK_SEPARATOR = "\n\n";
const TRUNCATION_MARKER = "\n[...truncated]";
const MIN_PERSONA_BODY_CHARS = 100;

export type SystemPromptBudgetTier = "cloud" | "local";
export type TruncatedPromptTarget = "none" | "persona" | "gem" | "both";

export interface SystemPromptBudget {
  maxChars: number;
  tier: SystemPromptBudgetTier;
}

export interface ComposeSystemPromptResult {
  sysPrompt: string;
  truncated: boolean;
  truncatedTarget: TruncatedPromptTarget;
  personaDropped: boolean;
  originalChars: number;
  finalChars: number;
  maxChars: number;
}

/** Resolves the system prompt character budget based on model tier (cloud vs Strata Local). */
export function resolveSystemPromptBudget(model: string): SystemPromptBudget {
  if (isStrataLocalModel(model)) {
    return {
      maxChars: MAX_LOCAL_SYSTEM_PROMPT_CHARS,
      tier: "local",
    };
  }
  return {
    maxChars: MAX_CLOUD_SYSTEM_PROMPT_CHARS,
    tier: "cloud",
  };
}

/** Slices text to at most maxLen UTF-16 code units without splitting a surrogate pair. */
function safeSlice(text: string, maxLen: number): string {
  if (maxLen <= 0) return "";
  if (text.length <= maxLen) return text;
  let end = maxLen;
  const lastCodeUnit = text.charCodeAt(end - 1);
  if (lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) {
    end -= 1;
  }
  return text.slice(0, end);
}

/** Wraps body inside XML tags while strictly preserving closing tags and length <= maxBlockChars. */
function truncateXmlBlock(
  open: string,
  body: string,
  close: string,
  maxBlockChars: number
): string {
  const wrapperLen = open.length + close.length;
  if (wrapperLen + body.length <= maxBlockChars) {
    return `${open}${body}${close}`;
  }
  if (maxBlockChars <= wrapperLen) {
    return "";
  }
  if (maxBlockChars > wrapperLen + TRUNCATION_MARKER.length) {
    const allowedBody = maxBlockChars - wrapperLen - TRUNCATION_MARKER.length;
    return `${open}${safeSlice(body, allowedBody)}${TRUNCATION_MARKER}${close}`;
  }
  const allowedBody = maxBlockChars - wrapperLen;
  return `${open}${safeSlice(body, allowedBody)}${close}`;
}

/**
 * Composes XML-tagged GEM (`<task_instructions>`) and Persona (`<style_preferences>`)
 * prompts within `maxChars`. GEM always takes priority over Persona; XML closing tags
 * and UTF-16 surrogate pairs are never torn during truncation.
 */
export function composeSystemPromptWithBudget(params: {
  gemPrompt: string;
  personaPrompt: string;
  maxChars: number;
}): ComposeSystemPromptResult {
  const { gemPrompt, personaPrompt } = params;
  const maxChars = Math.max(0, Math.floor(params.maxChars));
  const safeGemPrompt = gemPrompt
    ? neutralizeClosingXmlTag(
        neutralizeClosingXmlTag(gemPrompt, "task_instructions"),
        "style_preferences"
      )
    : "";
  const safePersonaPrompt = personaPrompt
    ? neutralizeClosingXmlTag(
        neutralizeClosingXmlTag(personaPrompt, "style_preferences"),
        "task_instructions"
      )
    : "";

  const taskBlock = safeGemPrompt ? `${TASK_OPEN}${safeGemPrompt}${TASK_CLOSE}` : "";
  const styleBlock = safePersonaPrompt ? `${STYLE_OPEN}${safePersonaPrompt}${STYLE_CLOSE}` : "";

  const parts: string[] = [];
  if (taskBlock) parts.push(taskBlock);
  if (styleBlock) parts.push(styleBlock);

  const fullPrompt = parts.join(BLOCK_SEPARATOR);
  const originalChars = fullPrompt.length;

  if (originalChars <= maxChars) {
    return {
      sysPrompt: fullPrompt,
      truncated: false,
      truncatedTarget: "none",
      personaDropped: false,
      originalChars,
      finalChars: originalChars,
      maxChars,
    };
  }

  let sysPrompt = "";
  let truncatedTarget: TruncatedPromptTarget = "none";
  let personaDropped = false;

  if (safeGemPrompt && safePersonaPrompt) {
    if (taskBlock.length <= maxChars) {
      const remainingForStyleBlock = maxChars - taskBlock.length - BLOCK_SEPARATOR.length;
      const styleBodyCapacity =
        remainingForStyleBlock - STYLE_OPEN.length - STYLE_CLOSE.length - TRUNCATION_MARKER.length;

      if (styleBodyCapacity >= MIN_PERSONA_BODY_CHARS) {
        const truncatedStyle = truncateXmlBlock(
          STYLE_OPEN,
          safePersonaPrompt,
          STYLE_CLOSE,
          remainingForStyleBlock
        );
        sysPrompt = `${taskBlock}${BLOCK_SEPARATOR}${truncatedStyle}`;
        truncatedTarget = "persona";
        personaDropped = false;
      } else {
        sysPrompt = taskBlock;
        truncatedTarget = "persona";
        personaDropped = true;
      }
    } else {
      sysPrompt = truncateXmlBlock(TASK_OPEN, safeGemPrompt, TASK_CLOSE, maxChars);
      truncatedTarget = "both";
      personaDropped = true;
    }
  } else if (safeGemPrompt) {
    sysPrompt = truncateXmlBlock(TASK_OPEN, safeGemPrompt, TASK_CLOSE, maxChars);
    truncatedTarget = "gem";
    personaDropped = false;
  } else if (safePersonaPrompt) {
    sysPrompt = truncateXmlBlock(STYLE_OPEN, safePersonaPrompt, STYLE_CLOSE, maxChars);
    truncatedTarget = "persona";
    personaDropped = false;
  }

  return {
    sysPrompt,
    truncated: true,
    truncatedTarget,
    personaDropped,
    originalChars,
    finalChars: sysPrompt.length,
    maxChars,
  };
}
