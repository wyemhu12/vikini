import { describe, it, expect } from "vitest";
import type { StudioImageRecord } from "./core/types";
import { buildEditLineageChain } from "./editThreadHelpers";

function makeImg(id: string, parentMessageId?: string): StudioImageRecord {
  return {
    id,
    url: `https://example.com/${id}.png`,
    prompt: `prompt-${id}`,
    parentMessageId,
  };
}

describe("editThreadHelpers (Feature 6B)", () => {
  it("builds root -> current lineage chain and discovers direct child branches", () => {
    const root = makeImg("m-0");
    const edit1 = makeImg("m-1", "m-0");
    const edit2 = makeImg("m-2", "m-1");
    const branchB = makeImg("m-2b", "m-1");
    // Reverse-chronological as returned by mapMessagesToGeneratedImages
    const images = [branchB, edit2, edit1, root];

    const onLeaf = buildEditLineageChain(images, "m-2");
    expect(
      onLeaf.chain.map((n) => ({ id: n.image.id, depth: n.depth, isCurrent: n.isCurrent }))
    ).toEqual([
      { id: "m-0", depth: 0, isCurrent: false },
      { id: "m-1", depth: 1, isCurrent: false },
      { id: "m-2", depth: 2, isCurrent: true },
    ]);
    expect(onLeaf.childBranches).toEqual([]);

    const onMid = buildEditLineageChain(images, "m-1");
    expect(onMid.chain.map((n) => n.image.id)).toEqual(["m-0", "m-1"]);
    expect(onMid.childBranches.map((b) => b.id)).toEqual(["m-2", "m-2b"]);
  });

  it("terminates cleanly on malformed cyclic parentMessageId references and unknown IDs", () => {
    const a = makeImg("cyc-a", "cyc-b");
    const b = makeImg("cyc-b", "cyc-a");

    const cyc = buildEditLineageChain([a, b], "cyc-a");
    expect(cyc.chain.map((n) => n.image.id)).toEqual(["cyc-b", "cyc-a"]);
    expect(cyc.chain).toHaveLength(2);

    const missing = buildEditLineageChain([a, b], "non-existent");
    expect(missing).toEqual({ chain: [], childBranches: [] });
  });
});
