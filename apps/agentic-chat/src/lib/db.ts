import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { SCHEMA } from "./schema";

let client: NeonQueryFunction<false, false> | null = null;
let schemaReady: Promise<void> | null = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add your Neon connection string to .env.local.");
  }
}

async function applySchema(sql: NeonQueryFunction<false, false>) {
  for (const statement of SCHEMA) {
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
