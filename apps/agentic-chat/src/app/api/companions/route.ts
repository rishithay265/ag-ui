import { db } from "@/lib/db";
import { clampText, json, withUser } from "@/lib/api";
import { rowToCompanion } from "@/lib/companion-row";

export const runtime = "nodejs";

const MAX_KNOWLEDGE_BYTES = 1_500_000;

/** The companions this user created. Built-in ones ship with the app. */
export async function GET() {
  return withUser(async (userId) => {
    const sql = await db();
    const rows = await sql`
      SELECT * FROM chat_companions WHERE user_id = ${userId} ORDER BY created_at`;
    return json({ companions: rows.map(rowToCompanion) });
  });
}

/** Create or update one of the user's companions. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return withUser(async (userId) => {
    const id = clampText(body.id, 120);
    const name = clampText(body.name, 120).trim();
    if (!id || !name) return json({ error: "A companion needs an id and a name." }, 400);

    const knowledgeBase = JSON.stringify(Array.isArray(body.knowledgeBase) ? body.knowledgeBase : []);
    if (knowledgeBase.length > MAX_KNOWLEDGE_BYTES) {
      return json({ error: "The knowledge base is over 1.5 MB. Remove a file and save again." }, 413);
    }
    const starterPrompts = JSON.stringify(
      Array.isArray(body.starterPrompts) ? body.starterPrompts.slice(0, 6) : []
    );

    const sql = await db();
    const rows = await sql`
      INSERT INTO chat_companions
        (id, user_id, name, emoji, description, system_prompt, preferred_model_id, knowledge_base, starter_prompts)
      VALUES (
        ${id}, ${userId}, ${name}, ${clampText(body.emoji, 16)}, ${clampText(body.description, 500)},
        ${clampText(body.systemPrompt, 20000)}, ${clampText(body.preferredModelId, 120)},
        ${knowledgeBase}::jsonb, ${starterPrompts}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        emoji = EXCLUDED.emoji,
        description = EXCLUDED.description,
        system_prompt = EXCLUDED.system_prompt,
        preferred_model_id = EXCLUDED.preferred_model_id,
        knowledge_base = EXCLUDED.knowledge_base,
        starter_prompts = EXCLUDED.starter_prompts,
        updated_at = now()
      WHERE chat_companions.user_id = ${userId}
      RETURNING *`;
    if (rows.length === 0) return json({ error: "That companion belongs to another account." }, 403);
    return json({ companion: rowToCompanion(rows[0]) });
  });
}
