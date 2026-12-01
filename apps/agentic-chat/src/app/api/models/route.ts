import { NextResponse } from "next/server";
import { NEON_AI_GATEWAY_MODELS } from "@/lib/models";

export const runtime = "nodejs";

export async function GET() {
  const apiKey =
    process.env.NEON_AI_GATEWAY_API_KEY ||
    process.env.NEON_AI_GATEWAY_TOKEN ||
    "";
  const rawBaseUrl = (
    process.env.NEON_AI_GATEWAY_BASE_URL ||
    "https://ai-gateway.neon.tech"
  ).replace(/\/+$/, "");

  const gatewayRoot = rawBaseUrl
    .replace(/\/openai\/v1\/responses$/, "")
    .replace(/\/v1\/chat\/completions$/, "")
    .replace(/\/openai\/v1$/, "")
    .replace(/\/v1$/, "");

  if (!apiKey) {
    return NextResponse.json({ models: NEON_AI_GATEWAY_MODELS, source: "static" });
  }

  try {
    const res = await fetch(`${gatewayRoot}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      next: { revalidate: 300 },
    });
    if (!res.ok) {
      return NextResponse.json({ models: NEON_AI_GATEWAY_MODELS, source: "static" });
    }
    const json = await res.json();
    const liveList = Array.isArray(json?.data) ? json.data : [];
    const staticMap = new Map(NEON_AI_GATEWAY_MODELS.map((m) => [m.id, m]));

    const merged = liveList
      .filter((m: { enabled?: boolean }) => m.enabled !== false)
      .map((m: {
        id: string;
        name?: string;
        owned_by?: string;
        context_length?: number;
        architecture?: { input_modalities?: string[] };
        pricing?: { prompt?: string; completion?: string };
      }) => {
        const existing = staticMap.get(m.id);
        if (existing) return existing;
        const promptPerM = m.pricing?.prompt
          ? `$${(parseFloat(m.pricing.prompt) * 1_000_000).toFixed(2)}`
          : "—";
        const compPerM = m.pricing?.completion
          ? `$${(parseFloat(m.pricing.completion) * 1_000_000).toFixed(2)}`
          : "—";
        return {
          id: m.id,
          name: m.name || m.id,
          lab: (m.owned_by || "OpenAI") as string,
          inputs: m.architecture?.input_modalities || ["text"],
          context: m.context_length ? `${Math.round(m.context_length / 1000)}K` : "128K",
          released: "2026",
          inputPrice: promptPerM,
          outputPrice: compPerM,
          openWeights: false,
        };
      });

    return NextResponse.json({
      models: merged.length > 0 ? merged : NEON_AI_GATEWAY_MODELS,
      source: merged.length > 0 ? "live" : "static",
    });
  } catch {
    return NextResponse.json({ models: NEON_AI_GATEWAY_MODELS, source: "static" });
  }
}
