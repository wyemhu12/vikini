/**
 * Anthropic Beta streaming tool lifecycle tracker and result parser.
 *
 * Isolates server_tool_use (code_execution, web_search, web_fetch) from client
 * tool_use (get_current_time) so server tool input_json_delta chunks never leak
 * into client tool buffers, emits throttled writing/running/done meta updates,
 * and parses BetaCodeExecutionToolResultBlock stdout/stderr/error payloads.
 */

export type AnthropicToolMetaEvent =
  | { type: "codeExecutionStatus"; status: "writing" | "running" | "done"; chars?: number }
  | { type: "webSearchStatus"; status: "searching" | "done" }
  | { type: "webFetchStatus"; status: "fetching" | "done" };

export interface AnthropicWebSource {
  uri: string;
  title: string;
}

export interface AnthropicBlockStartOutcome {
  metaEvents: AnthropicToolMetaEvent[];
  codeResultMarkdown: string | null;
  webSources: AnthropicWebSource[];
}

export interface AnthropicClientToolCall {
  id: string;
  name: string;
  inputJson: string;
}

export interface AnthropicServerToolBlock {
  id: string;
  name: string;
  inputJson: string;
  inputTruncated: boolean;
}

export interface AnthropicBlockStopOutcome {
  metaEvent: AnthropicToolMetaEvent | null;
  clientToolCall: AnthropicClientToolCall | null;
  serverToolBlock?: AnthropicServerToolBlock | null;
}

export interface AnthropicToolTrackerOptions {
  throttleMs?: number;
  throttleChars?: number;
}

export const MAX_SERVER_TOOL_INPUT_BYTES = 128 * 1024;

const SERVER_TOOL_RESULT_TYPES = new Set([
  "web_search_tool_result",
  "web_fetch_tool_result",
  "code_execution_tool_result",
  "bash_code_execution_tool_result",
  "text_editor_code_execution_tool_result",
  "code_execution_result",
]);

type ActiveToolBlock =
  | { kind: "client_tool"; id: string; name: string; inputJson: string }
  | {
      kind: "server_tool";
      id: string;
      name: string;
      inputChars: number;
      inputJson: string;
      inputTruncated: boolean;
      lastEmitAt: number;
      lastEmitChars: number;
    };

const DEFAULT_THROTTLE_MS = 500;
const DEFAULT_THROTTLE_CHARS = 256;

const CODE_EXECUTION_TOOL_NAMES = new Set([
  "code_execution",
  "bash_code_execution",
  "text_editor_code_execution",
]);

function isCodeExecutionToolName(name: string): boolean {
  return CODE_EXECUTION_TOOL_NAMES.has(name);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function formatCodeExecutionOutput(block: Record<string, unknown>): string | null {
  // Anthropic Beta SDK wraps execution output under block.content for
  // code_execution_tool_result / bash_code_execution_tool_result, while older/mock
  // payloads may place stdout/stderr directly on the block.
  const nested = asRecord(block.content);
  const payload = nested ?? block;
  const payloadType = typeof payload.type === "string" ? payload.type : "";

  if (payloadType.endsWith("_error")) {
    const errorCode =
      typeof payload.error_code === "string" && payload.error_code
        ? payload.error_code
        : "execution_error";
    return `\n**Error Output:**\n\`\`\`\n${errorCode}\n\`\`\`\n`;
  }

  const stdout = typeof payload.stdout === "string" ? payload.stdout : "";
  const stderr = typeof payload.stderr === "string" ? payload.stderr : "";
  const parts: string[] = [];

  if (stdout) {
    parts.push(`\n**Code Output:**\n\`\`\`\n${stdout}\n\`\`\`\n`);
  }
  if (stderr) {
    parts.push(`\n**Error Output:**\n\`\`\`\n${stderr}\n\`\`\`\n`);
  }

  return parts.length > 0 ? parts.join("") : null;
}

function extractWebSearchSources(block: Record<string, unknown>): AnthropicWebSource[] {
  if (!Array.isArray(block.content)) return [];
  const sources: AnthropicWebSource[] = [];
  for (const item of block.content) {
    const entry = asRecord(item);
    if (!entry) continue;
    if (entry.type === "web_search_result" && typeof entry.url === "string" && entry.url) {
      sources.push({
        uri: entry.url,
        title: typeof entry.title === "string" && entry.title ? entry.title : entry.url,
      });
    }
  }
  return sources;
}

export interface AnthropicToolTracker {
  handleBlockStart: (block: Record<string, unknown>, now?: number) => AnthropicBlockStartOutcome;
  handleInputJsonDelta: (partial: string, now?: number) => AnthropicToolMetaEvent | null;
  handleBlockStop: () => AnthropicBlockStopOutcome;
}

export function createAnthropicToolTracker(
  options: AnthropicToolTrackerOptions = {}
): AnthropicToolTracker {
  const throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
  const throttleChars = options.throttleChars ?? DEFAULT_THROTTLE_CHARS;
  let activeBlock: ActiveToolBlock | null = null;

  function handleBlockStart(
    block: Record<string, unknown>,
    now = Date.now()
  ): AnthropicBlockStartOutcome {
    const blockType = typeof block.type === "string" ? block.type : "";
    const metaEvents: AnthropicToolMetaEvent[] = [];
    let codeResultMarkdown: string | null = null;
    let webSources: AnthropicWebSource[] = [];

    if (blockType === "tool_use") {
      activeBlock = {
        kind: "client_tool",
        id: typeof block.id === "string" ? block.id : "",
        name: typeof block.name === "string" ? block.name : "",
        inputJson: "",
      };
      return { metaEvents, codeResultMarkdown, webSources };
    }

    if (blockType === "server_tool_use") {
      const toolName = typeof block.name === "string" ? block.name : "";
      activeBlock = {
        kind: "server_tool",
        id: typeof block.id === "string" ? block.id : "",
        name: toolName,
        inputChars: 0,
        inputJson: "",
        inputTruncated: false,
        lastEmitAt: now,
        lastEmitChars: 0,
      };
      if (isCodeExecutionToolName(toolName)) {
        metaEvents.push({ type: "codeExecutionStatus", status: "writing", chars: 0 });
      } else if (toolName === "web_search") {
        metaEvents.push({ type: "webSearchStatus", status: "searching" });
      } else if (toolName === "web_fetch") {
        metaEvents.push({ type: "webFetchStatus", status: "fetching" });
      }
      return { metaEvents, codeResultMarkdown, webSources };
    }

    // Any non-tool block terminates active tool input accumulation
    activeBlock = null;

    if (blockType === "web_search_tool_result") {
      webSources = extractWebSearchSources(block);
      metaEvents.push({ type: "webSearchStatus", status: "done" });
    } else if (blockType === "web_fetch_tool_result") {
      metaEvents.push({ type: "webFetchStatus", status: "done" });
    } else if (SERVER_TOOL_RESULT_TYPES.has(blockType)) {
      codeResultMarkdown = formatCodeExecutionOutput(block);
      metaEvents.push({ type: "codeExecutionStatus", status: "done" });
    }

    return { metaEvents, codeResultMarkdown, webSources };
  }

  function handleInputJsonDelta(partial: string, now = Date.now()): AnthropicToolMetaEvent | null {
    if (!partial || !activeBlock) return null;

    if (activeBlock.kind === "client_tool") {
      activeBlock.inputJson += partial;
      return null;
    }

    // Server tool: count characters + bounded buffer (<= 128KB) for verbatim resume replay
    activeBlock.inputChars += partial.length;
    if (!activeBlock.inputTruncated) {
      if (activeBlock.inputJson.length + partial.length <= MAX_SERVER_TOOL_INPUT_BYTES) {
        activeBlock.inputJson += partial;
      } else {
        activeBlock.inputJson = "";
        activeBlock.inputTruncated = true;
      }
    }
    if (!isCodeExecutionToolName(activeBlock.name)) {
      return null;
    }

    const elapsed = now - activeBlock.lastEmitAt;
    const deltaChars = activeBlock.inputChars - activeBlock.lastEmitChars;
    if (elapsed >= throttleMs || deltaChars >= throttleChars) {
      activeBlock.lastEmitAt = now;
      activeBlock.lastEmitChars = activeBlock.inputChars;
      return {
        type: "codeExecutionStatus",
        status: "writing",
        chars: activeBlock.inputChars,
      };
    }

    return null;
  }

  function handleBlockStop(): AnthropicBlockStopOutcome {
    const current = activeBlock;
    activeBlock = null;
    if (!current) {
      return { metaEvent: null, clientToolCall: null };
    }

    if (current.kind === "client_tool" && current.id && current.name) {
      return {
        metaEvent: null,
        clientToolCall: {
          id: current.id,
          name: current.name,
          inputJson: current.inputJson,
        },
      };
    }

    if (current.kind === "server_tool") {
      return {
        metaEvent: isCodeExecutionToolName(current.name)
          ? {
              type: "codeExecutionStatus",
              status: "running",
              chars: current.inputChars,
            }
          : null,
        clientToolCall: null,
        serverToolBlock: current.id
          ? {
              id: current.id,
              name: current.name,
              inputJson: current.inputJson,
              inputTruncated: current.inputTruncated,
            }
          : null,
      };
    }

    return { metaEvent: null, clientToolCall: null };
  }

  return {
    handleBlockStart,
    handleInputJsonDelta,
    handleBlockStop,
  };
}

export function isAnthropicServerToolResultType(blockType: string): boolean {
  return SERVER_TOOL_RESULT_TYPES.has(blockType);
}

export function canReplayAnthropicThinking(
  assistantBlocks: ReadonlyArray<Record<string, unknown>>,
  roundBlocksTruncated: boolean
): boolean {
  if (roundBlocksTruncated) return false;
  let hasAnyThinking = false;
  for (const b of assistantBlocks) {
    if (b.type === "thinking") {
      hasAnyThinking = true;
      if (typeof b.signature !== "string" || b.signature.length === 0) {
        return false;
      }
    } else if (b.type === "redacted_thinking") {
      hasAnyThinking = true;
      if (typeof b.data !== "string" || b.data.length === 0) {
        return false;
      }
    }
  }
  return hasAnyThinking;
}
