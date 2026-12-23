import { AppError } from "@/lib/utils/errors";
import { isValidUrl } from "@/lib/utils/xssProtection";
import type { StudioGroundingCitation, StudioGroundingMeta } from "./core/types";
import type { LayersPreset, SearchGroundingType, StudioMode } from "./modelCapabilities";

export interface ExtractedOutputImage {
  dataBase64: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}

export interface ExtractedOutputLayer {
  index: number;
  label: string;
  isBackground: boolean;
  dataBase64: string;
  mimeType: "image/png";
}

export interface ParsedInteractionResult {
  interactionId: string;
  images: ExtractedOutputImage[];
  svgText?: string;
  layers?: ExtractedOutputLayer[];
  aiComment?: string;
  thoughtSummary?: string;
  grounding?: StudioGroundingMeta;
  usage?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export interface InteractionLikeStep {
  type?: string;
  content?: Array<{
    type?: string;
    text?: string;
    data?: string;
    mime_type?: string;
    annotations?: Array<{
      type?: string;
      url?: string;
      title?: string;
      image_url?: string;
    }>;
  }>;
  summary?: Array<{
    type?: string;
    text?: string;
  }>;
  result?: Array<{
    search_suggestions?: string;
  }>;
  error?: { message?: string };
}

export interface InteractionLikeResponse {
  id?: string;
  status?: string;
  steps?: InteractionLikeStep[];
  errors?: Array<{ message?: string; code?: string }>;
  output_text?: string;
  output_image?: {
    data?: string;
    mime_type?: string;
  };
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_tokens?: number;
  };
}

function normalizeImageMime(mime?: string): "image/png" | "image/jpeg" {
  return mime?.toLowerCase().includes("jpeg") || mime?.toLowerCase().includes("jpg")
    ? "image/jpeg"
    : "image/png";
}

/**
 * Extracts only safe http(s) href URLs from Google Search `search_suggestions` HTML snippets.
 * Never returns raw HTML strings to the UI (anti-XSS).
 */
export function extractSafeSearchSuggestionUrls(rawHtmlSnippet: string): string[] {
  if (!rawHtmlSnippet || typeof rawHtmlSnippet !== "string") return [];
  const urls: string[] = [];
  const seen = new Set<string>();
  const hrefRegex = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(rawHtmlSnippet)) !== null) {
    const candidate = (match[1] ?? match[2] ?? "").replace(/&amp;/gi, "&").trim();
    if (isValidUrl(candidate) && !seen.has(candidate)) {
      seen.add(candidate);
      urls.push(candidate);
    }
    if (urls.length >= 12) break;
  }
  return urls;
}

function isSafetyMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("safety") ||
    lower.includes("policy") ||
    lower.includes("blocked") ||
    lower.includes("prohibited") ||
    lower.includes("recitation")
  );
}

export function parseInteractionResult(
  interaction: InteractionLikeResponse,
  mode: StudioMode,
  requestedSearchTypes: ReadonlyArray<SearchGroundingType> = [],
  layersPreset?: LayersPreset
): ParsedInteractionResult {
  const interactionId = interaction.id?.trim() || "";
  const status = interaction.status?.toLowerCase() ?? "";
  const errorMsgs = (interaction.errors ?? [])
    .map((e) => e.message?.trim())
    .filter((m): m is string => Boolean(m));

  if (status === "failed") {
    const detail = errorMsgs.join("; ") || "Image generation failed";
    if (isSafetyMessage(detail)) {
      throw new AppError(
        "Image generation was blocked by safety filters. Try rephrasing your prompt.",
        422,
        "CONTENT_BLOCKED"
      );
    }
    throw new AppError(
      `Gemini Image Generation Failed: ${detail}`,
      502,
      "GEMINI_INTERACTION_FAILED"
    );
  }

  const images: ExtractedOutputImage[] = [];
  let svgText: string | undefined;
  const textParts: string[] = [];
  const thoughtParts: string[] = [];
  const citations: StudioGroundingCitation[] = [];
  const citationSeen = new Set<string>();
  const suggestionLinks: string[] = [];
  const suggestionSeen = new Set<string>();

  for (const step of interaction.steps ?? []) {
    if (step.type === "thought") {
      for (const item of step.summary ?? []) {
        if (item.type === "text" && item.text?.trim()) {
          thoughtParts.push(item.text.trim());
        }
      }
      continue;
    }

    if (step.type === "google_search_result") {
      for (const entry of step.result ?? []) {
        if (entry.search_suggestions) {
          for (const safeUrl of extractSafeSearchSuggestionUrls(entry.search_suggestions)) {
            if (!suggestionSeen.has(safeUrl)) {
              suggestionSeen.add(safeUrl);
              suggestionLinks.push(safeUrl);
            }
          }
        }
      }
      continue;
    }

    if (step.type === "model_output") {
      for (const item of step.content ?? []) {
        if (item.type === "text" && item.text) {
          textParts.push(item.text);
          for (const ann of item.annotations ?? []) {
            if (ann.type === "url_citation" && ann.url && isValidUrl(ann.url)) {
              if (!citationSeen.has(ann.url)) {
                citationSeen.add(ann.url);
                citations.push({
                  url: ann.url,
                  title: ann.title?.trim() || undefined,
                  imageUrl: ann.image_url && isValidUrl(ann.image_url) ? ann.image_url : undefined,
                });
              }
            }
          }
        } else if (item.type === "image" && item.data) {
          const mime = (item.mime_type ?? "image/png").toLowerCase();
          if (mime.includes("svg")) {
            svgText = Buffer.from(item.data, "base64").toString("utf8");
          } else {
            images.push({
              dataBase64: item.data,
              mimeType: normalizeImageMime(mime),
            });
          }
        }
      }
    }
  }

  if (images.length === 0 && !svgText && interaction.output_image?.data) {
    const outMime = (interaction.output_image.mime_type ?? "image/png").toLowerCase();
    if (outMime.includes("svg")) {
      svgText = Buffer.from(interaction.output_image.data, "base64").toString("utf8");
    } else {
      images.push({
        dataBase64: interaction.output_image.data,
        mimeType: normalizeImageMime(outMime),
      });
    }
  }

  const aiComment = textParts.join("\n").trim() || interaction.output_text?.trim() || undefined;
  const thoughtSummary = thoughtParts.join("\n").trim() || undefined;

  if (mode === "svg_layering" && !svgText) {
    throw new AppError(
      aiComment && isSafetyMessage(aiComment)
        ? "Image generation was blocked by safety filters."
        : "Gemini did not return layered SVG output",
      aiComment && isSafetyMessage(aiComment) ? 422 : 502,
      aiComment && isSafetyMessage(aiComment) ? "CONTENT_BLOCKED" : "NO_SVG_OUTPUT"
    );
  }

  if (mode !== "svg_layering" && images.length === 0) {
    if (aiComment && isSafetyMessage(aiComment)) {
      throw new AppError(
        "Image generation was blocked by safety filters. Try modifying your prompt.",
        422,
        "CONTENT_BLOCKED"
      );
    }
    throw new AppError("Gemini returned no generated image data", 502, "NO_IMAGE_OUTPUT");
  }

  let layers: ExtractedOutputLayer[] | undefined;
  if (mode === "layers") {
    const isCutoutPreset =
      layersPreset === "object_cutout" ||
      layersPreset === "multi_object_cutout" ||
      layersPreset === "visual_markup_cutout";
    layers = images.map((img, index) => ({
      index,
      label: isCutoutPreset ? `Cutout ${index + 1}` : index === 0 ? "Background" : `Layer ${index}`,
      isBackground: isCutoutPreset ? false : index === 0 && images.length > 1,
      dataBase64: img.dataBase64,
      mimeType: "image/png",
    }));
  }

  const grounding: StudioGroundingMeta | undefined =
    citations.length > 0 || suggestionLinks.length > 0
      ? {
          searchTypes: [...requestedSearchTypes],
          suggestionsLinks: suggestionLinks,
          citations,
        }
      : undefined;

  const usage = interaction.usage
    ? {
        promptTokenCount: interaction.usage.total_input_tokens,
        candidatesTokenCount: interaction.usage.total_output_tokens,
        totalTokenCount: interaction.usage.total_tokens,
      }
    : undefined;

  return {
    interactionId,
    images,
    svgText,
    layers,
    aiComment,
    thoughtSummary,
    grounding,
    usage,
  };
}
