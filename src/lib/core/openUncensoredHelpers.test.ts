import { describe, expect, it } from "vitest";
import type OpenAI from "openai";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  OPENUNCENSORED_DEFAULT_MAX_TOKENS,
  OPENUNCENSORED_REASONING_MIN_MAX_TOKENS,
  OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE,
  buildOpenUncensoredRequestParams,
  classifyOpenUncensoredError,
  extractOpenUncensoredReasoning,
} from "./openUncensoredHelpers";

describe("openUncensoredHelpers (TC-OU-03, TC-OU-04, TC-OU-05, NP-01, NP-06, NP-07)", () => {
  const baseMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: "You are a creative writer." },
    { role: "user", content: "Write a dramatic opening scene." },
  ];

  describe("buildOpenUncensoredRequestParams", () => {
    it("NP-01: never attaches OpenRouter-exclusive fields for any of the 5 OpenUncensored models", () => {
      const models = [
        MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        MODEL_IDS.GLM_53_UNCENSORED,
        MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
        MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
        MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
      ];

      for (const model of models) {
        const params = buildOpenUncensoredRequestParams({
          model,
          messages: baseMessages,
          thinkingLevel: "high",
        });
        expect(params).not.toHaveProperty("provider");
        expect(params).not.toHaveProperty("include_reasoning");
        expect(params).not.toHaveProperty("plugins");
        expect(params).not.toHaveProperty("tools");
        expect(params).not.toHaveProperty("reasoning");
        expect(params.max_tokens).toBe(OPENUNCENSORED_DEFAULT_MAX_TOKENS);
        expect(params.stream).toBe(true);
        expect(params.stream_options).toEqual({ include_usage: true });
      }
    });

    it("attaches tools and tool_choice only when non-empty tools are explicitly provided", () => {
      const emptyTools = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        messages: baseMessages,
        tools: [],
        toolChoice: "auto",
      });
      expect(emptyTools).not.toHaveProperty("tools");
      expect(emptyTools).not.toHaveProperty("tool_choice");

      const sampleTool = {
        type: "function" as const,
        function: {
          name: "generate_image",
          description: "Generate an image",
          parameters: { type: "object", properties: { prompt: { type: "string" } } },
        },
      };
      const withTools = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        messages: baseMessages,
        tools: [sampleTool],
        toolChoice: "none",
      });
      expect(withTools.tools).toEqual([sampleTool]);
      expect(withTools.tool_choice).toBe("none");
    });

    it("enforces reasoning max_tokens floor (>= 16384) and supports includeUsage: false for Novelcrafter", () => {
      const params = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
        messages: baseMessages,
        maxTokens: 4096,
        includeUsage: false,
      });

      expect(params.max_tokens).toBe(OPENUNCENSORED_REASONING_MIN_MAX_TOKENS);
      expect(params).not.toHaveProperty("stream_options");

      const mimoParams = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
        messages: baseMessages,
        maxTokens: 4096,
      });
      expect(mimoParams.max_tokens).toBe(OPENUNCENSORED_REASONING_MIN_MAX_TOKENS);
      expect(mimoParams).not.toHaveProperty("reasoning_effort");
    });

    it("TC-OU-03: maps reasoning_effort only for DeepSeek V4.1 Thinking and Qwen4, omitting it when thinkingLevel is undefined", () => {
      const freshDeepSeek = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        messages: baseMessages,
      });
      expect(freshDeepSeek).not.toHaveProperty("reasoning_effort");

      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "off",
        }).reasoning_effort
      ).toBe("none");

      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "low",
        }).reasoning_effort
      ).toBe("low");

      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "medium",
        }).reasoning_effort
      ).toBe("low");

      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "high",
        }).reasoning_effort
      ).toBe("high");

      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "xhigh",
        }).reasoning_effort
      ).toBe("xhigh");

      // GLM 5.3, Kimi K3.1 Pro & MiMo V2.6 Flash Thinking must never send reasoning_effort
      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.GLM_53_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "high",
        })
      ).not.toHaveProperty("reasoning_effort");
      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "xhigh",
        })
      ).not.toHaveProperty("reasoning_effort");
      expect(
        buildOpenUncensoredRequestParams({
          model: MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
          messages: baseMessages,
          thinkingLevel: "xhigh",
        })
      ).not.toHaveProperty("reasoning_effort");
    });

    it("NP-07: strips image_url parts for text-only models (GLM 5.3, Kimi K3.1 Pro, MiMo V2.6) without leaving empty content", () => {
      const multimodalMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        {
          role: "user",
          content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAA" } }],
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this image" },
            { type: "image_url", image_url: { url: "data:image/png;base64,BBB" } },
          ],
        },
      ];

      const glmParams = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.GLM_53_UNCENSORED,
        messages: multimodalMessages,
      });
      const glmMsgs = glmParams.messages as Array<{ content: unknown }>;
      expect(glmMsgs[0]?.content).toBe(OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE);
      expect(glmMsgs[1]?.content).toBe(
        `Describe this image\n${OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE}`
      );

      const mimoParams = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
        messages: multimodalMessages,
      });
      const mimoMsgs = mimoParams.messages as Array<{ content: unknown }>;
      expect(mimoMsgs[0]?.content).toBe(OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE);
      expect(mimoMsgs[1]?.content).toBe(
        `Describe this image\n${OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE}`
      );

      // Vision-capable OpenUncensored models preserve image_url parts
      const dsParams = buildOpenUncensoredRequestParams({
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        messages: multimodalMessages,
      });
      const dsMsgs = dsParams.messages as Array<{ content: unknown }>;
      expect(Array.isArray(dsMsgs[0]?.content)).toBe(true);
    });
  });

  describe("extractOpenUncensoredReasoning", () => {
    it("reads reasoning_content, reasoning, and reasoning_details in priority order", () => {
      expect(extractOpenUncensoredReasoning({ reasoning_content: "step 1" })).toBe("step 1");
      expect(extractOpenUncensoredReasoning({ reasoning: "step 2" })).toBe("step 2");
      expect(
        extractOpenUncensoredReasoning({
          reasoning_details: [{ text: "a" }, { summary: "b" }, { content: "c" }],
        })
      ).toBe("abc");
      expect(extractOpenUncensoredReasoning({ content: "plain answer" })).toBe("");
    });
  });

  describe("classifyOpenUncensoredError", () => {
    it("TC-OU-05 & NP-06: maps 402 credits, 429 concurrency/rate limit with Retry-After, and 503 offline host without mentioning OpenRouter", () => {
      const creditsErr = classifyOpenUncensoredError({
        status: 402,
        error: { code: "insufficient_quota", message: "No credits left" },
      });
      expect(creditsErr.code).toBe("OPENUNCENSORED_INSUFFICIENT_CREDITS");
      expect(creditsErr.status).toBe(402);
      expect(creditsErr.message.toLowerCase()).not.toContain("openrouter");

      const rateLimitErr = classifyOpenUncensoredError({
        status: 429,
        error: { code: "concurrency_limit", message: "32 concurrent limit reached" },
        headers: new Headers({ "retry-after": "15" }),
      });
      expect(rateLimitErr.code).toBe("OPENUNCENSORED_RATE_LIMIT");
      expect(rateLimitErr.status).toBe(429);
      expect(rateLimitErr.isRateLimit).toBe(true);
      expect(rateLimitErr.retryAfter).toBe(15);

      const offlineErr = classifyOpenUncensoredError({
        status: 503,
        message: "Circuit breaker open: upstream provider offline",
      });
      expect(offlineErr.code).toBe("OPENUNCENSORED_UNAVAILABLE");
      expect(offlineErr.status).toBe(503);
    });

    it("redacts OPENUNCENSORED_API_KEY and ou-... tokens on fallback STREAM_ERROR", () => {
      const err = classifyOpenUncensoredError(
        new Error("Upstream 401 for OPENUNCENSORED_API_KEY with token ou-liveSecret999")
      );
      expect(err.code).toBe("STREAM_ERROR");
      expect(err.message).not.toContain("OPENUNCENSORED_API_KEY");
      expect(err.message).not.toContain("ou-liveSecret999");
    });
  });
});
