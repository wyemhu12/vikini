import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockRedisCtor = vi.fn();

vi.mock("@upstash/redis", () => {
  class MockRedis {
    url: string;
    token: string;
    constructor(opts: { url: string; token: string }) {
      mockRedisCtor(opts);
      this.url = opts.url;
      this.token = opts.token;
    }
  }
  return { Redis: MockRedis };
});

import { getSharedRedis, resetSharedRedisForTests } from "./redis.server";

describe("redis.server", () => {
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    resetSharedRedisForTests();
  });

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
    resetSharedRedisForTests();
  });

  it("returns null when UPSTASH env vars are missing", () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    expect(getSharedRedis()).toBeNull();
    expect(mockRedisCtor).not.toHaveBeenCalled();
  });

  it("returns cached singleton instance when credentials are unchanged", () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token-1";

    const first = getSharedRedis();
    const second = getSharedRedis();

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(mockRedisCtor).toHaveBeenCalledTimes(1);
    expect(mockRedisCtor).toHaveBeenCalledWith({
      url: "https://example.upstash.io",
      token: "token-1",
    });
  });

  it("recreates instance when credentials rotate", () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token-1";
    const first = getSharedRedis();

    process.env.UPSTASH_REDIS_REST_TOKEN = "token-2";
    const second = getSharedRedis();

    expect(second).not.toBe(first);
    expect(mockRedisCtor).toHaveBeenCalledTimes(2);
  });

  it("returns null gracefully when Redis constructor throws", () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://bad.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "bad-token";
    mockRedisCtor.mockImplementationOnce(() => {
      throw new Error("Invalid URL");
    });

    expect(getSharedRedis()).toBeNull();
  });
});

const extractFetchUrl = (arg: string | URL | Request | undefined): string => {
  if (typeof arg === "string") return arg;
  if (arg instanceof URL) return arg.href;
  return arg?.url ?? "";
};

const getHeaderCaseInsensitive = (
  rawHeaders: HeadersInit | undefined,
  name: string
): string | undefined => {
  const lower = name.toLowerCase();
  if (!rawHeaders) return undefined;
  if (rawHeaders instanceof Headers) return rawHeaders.get(name) ?? undefined;
  if (Array.isArray(rawHeaders)) {
    return rawHeaders.find(([key]) => key.toLowerCase() === lower)?.[1];
  }
  return Object.entries(rawHeaders).find(([key]) => key.toLowerCase() === lower)?.[1];
};

const makeAbortableSseResponse = (signal?: AbortSignal | null): Response =>
  new Response(
    new ReadableStream({
      start(controller) {
        const closeOnAbort = () => {
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        };
        if (signal?.aborted) {
          closeOnAbort();
          return;
        }
        signal?.addEventListener("abort", closeOnAbort, { once: true });
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } }
  );

describe("Upstash Redis SDK security & runtime regression probes (>= 1.41.1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("TC-UP-01: blocks dot-segment traversal, safely encodes untrusted subscribe/psubscribe channels (GHSA-47w4-pcfr-c689 / d1ba5fd), and aborts SSE streams on unsubscribe", async () => {
    const { Redis: ActualRedis } =
      await vi.importActual<typeof import("@upstash/redis")>("@upstash/redis");
    const client = new ActualRedis({
      url: "https://mock.upstash.io",
      token: "mock-token",
      retry: false,
    });

    const capturedSignals: Array<AbortSignal | null | undefined> = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      capturedSignals.push(init?.signal);
      return Promise.resolve(makeAbortableSseResponse(init?.signal));
    });

    // (a) Dot segments (".." / ".") are rejected by encodePathSegment before fetch is invoked
    for (const [mode, segment] of [
      ["subscribe", ".."],
      ["psubscribe", "."],
    ] as const) {
      fetchSpy.mockClear();
      const onError = vi.fn();
      const sub = mode === "subscribe" ? client.subscribe(segment) : client.psubscribe(segment);
      try {
        sub.on("error", onError);
        await vi.waitFor(() => {
          expect(onError).toHaveBeenCalledTimes(1);
        });
        const emittedError = onError.mock.calls[0]?.[0];
        expect(emittedError).toBeInstanceOf(Error);
        expect((emittedError as Error).message).toContain("can not be used in the request path");
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        await sub.unsubscribe();
      }
    }

    // (b) Untrusted channel/pattern strings with '/', '%', '?', '#' stay isolated inside 1 segment
    //     and keep SSE stream open until unsubscribe() triggers AbortSignal
    const cases = [
      { mode: "subscribe" as const, input: "chan/../flushdb?x=1#frag", prefix: "/subscribe/" },
      { mode: "subscribe" as const, input: "chan%2fadmin", prefix: "/subscribe/" },
      { mode: "psubscribe" as const, input: "pat/../keys?a=1#b", prefix: "/psubscribe/" },
      { mode: "subscribe" as const, input: "safe-channel", prefix: "/subscribe/" },
      { mode: "psubscribe" as const, input: "safe-pattern:*", prefix: "/psubscribe/" },
    ];

    for (const testCase of cases) {
      fetchSpy.mockClear();
      capturedSignals.length = 0;

      const sub =
        testCase.mode === "subscribe"
          ? client.subscribe(testCase.input)
          : client.psubscribe(testCase.input);
      try {
        await vi.waitFor(() => {
          expect(fetchSpy).toHaveBeenCalledTimes(1);
        });

        const rawUrl = extractFetchUrl(fetchSpy.mock.calls[0]?.[0]);
        const parsedUrl = new URL(rawUrl);

        expect(parsedUrl.origin).toBe("https://mock.upstash.io");
        expect(parsedUrl.search).toBe("");
        expect(parsedUrl.hash).toBe("");
        expect(rawUrl).not.toContain("/../");
        expect(parsedUrl.pathname).toBe(`${testCase.prefix}${encodeURIComponent(testCase.input)}`);

        const remainder = parsedUrl.pathname.slice(testCase.prefix.length);
        expect(remainder.length).toBeGreaterThan(0);
        expect(remainder).not.toContain("/");

        const activeSignal = capturedSignals[0];
        expect(activeSignal).toBeDefined();
        expect(activeSignal?.aborted).toBe(false);

        await sub.unsubscribe();
        expect(activeSignal?.aborted).toBe(true);
      } finally {
        await sub.unsubscribe();
      }
    }
  });

  it("TC-UP-02: preserves prototype safety for __proto__ and constructor fields in hgetall results (GHSA-4mjg-j935-75w4 / eaf7774)", async () => {
    const { Redis: ActualRedis } =
      await vi.importActual<typeof import("@upstash/redis")>("@upstash/redis");
    const client = new ActualRedis({
      url: "https://mock.upstash.io",
      token: "mock-token",
      retry: false,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          result: [
            "__proto__",
            '{"polluted":true}',
            "constructor",
            '"custom-ctor"',
            "safe",
            '"ok"',
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const result = await client.hgetall<Record<string, unknown>>("user-hash");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const requestInit = fetchSpy.mock.calls[0]?.[1];
    expect(getHeaderCaseInsensitive(requestInit?.headers, "Upstash-Encoding")).toBeUndefined();

    expect(result).not.toBeNull();
    const proto = Object.getPrototypeOf(result);
    expect(proto === Object.prototype || proto === null).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(result, "__proto__")).toBe(true);
    expect(Object.getOwnPropertyDescriptor(result, "__proto__")?.value).toEqual({ polluted: true });
    expect(Object.prototype.hasOwnProperty.call(result, "constructor")).toBe(true);
    expect(Object.getOwnPropertyDescriptor(result, "constructor")?.value).toBe("custom-ctor");
    expect(result?.safe).toBe("ok");
    expect("polluted" in (result as object)).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("TC-UP-03: executes core autoPipeline (/pipeline) eval/setex/get UTF-8 JSON and direct scan under responseEncoding: false (commits 2254796 & d36776b)", async () => {
    const { Redis: ActualRedis } =
      await vi.importActual<typeof import("@upstash/redis")>("@upstash/redis");
    const client = new ActualRedis({
      url: "https://mock.upstash.io",
      token: "mock-token",
      retry: false,
    });

    const utf8Payload = [{ id: "1", title: "Xin chào tiếng Việt 🚀" }];
    const pipelineBatches: string[][] = [];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = extractFetchUrl(input);
      expect(getHeaderCaseInsensitive(init?.headers, "Upstash-Encoding")).toBeUndefined();

      const body = JSON.parse(String(init?.body ?? "[]")) as unknown;
      if (url === "https://mock.upstash.io/pipeline" && Array.isArray(body)) {
        const commands = body as Array<unknown[]>;
        pipelineBatches.push(commands.map((cmd) => String(cmd[0])));
        const results = commands.map((cmd) => {
          switch (cmd[0]) {
            case "eval":
              return { result: [1, 2, 1700000005000] };
            case "setex":
              return { result: "OK" };
            case "get":
              return { result: JSON.stringify(utf8Payload) };
            default:
              throw new Error(`Unexpected pipelined command: ${String(cmd[0])}`);
          }
        });
        return Promise.resolve(
          new Response(JSON.stringify(results), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        );
      }

      if (url === "https://mock.upstash.io" && Array.isArray(body) && body[0] === "scan") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              result: ["0", ["cache:gems:a@x.com", "cache:gems:b@x.com"]],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );
      }

      throw new Error(`Unexpected fetch call to ${url}: ${String(init?.body)}`);
    });

    const [evalRes, setexRes, getRes] = await Promise.all([
      client.eval<[number, number, number, string, number], [number, number, number]>(
        "return {1, 2, 1700000005000}",
        ["rl:user:a@b.com"],
        [1700000050000, 60000, 3, "m1", 65]
      ),
      client.setex("cache:conversations:u@x.com", 60, JSON.stringify(utf8Payload)),
      client.get<Array<{ id: string; title: string }>>("cache:conversations:u@x.com"),
    ]);

    // autoPipeline batches concurrent write commands (eval + setex) and routes read (get) through /pipeline
    expect(pipelineBatches).toContainEqual(["eval", "setex"]);
    expect(pipelineBatches).toContainEqual(["get"]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    expect(evalRes).toEqual([1, 2, 1700000005000]);
    expect(setexRes).toBe("OK");
    expect(getRes).toEqual(utf8Payload);

    const scanRes = await client.scan(0, { match: "cache:gems:*", count: 100 });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(extractFetchUrl(fetchSpy.mock.calls[2]?.[0])).toBe("https://mock.upstash.io");
    expect(scanRes).toEqual(["0", ["cache:gems:a@x.com", "cache:gems:b@x.com"]]);
  });
});
