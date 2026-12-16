/**
 * OpenAI Responses API support. Some gateway models (the Codex family, for one) are not
 * served on /chat/completions, only on /responses. These helpers turn the route's
 * chat-completions conversation into Responses input and read the Responses event stream.
 */

type ChatPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

export interface ChatTurn {
  role: "user" | "assistant" | "system" | "tool";
  content: string | ChatPart[] | unknown;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

/** Models seen to need the Responses API. Kept for the life of the server process. */
export const RESPONSES_ONLY = new Set<string>();
/** GPT models the gateway turned away on the Responses API: they stay on chat completions. */
export const CHAT_ONLY = new Set<string>();

/** Does this gateway error say the model only works on another endpoint? */
export function needsResponsesApi(status: number, body: string): boolean {
  return (
    status === 400 &&
    /not available on the chat_completions endpoint|use (the )?responses (api|endpoint)|use \/v1\/responses|(not supported|unsupported)[^"]*chat\/completions/i.test(
      body,
    )
  );
}

/** Chat tool definitions ({type, function:{...}}) in the flat Responses shape. */
export function toResponsesTools(
  tools: Array<{
    type: string;
    function: { name: string; description?: string; parameters?: unknown };
  }>,
) {
  return tools.map((t) => ({
    type: "function",
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters,
  }));
}

/** Splits a chat-completions conversation into Responses `instructions` and `input`. */
export function toResponsesInput(conversation: ChatTurn[]) {
  const instructions: string[] = [];
  const input: Array<Record<string, unknown>> = [];

  for (const turn of conversation) {
    if (turn.role === "system") {
      if (typeof turn.content === "string" && turn.content.trim())
        instructions.push(turn.content);
      continue;
    }
    if (turn.role === "tool") {
      input.push({
        type: "function_call_output",
        call_id: turn.tool_call_id,
        output: String(turn.content ?? ""),
      });
      continue;
    }
    if (turn.role === "assistant") {
      const text = typeof turn.content === "string" ? turn.content : "";
      if (text) input.push({ role: "assistant", content: text });
      for (const tc of turn.tool_calls ?? []) {
        input.push({
          type: "function_call",
          call_id: tc.id,
          name: tc.function.name,
          arguments: tc.function.arguments || "{}",
        });
      }
      continue;
    }
    // user
    const parts: Array<Record<string, unknown>> = [];
    if (typeof turn.content === "string") {
      parts.push({ type: "input_text", text: turn.content });
    } else if (Array.isArray(turn.content)) {
      for (const p of turn.content as ChatPart[]) {
        if (p.type === "text") parts.push({ type: "input_text", text: p.text });
        else if (p.type === "image_url")
          parts.push({ type: "input_image", image_url: p.image_url.url });
        else if (p.type === "file")
          parts.push({
            type: "input_file",
            filename: p.file.filename,
            file_data: p.file.file_data,
          });
      }
    }
    if (parts.length) input.push({ role: "user", content: parts });
  }

  return { instructions: instructions.join("\n\n"), input };
}

export interface ResponsesHandlers {
  onText: (delta: string) => void;
  onImage: (dataUrl: string) => void;
  onToolStart: (id: string, name: string) => void;
  onToolArgs: (id: string, delta: string) => void;
  /**
   * The gateway's own tools (web search, image generation, code interpreter) run on its
   * side; these report them so they show as agent activity.
   */
  onHostedStart?: (id: string, name: string) => void;
  onHostedArgs?: (id: string, delta: string) => void;
  onHostedEnd?: (id: string, result: string) => void;
}

export interface ResponsesResult {
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: string }>;
  /** Pages the reply cites (from web search). */
  sources: Array<{ url: string; title: string }>;
}

/** Built-in tool name in the request ↔ output item type ↔ name shown to the user. */
const HOSTED_ITEMS: Record<string, string> = {
  image_generation_call: "generate_image",
  web_search_call: "web_search",
  code_interpreter_call: "run_code",
  file_search_call: "file_search",
};

/** Is this a model from OpenAI's GPT/o-series family, which is best served by the Responses API? */
export function isOpenAIChatModel(id: string): boolean {
  const name = id.toLowerCase().split("/").pop() ?? "";
  if (
    /image|audio|realtime|tts|transcribe|whisper|embedding|dall-?e|moderation|search-preview/.test(
      name,
    )
  )
    return false;
  return (
    /^(gpt-|o\d|chatgpt|codex)/.test(name) ||
    id.toLowerCase().startsWith("openai/")
  );
}

/** The gateway's built-in tools, in the order they are dropped when one is refused. */
export const HOSTED_TOOLS = [
  "code_interpreter",
  "web_search",
  "image_generation",
] as const;
export type HostedTool = (typeof HOSTED_TOOLS)[number];

export function hostedToolSpec(tool: HostedTool) {
  if (tool === "code_interpreter")
    return { type: "code_interpreter", container: { type: "auto" } };
  return { type: tool };
}

/** Which built-in tool a gateway refusal names, if any. */
export function refusedHostedTool(
  body: string,
  offered: HostedTool[],
): HostedTool | "unknown" | null {
  if (!/tool|not supported|unsupported|invalid|unknown/i.test(body))
    return null;
  const lower = body.toLowerCase();
  const named = offered.find(
    (t) =>
      lower.includes(t) ||
      (t === "web_search" && /web[ _-]?search/.test(lower)) ||
      (t === "image_generation" && /image[ _-]?gen/.test(lower)) ||
      (t === "code_interpreter" &&
        /code[ _-]?interpreter|container/.test(lower)),
  );
  return named ?? (/tool/i.test(body) ? "unknown" : null);
}

/** Reads a streamed Responses API reply, calling the handlers as output arrives. */
export async function readResponsesStream(
  body: ReadableStream<Uint8Array>,
  on: ResponsesHandlers,
): Promise<ResponsesResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  // Keyed by the output item id; call_id is what a function_call_output must answer.
  const calls = new Map<
    string,
    { id: string; name: string; arguments: string; sawDelta: boolean }
  >();
  const seenImages = new Set<string>();
  const hosted = new Set<string>();
  const startHosted = (id: string, type: string) => {
    if (hosted.has(id)) return;
    hosted.add(id);
    on.onHostedStart?.(id, HOSTED_ITEMS[type] ?? type);
  };
  const sources = new Map<string, string>();
  const cite = (a: any) => {
    if (
      a?.type === "url_citation" &&
      typeof a.url === "string" &&
      !sources.has(a.url)
    ) {
      let title = typeof a.title === "string" ? a.title.trim() : "";
      if (!title) {
        try {
          title = new URL(a.url).hostname;
        } catch {
          title = a.url;
        }
      }
      sources.set(a.url, title);
    }
  };

  const image = (b64: unknown, format: unknown) => {
    if (typeof b64 !== "string" || !b64) return;
    const url = b64.startsWith("data:")
      ? b64
      : `data:image/${typeof format === "string" ? format : "png"};base64,${b64}`;
    if (seenImages.has(url)) return;
    seenImages.add(url);
    on.onImage(url);
  };

  const handle = (evt: Record<string, any>) => {
    switch (evt.type) {
      case "response.output_text.delta":
        if (typeof evt.delta === "string" && evt.delta) {
          text += evt.delta;
          on.onText(evt.delta);
        }
        break;
      case "response.output_item.added": {
        const item = evt.item ?? {};
        if (item.type === "function_call") {
          const call = {
            id: item.call_id || item.id,
            name: item.name || "",
            arguments: "",
            sawDelta: false,
          };
          calls.set(item.id ?? call.id, call);
          on.onToolStart(call.id, call.name);
        } else if (HOSTED_ITEMS[item.type]) {
          startHosted(item.id || item.type, item.type);
        }
        break;
      }
      case "response.output_text.annotation.added":
        cite(evt.annotation);
        break;
      case "response.code_interpreter_call_code.delta":
        if (typeof evt.delta === "string" && evt.item_id) {
          startHosted(evt.item_id, "code_interpreter_call");
          on.onHostedArgs?.(evt.item_id, evt.delta);
        }
        break;
      case "response.function_call_arguments.delta": {
        const call = calls.get(evt.item_id);
        if (call && typeof evt.delta === "string") {
          call.arguments += evt.delta;
          call.sawDelta = true;
          on.onToolArgs(call.id, evt.delta);
        }
        break;
      }
      case "response.output_item.done": {
        const item = evt.item ?? {};
        if (item.type === "function_call") {
          let call = calls.get(item.id);
          if (!call) {
            call = {
              id: item.call_id || item.id,
              name: item.name || "",
              arguments: "",
              sawDelta: false,
            };
            calls.set(item.id, call);
            on.onToolStart(call.id, call.name);
          }
          if (
            !call.sawDelta &&
            typeof item.arguments === "string" &&
            item.arguments
          ) {
            call.arguments = item.arguments;
            on.onToolArgs(call.id, item.arguments);
          }
        } else if (HOSTED_ITEMS[item.type]) {
          const id = item.id || item.type;
          const fresh = !hosted.has(id);
          startHosted(id, item.type);
          if (item.type === "image_generation_call") {
            image(item.result, item.output_format);
            on.onHostedEnd?.(
              id,
              typeof item.result === "string" && item.result
                ? "Image created"
                : "No image came back",
            );
          } else if (item.type === "web_search_call") {
            const action = item.action ?? {};
            const query =
              action.query ?? action.queries?.join(", ") ?? action.url ?? "";
            if (query)
              on.onHostedArgs?.(
                id,
                JSON.stringify(
                  action.type === "open_page" ? { open: query } : { query },
                ),
              );
            for (const src of action.sources ?? [])
              cite({ type: "url_citation", url: src.url, title: src.title });
            on.onHostedEnd?.(
              id,
              item.status === "failed" ? "Search failed" : "Searched the web",
            );
          } else if (item.type === "code_interpreter_call") {
            if (fresh && typeof item.code === "string")
              on.onHostedArgs?.(id, item.code);
            const logs: string[] = [];
            for (const out of item.outputs ?? []) {
              if (out?.type === "logs" && typeof out.logs === "string")
                logs.push(out.logs);
              else if (
                out?.type === "image" &&
                typeof out.url === "string" &&
                /^(data:|https?:)/.test(out.url)
              ) {
                if (out.url.startsWith("data:")) image(out.url, null);
                else logs.push(`Image: ${out.url}`);
              }
            }
            on.onHostedEnd?.(
              id,
              logs.join("\n").slice(0, 4000) ||
                (item.status === "failed" ? "The code failed" : "Code ran"),
            );
          } else {
            on.onHostedEnd?.(id, item.status ?? "done");
          }
        } else if (item.type === "message") {
          for (const c of item.content ?? []) {
            for (const a of c?.annotations ?? []) cite(a);
            // A gateway that sends the whole message at the end instead of deltas.
            if (
              !text &&
              c?.type === "output_text" &&
              typeof c.text === "string" &&
              c.text
            ) {
              text += c.text;
              on.onText(c.text);
            }
          }
        }
        break;
      }
      case "response.failed":
        throw new Error(
          evt.response?.error?.message ||
            "The model could not finish this reply.",
        );
      case "response.incomplete":
        if (!text && calls.size === 0) {
          throw new Error(
            `The reply stopped early (${evt.response?.incomplete_details?.reason ?? "incomplete"}).`,
          );
        }
        break;
      case "error":
        throw new Error(
          evt.message || evt.error?.message || "Neon AI Gateway error",
        );
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let evt: Record<string, any>;
      try {
        evt = JSON.parse(data);
      } catch {
        continue; // Ignore malformed chunks
      }
      handle(evt);
    }
  }

  return {
    text,
    toolCalls: [...calls.values()].map(({ id, name, arguments: a }) => ({
      id,
      name,
      arguments: a,
    })),
    sources: [...sources].map(([url, title]) => ({ url, title })),
  };
}

/** The text of a non-streamed Responses reply. */
export function responsesOutputText(data: any): string {
  if (typeof data?.output_text === "string") return data.output_text;
  let out = "";
  for (const item of data?.output ?? []) {
    for (const c of item?.content ?? []) {
      if (c?.type === "output_text" && typeof c.text === "string")
        out += c.text;
    }
  }
  return out;
}
