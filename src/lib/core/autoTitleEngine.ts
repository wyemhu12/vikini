// /lib/core/autoTitleEngine.ts
// Auto-title generation (uses @google/genai via cached client)

import { getGenAIClient } from "@/lib/core/genaiClient";
import { buildMinimalThinkingConfig, extractGeminiResponseText } from "@/lib/core/geminiSdkHelpers";
import { DEFAULT_GEMINI_UTILITY_MODEL, isGemini4Model } from "@/lib/core/modelRegistry";
import { CONVERSATION_DEFAULTS, MODEL_IDS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

const titleLogger = logger.withContext("autoTitleEngine");

// --- CONFIGURATION ---
// Primary utility model: Gemini 3.5 Flash-Lite (supports ThinkingLevel.MINIMAL)
const PRIMARY_MODEL = DEFAULT_GEMINI_UTILITY_MODEL;

// Fallback model: Gemini 4 Hydrogen (Always-On Thinking, clamped to LOW with >= 256 token headroom)
const FALLBACK_MODEL = MODEL_IDS.GEMINI_4_HYDROGEN;
const GEMINI4_MIN_TITLE_OUTPUT_TOKENS = 256;

interface GenerateTitleOptions {
  maxOutputTokens: number;
}

interface Message {
  role: string;
  content: string;
}

// Chuẩn hóa title (KHÔNG bao giờ trả rỗng)
export function normalizeTitle(str: string | null | undefined): string {
  if (str == null) return CONVERSATION_DEFAULTS.TITLE;

  // ép về string để tránh trường hợp .text() trả non-string
  let t = String(str);

  // lấy dòng đầu + dọn rác markdown/quotes
  t = t.split("\n")[0] ?? "";
  t = t.replace(/^["']|["']$/g, ""); // Chỉ xóa quote ở đầu/cuối
  t = t.replace(/[.,!?;:`]/g, ""); // Xóa dấu câu
  t = t.replace(/\s+/g, " ").trim();

  // nếu sau khi clean bị rỗng -> fallback
  if (!t) return CONVERSATION_DEFAULTS.TITLE;

  const words = t.split(" ").filter(Boolean);
  if (words.length === 0) return CONVERSATION_DEFAULTS.TITLE;

  let out = words.join(" ");
  if (words.length > 6) out = words.slice(0, 6).join(" ");

  // Title case nhẹ
  return (
    out
      .split(" ")
      .filter(Boolean)
      .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
      .join(" ")
      .trim() || CONVERSATION_DEFAULTS.TITLE
  );
}

export function titleFromUserMessage(userMessage: string): string {
  const short = String(userMessage || "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(" ");
  return normalizeTitle(short);
}

/**
 * Hàm core gọi AI với cơ chế Fallback
 */
async function generateTitleWithModel(
  promptText: string,
  { maxOutputTokens }: GenerateTitleOptions
): Promise<string | null> {
  const ai = getGenAIClient();

  // Helper thực thi gọi model
  const attemptGenerate = async (modelId: string): Promise<string> => {
    // Gemini 3+/4+ mặc định bật suy luận mức "high". Khi giới hạn maxOutputTokens: 15/20,
    // token suy luận có thể chiếm trọn ngân sách khiến tiêu đề bị rỗng.
    // Giải pháp: Ép mức suy luận tối thiểu hợp lệ (MINIMAL cho 3.5 Flash-Lite, LOW cho Gemini 4)
    // và nâng sàn maxOutputTokens >= 256 cho Gemini 4 (Always-On Thinking).
    const thinkingConfig = buildMinimalThinkingConfig(modelId);
    const effectiveMaxOutputTokens = isGemini4Model(modelId)
      ? Math.max(maxOutputTokens, GEMINI4_MIN_TITLE_OUTPUT_TOKENS)
      : maxOutputTokens;
    const res = await ai.models.generateContent({
      model: modelId,
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      config: {
        maxOutputTokens: effectiveMaxOutputTokens,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });
    return extractGeminiResponseText(res);
  };

  try {
    // Thử model chính (Gemini 3.5 Flash-Lite)
    return await attemptGenerate(PRIMARY_MODEL);
  } catch (e1) {
    titleLogger.warn(`Primary model ${PRIMARY_MODEL} failed, trying fallback. Error: ${e1}`);

    try {
      // Thử model dự phòng (Gemini 4 Hydrogen)
      return await attemptGenerate(FALLBACK_MODEL);
    } catch (e2) {
      titleLogger.error(`All models failed. Fallback: ${e2}`);
      return null;
    }
  }
}

// -------- OPTIMISTIC TITLE (RẤT NHANH) --------
export async function generateOptimisticTitle(userMessage: string): Promise<string> {
  const fallback = titleFromUserMessage(userMessage);

  try {
    const raw = await generateTitleWithModel(
      `Summarize this into a 3-5 word title (plain text, no quotes):\n"${fallback}"`,
      { maxOutputTokens: 15 }
    );

    const normalized = normalizeTitle(raw);
    if (!normalized || normalized === CONVERSATION_DEFAULTS.TITLE) return fallback;
    return normalized;
  } catch {
    return fallback;
  }
}

// -------- FINAL TITLE --------
export async function generateFinalTitle({
  userId: _userId,
  conversationId: _conversationId,
  messages,
}: {
  userId: string;
  conversationId: string;
  messages: Message[];
}): Promise<string | null> {
  try {
    const transcript = (messages || [])
      .map((m) => `${String(m.role || "").toUpperCase()}: ${String(m.content || "")}`)
      .join("\n")
      .slice(0, 5000); // Tăng context lên một chút vì model Flash rất rẻ

    const raw = await generateTitleWithModel(
      `Generate a concise 3-6 word title for this conversation. Direct answer, no "Title:" prefix, no quotes.\n\n${transcript}`,
      { maxOutputTokens: 20 }
    );

    const normalized = normalizeTitle(raw);

    if (!normalized || normalized === CONVERSATION_DEFAULTS.TITLE) {
      const firstUser = (messages || []).find((m) => m?.role === "user" && m?.content?.trim());
      const fb = firstUser ? titleFromUserMessage(firstUser.content) : null;
      return fb && fb !== CONVERSATION_DEFAULTS.TITLE ? fb : null;
    }

    return normalized;
  } catch (e) {
    titleLogger.error("Final title error:", e);
    return null;
  }
}
