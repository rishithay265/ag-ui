import { db } from "@/lib/db";
import { json, withUser } from "@/lib/api";

export const runtime = "nodejs";

/** The signed-in user's chats, newest first, without their messages. */
export async function GET() {
  return withUser(async (userId) => {
    const sql = await db();
    const rows = await sql`
      SELECT id, title, model_id, companion_id, system_prompt, updated_at
      FROM chat_sessions
      WHERE user_id = ${userId}
      ORDER BY updated_at DESC
      LIMIT 200`;
    return json({
      sessions: rows.map((r) => ({
        id: r.id,
        title: r.title,
        modelId: r.model_id,
        companionId: r.companion_id,
        systemPrompt: r.system_prompt,
        updatedAt: new Date(r.updated_at).getTime(),
      })),
    });
  });
}
