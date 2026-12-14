import type { StudioImageRecord } from "./core/types";

export interface EditThreadNode {
  image: StudioImageRecord;
  depth: number;
  isCurrent: boolean;
}

export interface EditLineageResult {
  chain: EditThreadNode[];
  childBranches: StudioImageRecord[];
}

/**
 * Builds a cycle-safe ancestor-to-current lineage chain for an active studio image
 * along with its direct child branches.
 */
export function buildEditLineageChain(
  images: readonly StudioImageRecord[],
  activeImageId: string | undefined
): EditLineageResult {
  if (!activeImageId || images.length === 0) {
    return { chain: [], childBranches: [] };
  }

  const byId = new Map<string, StudioImageRecord>();
  for (const img of images) {
    if (img.id && !byId.has(img.id)) {
      byId.set(img.id, img);
    }
  }

  const active = byId.get(activeImageId);
  if (!active || !active.id) {
    return { chain: [], childBranches: [] };
  }

  const reversedChain: StudioImageRecord[] = [];
  const visited = new Set<string>();
  let cursor: StudioImageRecord | undefined = active;

  while (cursor?.id && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    reversedChain.push(cursor);
    cursor = cursor.parentMessageId ? byId.get(cursor.parentMessageId) : undefined;
  }

  const ordered = reversedChain.reverse();
  const chain: EditThreadNode[] = ordered.map((image, depth) => ({
    image,
    depth,
    isCurrent: image.id === active.id,
  }));

  const childBranches = images
    .filter((img) => img.parentMessageId === active.id && img.id !== active.id)
    .reverse();

  return { chain, childBranches };
}
