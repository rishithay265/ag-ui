import { db } from "@/lib/db";
import { json, withUser } from "@/lib/api";

export const runtime = "nodejs";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(async (userId) => {
    const sql = await db();
    await sql`DELETE FROM chat_companions WHERE id = ${id} AND user_id = ${userId}`;
    return json({ ok: true });
  });
}
