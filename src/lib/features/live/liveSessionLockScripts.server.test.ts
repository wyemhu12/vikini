import { describe, it, expect } from "vitest";
import {
  ACQUIRE_LOCK_LUA,
  CLAIM_PENDING_LUA,
  RELEASE_IF_MATCHES_LUA,
  UPDATE_METADATA_LUA,
} from "./liveSessionLockScripts.server";

describe("liveSessionLockScripts.server", () => {
  it("CLAIM_PENDING_LUA guards reconcile_orphan with activeKey EXISTS -> -2 and returns 6 fields", () => {
    expect(CLAIM_PENDING_LUA).toContain('action == "reconcile_orphan"');
    expect(CLAIM_PENDING_LUA).toContain('redis.call("EXISTS", KEYS[2]) == 1');
    expect(CLAIM_PENDING_LUA).toContain('"-2"');
    expect(CLAIM_PENDING_LUA).toContain("p.encryptedAuthToken");
  });

  it("ACQUIRE_LOCK_LUA rejects non-takeover acquire when activeKey already exists", () => {
    expect(ACQUIRE_LOCK_LUA).toContain('local forceTakeover = ARGV[1] == "1"');
    expect(ACQUIRE_LOCK_LUA).toContain('redis.call("EXISTS", KEYS[1]) == 1');
    expect(ACQUIRE_LOCK_LUA).toContain("return 0");
    expect(ACQUIRE_LOCK_LUA).toContain("return 1");
  });

  it("UPDATE_METADATA_LUA and RELEASE_IF_MATCHES_LUA verify sessionId ownership before mutating", () => {
    expect(UPDATE_METADATA_LUA).toContain("a.sessionId ~= targetSessionId");
    expect(UPDATE_METADATA_LUA).toContain("p.sessionId ~= targetSessionId");
    expect(UPDATE_METADATA_LUA).toContain("p.encryptedAuthToken = encryptedAuthToken");

    expect(RELEASE_IF_MATCHES_LUA).toContain("a.sessionId == targetSessionId");
    expect(RELEASE_IF_MATCHES_LUA).toContain("p.sessionId == targetSessionId");
    expect(RELEASE_IF_MATCHES_LUA).toContain('redis.call("DEL", KEYS[1])');
    expect(RELEASE_IF_MATCHES_LUA).toContain('redis.call("DEL", KEYS[2])');
  });
});
