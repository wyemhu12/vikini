import { describe, expect, it } from "vitest";
import {
  VENICE_DEFAULT_MAX_TOKENS,
  buildVeniceRequestParams,
  classifyVeniceError,
  dedupeVeniceCitations,
  extractVeniceWebSearchCitations,
} from "./veniceHelpers";

describe("veniceHelpers", () => {
  it("TC-VN-02: builds venice_parameters and clamps max_tokens into [1, 8192]", () => {
    const withSearch = buildVeniceRequestParams({
      model: "venice-uncensored-1-2",
      messages: [{ role: "user", content: "Latest news?" }],
      maxTokens: 16384,
      temperature: 0.35,
      enableWebSearch: true,
      tools: [
        {
          type: "function",
          function: { name: "generate_image", description: "Gen", parameters: {} },
        },
      ],
      toolChoice: "auto",
    });

    expect(withSearch.max_tokens).toBe(VENICE_DEFAULT_MAX_TOKENS);
    expect(withSearch.temperature).toBe(0.35);
    expect(withSearch.stream).toBe(true);
    expect(withSearch.stream_options).toEqual({ include_usage: true });
    expect(withSearch.venice_parameters).toEqual({
      enable_web_search: "on",
      enable_web_citations: true,
      include_search_results_in_stream: true,
      include_venice_system_prompt: false,
    });
    expect(withSearch.tool_choice).toBe("auto");
    expect(withSearch).not.toHaveProperty("reasoning_effort");
    expect(withSearch).not.toHaveProperty("provider");
    expect(withSearch).not.toHaveProperty("plugins");

    const withoutSearch = buildVeniceRequestParams({
      model: "venice-uncensored-1-2",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 0,
      includeUsage: false,
      enableWebSearch: false,
    });

    expect(withoutSearch.max_tokens).toBe(1);
    expect(withoutSearch.stream_options).toBeUndefined();
    expect(withoutSearch.venice_parameters).toEqual({
      enable_web_search: "off",
      include_venice_system_prompt: false,
    });

    const keepSmall = buildVeniceRequestParams({
      model: "venice-uncensored-1-2",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 1024,
    });
    expect(keepSmall.max_tokens).toBe(1024);
  });

  it("TC-VN-03: extracts safe http/https web_search_citations from choices: [] chunks and dedupes", () => {
    const chunk = {
      choices: [],
      venice_parameters: {
        web_search_citations: [
          { url: "https://example.com/a", title: "Alpha" },
          { url: "javascript:alert(1)", title: "Bad" },
          { url: "https://example.com/a", title: "Alpha Duplicate" },
          { url: "http://docs.venice.ai/api", title: "" },
          { url: "data:text/html,hi", title: "Data" },
          { title: "Missing URL" },
        ],
      },
    };

    const extracted = extractVeniceWebSearchCitations(chunk);
    expect(extracted).toEqual([
      { uri: "https://example.com/a", title: "Alpha" },
      { uri: "https://example.com/a", title: "Alpha Duplicate" },
      { uri: "http://docs.venice.ai/api", title: "http://docs.venice.ai/api" },
    ]);

    expect(dedupeVeniceCitations(extracted)).toEqual([
      { uri: "https://example.com/a", title: "Alpha" },
      { uri: "http://docs.venice.ai/api", title: "http://docs.venice.ai/api" },
    ]);

    expect(extractVeniceWebSearchCitations({})).toEqual([]);
    expect(extractVeniceWebSearchCitations({ venice_parameters: null })).toEqual([]);
    expect(extractVeniceWebSearchCitations(null)).toEqual([]);
  });

  it("TC-VN-04: classifies Venice errors and redacts API keys", () => {
    expect(classifyVeniceError({ status: 402, message: "Insufficient credits" })).toMatchObject({
      code: "VENICE_INSUFFICIENT_CREDITS",
      status: 402,
    });

    expect(
      classifyVeniceError({
        status: 429,
        message: "Too many requests",
        headers: { get: (k: string) => (k === "retry-after" ? "15" : null) },
      })
    ).toMatchObject({
      code: "VENICE_RATE_LIMIT",
      status: 429,
      isRateLimit: true,
      retryAfter: 15,
    });

    expect(classifyVeniceError({ status: 503, message: "Provider offline" })).toMatchObject({
      code: "VENICE_UNAVAILABLE",
      status: 503,
    });

    expect(classifyVeniceError({ status: 413, message: "Payload too large" })).toMatchObject({
      code: "TOKEN_LIMIT_EXCEEDED",
      status: 413,
      isTokenLimit: true,
    });

    const fallback = classifyVeniceError(
      new Error("Auth failed for VENICE_API_KEY=VENICE-INFERENCE-KEY-secret12345")
    );
    expect(fallback.code).toBe("STREAM_ERROR");
    expect(fallback.message).not.toContain("VENICE_API_KEY");
    expect(fallback.message).not.toContain("VENICE-INFERENCE-KEY-secret12345");
  });
});
