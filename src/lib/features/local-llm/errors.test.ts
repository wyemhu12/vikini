import { describe, expect, it } from "vitest";
import {
  StrataContextOverflowError,
  StrataDisabledError,
  StrataOfflineError,
  StrataQueueFullError,
  StrataQueueTimeoutError,
  StrataUnsupportedInputError,
} from "./errors";

describe("local-llm/errors (D5-F06)", () => {
  it("constructs typed Strata error classes with expected HTTP statuses, codes, and tokenInfo", () => {
    const disabled = new StrataDisabledError();
    expect(disabled.name).toBe("StrataDisabledError");
    expect(disabled.statusCode).toBe(503);
    expect(disabled.code).toBe("LOCAL_LLM_DISABLED");

    const offline = new StrataOfflineError("down");
    expect(offline.message).toBe("down");
    expect(offline.statusCode).toBe(503);
    expect(offline.code).toBe("LOCAL_LLM_OFFLINE");

    const overflow = new StrataContextOverflowError({ limit: 32000, requested: 40000 });
    expect(overflow.name).toBe("StrataContextOverflowError");
    expect(overflow.statusCode).toBe(400);
    expect(overflow.code).toBe("LOCAL_CONTEXT_OVERFLOW");
    expect(overflow.isTokenLimit).toBe(true);
    expect(overflow.tokenInfo).toEqual({ limit: 32000, requested: 40000 });

    const unsupported = new StrataUnsupportedInputError();
    expect(unsupported.statusCode).toBe(400);
    expect(unsupported.code).toBe("LOCAL_IMAGES_UNSUPPORTED");

    expect(StrataQueueFullError).toBeDefined();
    expect(StrataQueueTimeoutError).toBeDefined();
  });
});
