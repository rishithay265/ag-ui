/**
 * Which gateway a request goes to. A key typed in the browser may choose its own
 * address; the server's own key is only ever sent to the server's own address.
 */
export function resolveGateway(clientKey?: string | null, clientBase?: string | null) {
  const ownKey = clientKey?.trim() || "";
  const apiKey = ownKey || process.env.NEON_AI_GATEWAY_API_KEY?.trim() || "";
  const raw = ((ownKey && clientBase?.trim()) || process.env.NEON_AI_GATEWAY_BASE_URL?.trim() || "").replace(/\/+$/, "");
  // Neon gives the gateway address without a path; the OpenAI-style routes live under /v1.
  const baseUrl = raw && !/\/v\d+$/.test(raw) ? `${raw}/v1` : raw;
  return { apiKey, baseUrl };
}
