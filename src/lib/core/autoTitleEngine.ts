// /lib/core/autoTitleEngine.ts
// Auto-title generation (uses @google/genai via cached client)

import { getGenAIClient } from "@/lib/core/genaiClient";
import { buildMinimalThinkingConfig } from "@/lib/core/geminiSdkHelpers";
import { DEFAULT_GEMINI_UTILITY_MODEL } from "@/lib/core/modelRegistry";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

const titleLogger = logger.withContext("autoTitleEngine");

// --- CONFIGURATION ---
// UPDATED (12/2025): Sử dụng ID chính thức 'gemini-3-flash-preview' (Released Dec 17, 2025)
// Thay vì dùng alias, ta dùng ID trực tiếp để tránh lỗi phân giải.
const PRIMARY_MODEL = "gemini-3-flash-preview";

// Model dự phòng ổn định (Stable) nếu bản Preview bị lỗi rate limit hoặc 503
const FALLBACK_MODEL = DEFAULT_GEMINI_UTILITY_MODEL;

interface GenerateTitleOptions {
  maxOutputTokens: number;
}

interface Message {
  role: string;
  content: string;
}

function extractText(resp: unknown): string {
  try {
    // Xử lý các định dạng response khác nhau của @google/genai SDK
    if (typeof resp === "object" && resp !== null) {
      if (typeof (resp as { text?: () => string }).text === "function") {
        return (resp as { text: () => string }).text();
      }
      if (typeof (resp as { text?: string }).text === "string") {
        return (resp as { text: string }).text;
      }

      // Fallback sâu vào cấu trúc JSON (đề phòng thay đổi SDK)
      const candidates = (resp as { candidates?: unknown[] })?.candidates;
      if (Array.isArray(candidates) && candidates[0]) {
        const candidate = candidates[0] as { content?: { parts?: unknown[] } };
        const parts = candidate?.content?.parts;
        if (Array.isArray(parts) && parts[0]) {
          const part = parts[0] as { text?: string };
          if (typeof part.text === "string") {
            return part.text;
          }
        }
      }
    }
  } catch (e) {
    titleLogger.error("Error extracting text:", e);
  }
  return "";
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

function titleFromUserMessage(userMessage: string): string {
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
    // Gemini 3+ mặc định bật suy luận mức "high". Khi giới hạn maxOutputTokens: 15/20,
    // token suy luận có thể chiếm trọn ngân sách khiến tiêu đề bị rỗng.
    // Giải pháp: Ép mức suy luận tối thiểu hợp lệ của model (MINIMAL hoặc LOW) để dành trọn tokens cho tiêu đề.
    const thinkingConfig = buildMinimalThinkingConfig(modelId);
    const res = await ai.models.generateContent({
      model: modelId,
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      config: {
        maxOutputTokens,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });
    return extractText(res);
  };

  try {
    // Thử model chính (Gemini 3 Flash Preview)
    return await attemptGenerate(PRIMARY_MODEL);
  } catch (e1) {
    titleLogger.warn(`Primary model ${PRIMARY_MODEL} failed, trying fallback. Error: ${e1}`);

    try {
      // Thử model dự phòng (Gemini 3.5 Flash-Lite)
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
