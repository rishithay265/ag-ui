import type { CatalogModel } from "./model-catalog";

/**
 * Providers called directly with their own key instead of through the Neon AI Gateway.
 * Each speaks the OpenAI chat-completions format; `extra` goes into every request body.
 */
interface DirectProvider {
  name: string;
  matches: RegExp;
  keyEnv: string;
  baseUrl: string;
  /** Sent with each reply request. */
  extra: Record<string, unknown>;
  /** Sent with the short follow-up-suggestions request. */
  quickExtra: Record<string, unknown>;
  models: CatalogModel[];
}

const PROVIDERS: DirectProvider[] = [
  {
    name: "Cohere",
    matches: /^(cohere\/)?(command|c4ai|aya)/i,
    keyEnv: "COHERE_API_KEY",
    // Cohere's OpenAI-compatible endpoint. reasoning_effort "high" turns thinking on,
    // "none" turns it off (the only two values it takes).
    baseUrl: process.env.COHERE_BASE_URL?.trim() || "https://api.cohere.ai/compatibility/v1",
    extra: { reasoning_effort: "high", temperature: 0.6 },
    quickExtra: { reasoning_effort: "none" },
    models: [
      {
        id: "command-a-plus-05-2026",
        name: "Command A Plus",
        provider: "Cohere",
        context: 256_000,
        inputs: ["text", "image"],
        outputs: ["text"],
      },
    ],
  },
];

/** The direct provider for this model, when its key is set on the server. */
export function directProviderFor(model: string) {
  const p = PROVIDERS.find((x) => x.matches.test(model));
  const apiKey = p ? process.env[p.keyEnv]?.trim() : "";
  if (!p || !apiKey) return null;
  return {
    name: p.name,
    apiKey,
    baseUrl: p.baseUrl,
    extra: p.extra,
    quickExtra: p.quickExtra,
  };
}

/** Models from every direct provider whose key is set. */
export function directModels(): CatalogModel[] {
  return PROVIDERS.filter((p) => process.env[p.keyEnv]?.trim()).flatMap(
    (p) => p.models,
  );
}
