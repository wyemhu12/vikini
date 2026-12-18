// @ts-check
/**
 * Policy evaluator for `call_mcp_tool` invocations in Code Freeze Guard.
 * Protects against arbitrary disk writes, JS execution via `initScript`/`evaluate_script`,
 * non-localhost SSRF, and unlisted MCP servers.
 */

export const SAFE_MCP_TOOLS = {
  "gemini-api_gemini-api-docs": new Set(["gemini_search_docs", "gemini_get_doc"]),
  "chrome-devtools": new Set([
    "list_pages",
    "take_snapshot",
    "take_screenshot",
    "list_console_messages",
    "list_network_requests",
    "get_console_message",
    "get_network_request",
    "get_css_styles",
  ]),
};

const HIGH_RISK_DEVTOOLS_TOOLS = new Set(["evaluate_script", "upload_file", "set_logpoints"]);
const LOCALHOST_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Checks whether a value is non-empty (truthy string with non-whitespace content, or truthy non-string).
 *
 * @param {unknown} val
 * @returns {boolean}
 */
function hasNonEmptyValue(val) {
  if (typeof val === "string") return val.trim().length > 0;
  return val !== undefined && val !== null && val !== false && val !== 0;
}

/**
 * Detects disk-write path parameters (`filePath`, `requestFilePath`, `responseFilePath`,
 * `outputDirPath`, or any `*FilePath`/`*DirPath`/`*Path`) or `initScript` in MCP tool arguments.
 *
 * @param {Record<string, unknown> | undefined} args
 * @returns {string | null} matching risk key if present
 */
function findDevtoolsDangerousArgKey(args) {
  if (!args || typeof args !== "object") return null;
  for (const [key, val] of Object.entries(args)) {
    if (!hasNonEmptyValue(val)) continue;
    const lower = key.toLowerCase();
    if (lower === "initscript") {
      return key;
    }
    if (
      lower === "filepath" ||
      lower === "requestfilepath" ||
      lower === "responsefilepath" ||
      lower === "outputdirpath" ||
      lower.endsWith("filepath") ||
      lower.endsWith("dirpath") ||
      lower.endsWith("path")
    ) {
      return key;
    }
  }
  return null;
}

/**
 * Checks whether a URL strictly targets a local development origin without userinfo.
 *
 * @param {unknown} rawUrl
 * @returns {boolean}
 */
function isLocalhostUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return LOCALHOST_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Evaluates a `call_mcp_tool` invocation against the MCP allowlist and parameter guards.
 *
 * @param {{
 *   mcpServer?: string,
 *   mcpTool?: string,
 *   mcpArgs?: Record<string, unknown>,
 *   mcpArgsMalformed?: boolean,
 * }} input
 * @returns {{ decision: "allow" | "ask" | "force_ask", reason?: string }}
 */
export function evaluateMcpTool(input) {
  if (input.mcpArgsMalformed) {
    return {
      decision: "force_ask",
      reason:
        "⚠️ MCP Guard: call_mcp_tool Arguments JSON is malformed; requires explicit approval.",
    };
  }

  const server = typeof input.mcpServer === "string" ? input.mcpServer.trim() : "";
  const tool = typeof input.mcpTool === "string" ? input.mcpTool.trim() : "";
  if (!server || !tool) {
    return {
      decision: "force_ask",
      reason: "⚠️ MCP Guard: missing MCP server or tool name; requires explicit approval.",
    };
  }

  if (server === "chrome-devtools") {
    const dangerousKey = findDevtoolsDangerousArgKey(input.mcpArgs);
    if (dangerousKey) {
      return {
        decision: "force_ask",
        reason: `⚠️ MCP Guard: chrome-devtools.${tool} carries high-risk parameter "${dangerousKey}" (disk write or initScript); requires explicit approval.`,
      };
    }

    if (SAFE_MCP_TOOLS["chrome-devtools"].has(tool)) {
      return { decision: "allow" };
    }

    if (tool === "navigate_page" || tool === "new_page") {
      const rawUrl = input.mcpArgs ? input.mcpArgs.url : undefined;
      if (isLocalhostUrl(rawUrl)) {
        return { decision: "allow" };
      }
      return {
        decision: "force_ask",
        reason: `⚠️ MCP Guard: chrome-devtools.${tool} targets a non-localhost or invalid URL; requires explicit approval.`,
      };
    }

    if (HIGH_RISK_DEVTOOLS_TOOLS.has(tool)) {
      return {
        decision: "force_ask",
        reason: `⚠️ MCP Guard: chrome-devtools.${tool} executes arbitrary scripts or file uploads; requires explicit approval.`,
      };
    }

    return {
      decision: "ask",
      reason: `⚠️ MCP Guard: chrome-devtools.${tool} performs interactive browser actions.`,
    };
  }

  if (server === "gemini-api_gemini-api-docs") {
    if (SAFE_MCP_TOOLS["gemini-api_gemini-api-docs"].has(tool)) {
      return { decision: "allow" };
    }
    return {
      decision: "force_ask",
      reason: `⚠️ MCP Guard: unlisted tool "${tool}" on ${server}; requires explicit approval.`,
    };
  }

  return {
    decision: "force_ask",
    reason: `⚠️ MCP Guard: unlisted MCP server "${server}" (${tool}); requires explicit approval.`,
  };
}
