import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import path from "node:path";

let client: NeonQueryFunction<false, false> | null = null;
let schemaReady: Promise<void> | null = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add your Neon connection string to .env.local.");
  }
}

async function applySchema(sql: NeonQueryFunction<false, false>) {
  const file = readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");
  const statements = file
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await sql.query(statement);
  }
}

/** A query function for the Neon database, with the chat tables in place. */
export async function db(): Promise<NeonQueryFunction<false, false>> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseNotConfiguredError();
  if (!client) client = neon(url);
  if (!schemaReady) {
    schemaReady = applySchema(client).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
  return client;
}
