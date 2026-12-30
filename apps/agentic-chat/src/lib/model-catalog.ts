import { NEON_AI_GATEWAY_MODELS } from "./models";

/** A model the picker can offer, from the gateway's own list or the built-in one. */
export interface CatalogModel {
  id: string;
  name: string;
  provider: string;
  /** Context window in tokens, when known. */
  context?: number;
  inputs: string[];
  outputs: string[];
}

const IMAGE_OUTPUT =
  /image|banana|imagen|dall-?e|flux|seedream|recraft|ideogram|stable-?diffusion|sdxl|midjourney|hidream/i;

export function parseContext(value: unknown): number | undefined {
  if (typeof value === "number" && value > 0) return value;
  if (typeof value !== "string") return undefined;
  const n = parseFloat(value);
  if (!n) return undefined;
  return Math.round(
    n * (/m/i.test(value) ? 1_000_000 : /k/i.test(value) ? 1_000 : 1),
  );
}

const PROVIDERS: [RegExp, string][] = [
  [/^(gpt|o\d|chatgpt|dall|openai|sora)/i, "OpenAI"],
  [/claude|anthropic/i, "Anthropic"],
  [/gemini|gemma|imagen|banana|google/i, "Google"],
  [/grok|xai/i, "xAI"],
  [/deepseek/i, "DeepSeek"],
  [/kimi|moonshot/i, "Moonshot AI"],
  [/qwen|alibaba/i, "Alibaba"],
  [/llama|meta/i, "Meta"],
  [/mistral|codestral|pixtral|magistral/i, "Mistral"],
  [/flux|black-?forest/i, "Black Forest Labs"],
  [/jev|typesafe/i, "TypeSafe AI"],
  [/^(cohere\/)?(command|c4ai|aya)|cohere/i, "Cohere"],
];

export function providerOf(id: string, ownedBy?: string): string {
  const slash = id.includes("/") ? id.split("/")[0] : "";
  for (const [re, name] of PROVIDERS)
    if (re.test(id) || (ownedBy && re.test(ownedBy))) return name;
  const raw = slash || ownedBy || "Other";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** "gemini-nano-banana-2-1" → "Gemini Nano Banana 2.1" */
export function prettyName(id: string): string {
  const tail = id.split("/").pop() ?? id;
  return tail
    .replace(/(\d)-(\d)/g, "$1.$2")
    .split(/[-_]/)
    .map((w) =>
      /^(gpt|ai|xl|vl|sd)$/i.test(w)
        ? w.toUpperCase()
        : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join(" ");
}

export function isImageModel(
  model: Pick<CatalogModel, "id" | "name" | "outputs"> | undefined | null,
): boolean {
  if (!model) return false;
  return (
    model.outputs.includes("image") ||
    IMAGE_OUTPUT.test(model.id) ||
    IMAGE_OUTPUT.test(model.name)
  );
}

export const BUILT_IN_CATALOG: CatalogModel[] = NEON_AI_GATEWAY_MODELS.map(
  (m) => ({
    id: m.id,
    name: m.name,
    provider: m.lab,
    context: parseContext(m.context),
    inputs: m.inputs,
    outputs: IMAGE_OUTPUT.test(m.id) ? ["text", "image"] : ["text"],
  }),
);

export function findModel(
  list: CatalogModel[],
  id: string | undefined,
): CatalogModel | undefined {
  return (
    list.find((m) => m.id === id) ?? BUILT_IN_CATALOG.find((m) => m.id === id)
  );
}
