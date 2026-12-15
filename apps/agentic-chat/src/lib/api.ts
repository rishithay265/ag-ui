import { getUserId } from "@/lib/auth/server";
import { DatabaseNotConfiguredError } from "@/lib/db";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

/**
 * Runs a data route for the signed-in user: 401 when signed out, 503 when the
 * database is not configured, 500 with a plain message for anything else.
 */
export async function withUser(handler: (userId: string) => Promise<Response>): Promise<Response> {
  const userId = await getUserId();
  if (!userId) return json({ error: "Sign in to continue." }, 401);
  try {
    return await handler(userId);
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return json({ error: err.message, code: "database_not_configured" }, 503);
    }
    console.error(err);
    return json({ error: "The database request failed." }, 500);
  }
}

export function clampText(value: unknown, max: number, fallback = ""): string {
  return typeof value === "string" ? value.slice(0, max) : fallback;
}
