import { describe, it, expect } from "vitest";
import { SAFE_MCP_TOOLS, evaluateMcpTool } from "./mcp-policy.js";

describe("mcp-policy (Wave 1 — MP-01, MP-02, NP-6)", () => {
  it("MP-01: allows read-only docs tools, safe chrome-devtools inspection, and localhost navigation without dangerous args", () => {
    for (const tool of SAFE_MCP_TOOLS["gemini-api_gemini-api-docs"]) {
      expect(
        evaluateMcpTool({
          mcpServer: "gemini-api_gemini-api-docs",
          mcpTool: tool,
          mcpArgs: { query: "hooks" },
        })
      ).toEqual({ decision: "allow" });
    }

    for (const tool of SAFE_MCP_TOOLS["chrome-devtools"]) {
      expect(
        evaluateMcpTool({
          mcpServer: "chrome-devtools",
          mcpTool: tool,
          mcpArgs: {},
        }),
        tool
      ).toEqual({ decision: "allow" });
    }

    for (const url of [
      "http://localhost:3000",
      "https://127.0.0.1:8443/login",
      "http://[::1]:3000/",
    ]) {
      expect(
        evaluateMcpTool({
          mcpServer: "chrome-devtools",
          mcpTool: "navigate_page",
          mcpArgs: { url },
        }),
        url
      ).toEqual({ decision: "allow" });
    }
  });

  it("MP-02 & NP-6: blocks disk-write parameters, initScript, evaluate_script, set_logpoints, upload_file, non-localhost URLs, malformed JSON, and unknown servers with force_ask", () => {
    const forceAskCases = [
      {
        label: "get_network_request with responseFilePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "get_network_request",
          mcpArgs: { reqid: 1, responseFilePath: ".agents/hooks.json" },
        },
      },
      {
        label: "get_network_request with requestFilePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "get_network_request",
          mcpArgs: { reqid: 1, requestFilePath: "out.txt" },
        },
      },
      {
        label: "take_screenshot with filePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "take_screenshot",
          mcpArgs: { filePath: "out.png" },
        },
      },
      {
        label: "take_snapshot with filePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "take_snapshot",
          mcpArgs: { filePath: ".env.local" },
        },
      },
      {
        label: "take_heapsnapshot with filePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "take_heapsnapshot",
          mcpArgs: { filePath: "heap.heapsnapshot" },
        },
      },
      {
        label: "performance_stop_trace with filePath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "performance_stop_trace",
          mcpArgs: { filePath: "trace.json" },
        },
      },
      {
        label: "lighthouse_audit with outputDirPath",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "lighthouse_audit",
          mcpArgs: { outputDirPath: "reports" },
        },
      },
      {
        label: "navigate_page to localhost with initScript",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "navigate_page",
          mcpArgs: { url: "http://localhost:3000", initScript: "alert(1)" },
        },
      },
      {
        label: "navigate_page to external URL",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "navigate_page",
          mcpArgs: { url: "https://evil.com" },
        },
      },
      {
        label: "new_page userinfo spoof",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "new_page",
          mcpArgs: { url: "http://localhost@evil.com" },
        },
      },
      {
        label: "navigate_page missing URL",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "navigate_page",
          mcpArgs: {},
        },
      },
      {
        label: "evaluate_script",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "evaluate_script",
          mcpArgs: { function: "() => document.cookie" },
        },
      },
      {
        label: "upload_file",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "upload_file",
          mcpArgs: { filePath: ".env.local" },
        },
      },
      {
        label: "set_logpoints",
        input: {
          mcpServer: "chrome-devtools",
          mcpTool: "set_logpoints",
          mcpArgs: { url: "http://localhost:3000/app.js", lineNumber: 10 },
        },
      },
      {
        label: "malformed JSON args",
        input: {
          mcpServer: "gemini-api_gemini-api-docs",
          mcpTool: "gemini_search_docs",
          mcpArgsMalformed: true,
        },
      },
      {
        label: "unlisted MCP server",
        input: {
          mcpServer: "filesystem",
          mcpTool: "read_file",
          mcpArgs: {},
        },
      },
      {
        label: "missing server name",
        input: {
          mcpTool: "read_file",
        },
      },
    ];

    for (const testCase of forceAskCases) {
      const res = evaluateMcpTool(testCase.input);
      expect(res.decision, testCase.label).toBe("force_ask");
      expect(res.reason?.length ?? 0, testCase.label).toBeGreaterThan(0);
    }

    expect(
      evaluateMcpTool({
        mcpServer: "chrome-devtools",
        mcpTool: "click",
        mcpArgs: { uid: "btn-1" },
      }).decision
    ).toBe("ask");
  });
});
