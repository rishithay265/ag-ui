import { db } from "@/lib/db";
import { clampText, json, withUser } from "@/lib/api";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** One chat with its messages. */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (userId) => {
    const sql = await db();
    const [session] = await sql`
      SELECT id, title, model_id, companion_id, system_prompt, updated_at
      FROM chat_sessions WHERE id = ${id} AND user_id = ${userId}`;
    if (!session) return json({ error: "Chat not found." }, 404);
    const messages = await sql`
      SELECT id, role, content, model, tool_calls, attachments, suggestions, created_at
      FROM chat_messages
      WHERE session_id = ${id} AND user_id = ${userId}
      ORDER BY created_at, id`;
    return json({
      session: {
        id: session.id,
        title: session.title,
        modelId: session.model_id,
        companionId: session.companion_id,
        systemPrompt: session.system_prompt,
        updatedAt: new Date(session.updated_at).getTime(),
        messages: messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          model: m.model ?? undefined,
          toolCalls: m.tool_calls ?? [],
          attachments: m.attachments ?? [],
          suggestions: m.suggestions ?? [],
          createdAt: new Date(m.created_at).getTime(),
        })),
      },
    });
  });
}

/** Rename a chat, or change its model or system prompt. */
export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return withUser(async (userId) => {
    const sql = await db();
    const title = typeof body.title === "string" ? clampText(body.title, 200) : null;
    const modelId = typeof body.modelId === "string" ? clampText(body.modelId, 120) : null;
    const systemPrompt =
      typeof body.systemPrompt === "string" ? clampText(body.systemPrompt, 20000) : null;
    const rows = await sql`
      UPDATE chat_sessions SET
        title = COALESCE(${title}, title),
        model_id = COALESCE(${modelId}, model_id),
        system_prompt = COALESCE(${systemPrompt}, system_prompt),
        updated_at = now()
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING id`;
    // A chat with no messages yet is not stored, so there is nothing to update.
    return json({ ok: true, stored: rows.length > 0 });
  });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  return withUser(async (userId) => {
    const sql = await db();
    await sql`DELETE FROM chat_sessions WHERE id = ${id} AND user_id = ${userId}`;
    return json({ ok: true });
  });
}
