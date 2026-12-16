/**
 * Client-side conversation actions for detaching active Gem or Persona.
 */

async function patchConversationField(
  conversationId: string,
  payload: { gemId: null } | { personaId: null }
): Promise<void> {
  const id = conversationId.trim();
  if (!id) {
    throw new Error("Missing conversationId");
  }

  const res = await fetch("/api/conversations", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...payload }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

/** Detach the active Gem from a conversation via PATCH /api/conversations. */
export async function clearConversationGem(conversationId: string): Promise<void> {
  await patchConversationField(conversationId, { gemId: null });
}

/** Detach the active Persona from a conversation via PATCH /api/conversations. */
export async function clearConversationPersona(conversationId: string): Promise<void> {
  await patchConversationField(conversationId, { personaId: null });
}
