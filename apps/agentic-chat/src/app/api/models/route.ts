import { getUserId } from "@/lib/auth/server";
import { resolveGateway } from "@/lib/gateway";
import { directModels } from "@/lib/providers";
import {
  BUILT_IN_CATALOG,
  parseContext,
  prettyName,
  providerOf,
  type CatalogModel,
} from "@/lib/model-catalog";

export const runtime = "nodejs";

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; models: CatalogModel[] }>();

function modalities(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string")
    return value
      .split(/[+,\s]|->/)
      .map((s) => s.trim())
      .filter(Boolean);
  return undefined;
}

function toCatalog(row: Record<string, unknown>): CatalogModel | null {
  const id = typeof row.id === "string" ? row.id : "";
  if (!id) return null;
  const known = BUILT_IN_CATALOG.find((m) => m.id === id);
  const arch = (row.architecture ?? {}) as Record<string, unknown>;
  const inputs = modalities(arch.input_modalities) ??
    modalities(row.input_modalities) ??
    known?.inputs ?? ["text", "image"];
  const outputs = modalities(arch.output_modalities) ??
    modalities(row.output_modalities) ??
    known?.outputs ?? ["text"];
  return {
    id,
    name:
      typeof row.name === "string" && row.name
        ? row.name.replace(/^[^:]+:\s*/, "")
        : (known?.name ?? prettyName(id)),
    provider:
      known?.provider ??
      providerOf(
        id,
        typeof row.owned_by === "string" ? row.owned_by : undefined,
      ),
    context:
      parseContext(row.context_length) ??
      parseContext(row.context_window) ??
      parseContext(
        (row.top_provider as Record<string, unknown> | undefined)
          ?.context_length,
      ) ??
      known?.context,
    inputs,
    outputs,
  };
}

/** Every model the configured gateway offers, or the built-in list when it cannot be reached. */
export async function GET(req: Request) {
  if (!(await getUserId()))
    return Response.json({ error: "Sign in to continue." }, { status: 401 });

  // Models from providers called with their own server key are listed whatever the gateway says.
  const withDirect = (list: CatalogModel[]) => {
    const extra = directModels().filter(
      (m) => !list.some((x) => x.id === m.id),
    );
    return [...list, ...extra].sort(
      (a, b) =>
        a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name),
    );
  };
  const { apiKey, baseUrl } = resolveGateway(
    req.headers.get("x-gateway-key"),
    req.headers.get("x-gateway-base"),
  );
  if (!apiKey || !baseUrl) {
    return Response.json({
      source: "built-in",
      reason: "No gateway key is configured.",
      models: withDirect(BUILT_IN_CATALOG),
    });
  }

  const key = `${baseUrl}|${apiKey.slice(-6)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL)
    return Response.json({ source: "gateway", models: withDirect(hit.models) });

  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`The gateway answered ${res.status}.`);
    const body = (await res.json()) as
      | { data?: unknown[]; models?: unknown[] }
      | unknown[];
    const rows = Array.isArray(body) ? body : (body.data ?? body.models ?? []);
    const models = rows
      .map((row) =>
        row && typeof row === "object"
          ? toCatalog(row as Record<string, unknown>)
          : null,
      )
      .filter((m): m is CatalogModel => Boolean(m))
      .filter((m) => !/embed|whisper|tts|moderation|rerank/i.test(m.id))
      .sort(
        (a, b) =>
          a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name),
      );
    if (models.length === 0)
      throw new Error("The gateway listed no chat models.");
    cache.set(key, { at: Date.now(), models });
    return Response.json({ source: "gateway", models: withDirect(models) });
  } catch (err) {
    return Response.json({
      source: "built-in",
      reason:
        err instanceof Error
          ? err.message
          : "The gateway could not be reached.",
      models: withDirect(BUILT_IN_CATALOG),
    });
  }
}
