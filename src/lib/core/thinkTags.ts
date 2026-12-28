/**
 * Balances unclosed <think> reasoning tags by appending missing </think> tags to the end.
 * Useful when streaming responses are interrupted or aborted in the middle of a thought block.
 */
export function balanceThinkTags(content: string): string {
  if (!content) return content;

  const openCount = (content.match(/<think>/g) || []).length;
  const closeCount = (content.match(/<\/think>/g) || []).length;

  if (openCount > closeCount) {
    const missing = openCount - closeCount;
    return content + "</think>".repeat(missing);
  }

  return content;
}

/**
 * Strips <think>...</think> reasoning blocks from content.
 * Balances unclosed tags first to guarantee any dangling thought blocks are also stripped.
 */
export function stripThinkTags(content: string): string {
  if (!content) return content;
  let current = content;
  while (current.includes(OPEN_TAG) || current.includes(CLOSE_TAG)) {
    const splitter = createThinkTagStreamSplitter();
    const pushed = splitter.push(current);
    const flushed = splitter.flush();
    const next = pushed.content + flushed.content;
    if (next === current) break;
    current = next;
  }
  return current.trim();
}

export interface ThinkTagSplitChunk {
  thinking: string;
  content: string;
}

export interface ThinkTagStreamSplitter {
  push(chunk: string): ThinkTagSplitChunk;
  flush(): ThinkTagSplitChunk;
}

const OPEN_TAG = "<think>";
const CLOSE_TAG = "</think>";

function findPartialTagSuffixLength(text: string, tags: readonly string[]): number {
  const maxLen = Math.min(text.length, CLOSE_TAG.length - 1);
  for (let len = maxLen; len >= 1; len--) {
    const suffix = text.slice(text.length - len);
    if (tags.some((tag) => tag.startsWith(suffix))) {
      return len;
    }
  }
  return 0;
}

/**
 * Stateful streaming splitter that extracts inline `<think>...</think>` reasoning blocks
 * across arbitrary chunk boundaries with zero buffering lag for ordinary text.
 */
export function createThinkTagStreamSplitter(): ThinkTagStreamSplitter {
  let inThink = false;
  let pending = "";

  return {
    push(chunk: string): ThinkTagSplitChunk {
      if (!chunk) return { thinking: "", content: "" };

      let buf = pending + chunk;
      pending = "";
      let thinking = "";
      let content = "";

      while (buf.length > 0) {
        if (inThink) {
          const closeIdx = buf.indexOf(CLOSE_TAG);
          if (closeIdx !== -1) {
            thinking += buf.slice(0, closeIdx);
            buf = buf.slice(closeIdx + CLOSE_TAG.length);
            inThink = false;
            continue;
          }

          const partialLen = findPartialTagSuffixLength(buf, [CLOSE_TAG]);
          if (partialLen > 0) {
            thinking += buf.slice(0, buf.length - partialLen);
            pending = buf.slice(buf.length - partialLen);
          } else {
            thinking += buf;
          }
          break;
        }

        const openIdx = buf.indexOf(OPEN_TAG);
        const orphanCloseIdx = buf.indexOf(CLOSE_TAG);

        if (orphanCloseIdx !== -1 && (openIdx === -1 || orphanCloseIdx < openIdx)) {
          content += buf.slice(0, orphanCloseIdx);
          buf = buf.slice(orphanCloseIdx + CLOSE_TAG.length);
          continue;
        }

        if (openIdx !== -1) {
          content += buf.slice(0, openIdx);
          buf = buf.slice(openIdx + OPEN_TAG.length);
          inThink = true;
          continue;
        }

        const partialLen = findPartialTagSuffixLength(buf, [OPEN_TAG, CLOSE_TAG]);
        if (partialLen > 0) {
          content += buf.slice(0, buf.length - partialLen);
          pending = buf.slice(buf.length - partialLen);
        } else {
          content += buf;
        }
        break;
      }

      return { thinking, content };
    },

    flush(): ThinkTagSplitChunk {
      if (!pending) return { thinking: "", content: "" };
      const tail = pending;
      pending = "";
      return inThink ? { thinking: tail, content: "" } : { thinking: "", content: tail };
    },
  };
}
