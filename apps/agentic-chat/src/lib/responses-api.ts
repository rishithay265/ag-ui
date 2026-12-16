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
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
}

/** Models seen to need the Responses API. Kept for the life of the server process. */
export const RESPONSES_ONLY = new Set<string>();

/** Does this gateway error say the model only works on another endpoint? */
export function needsResponsesApi(status: number, body: string): boolean {
  return (
    status === 400 &&
    /not available on the chat_completions endpoint|use (the )?responses (api|endpoint)|use \/v1\/responses|(not supported|unsupported)[^"]*chat\/completions/i.test(body)
  );
}

/** Chat tool definitions ({type, function:{...}}) in the flat Responses shape. */
export function toResponsesTools(
  tools: Array<{ type: string; function: { name: string; description?: string; parameters?: unknown } }>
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
      if (typeof turn.content === "string" && turn.content.trim()) instructions.push(turn.content);
      continue;
    }
    if (turn.role === "tool") {
      input.push({ type: "function_call_output", call_id: turn.tool_call_id, output: String(turn.content ?? "") });
      continue;
    }
    if (turn.role === "assistant") {
      const text = typeof turn.content === "string" ? turn.content : "";
      if (text) input.push({ role: "assistant", content: text });
      for (const tc of turn.tool_calls ?? []) {
        input.push({ type: "function_call", call_id: tc.id, name: tc.function.name, arguments: tc.function.arguments || "{}" });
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
        else if (p.type === "image_url") parts.push({ type: "input_image", image_url: p.image_url.url });
        else if (p.type === "file") parts.push({ type: "input_file", filename: p.file.filename, file_data: p.file.file_data });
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
  /** The built-in image tool started or finished (shown as agent activity). */
  onImageStart?: (id: string) => void;
  onImageEnd?: (id: string, ok: boolean) => void;
}

export interface ResponsesResult {
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: string }>;
}

/** Reads a streamed Responses API reply, calling the handlers as output arrives. */
export async function readResponsesStream(body: ReadableStream<Uint8Array>, on: ResponsesHandlers): Promise<ResponsesResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  // Keyed by the output item id; call_id is what a function_call_output must answer.
  const calls = new Map<string, { id: string; name: string; arguments: string; sawDelta: boolean }>();
  const seenImages = new Set<string>();
  const imageCalls = new Set<string>();
  const startImage = (id: string) => {
    if (imageCalls.has(id)) return;
    imageCalls.add(id);
    on.onImageStart?.(id);
  };

  const image = (b64: unknown, format: unknown) => {
    if (typeof b64 !== "string" || !b64) return;
    const url = b64.startsWith("data:") ? b64 : `data:image/${typeof format === "string" ? format : "png"};base64,${b64}`;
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
          const call = { id: item.call_id || item.id, name: item.name || "", arguments: "", sawDelta: false };
          calls.set(item.id ?? call.id, call);
          on.onToolStart(call.id, call.name);
        } else if (item.type === "image_generation_call") {
          startImage(item.id || "img_call");
        }
        break;
      }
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
            call = { id: item.call_id || item.id, name: item.name || "", arguments: "", sawDelta: false };
            calls.set(item.id, call);
            on.onToolStart(call.id, call.name);
          }
          if (!call.sawDelta && typeof item.arguments === "string" && item.arguments) {
            call.arguments = item.arguments;
            on.onToolArgs(call.id, item.arguments);
          }
        } else if (item.type === "image_generation_call") {
          const id = item.id || "img_call";
          startImage(id);
          image(item.result, item.output_format);
          on.onImageEnd?.(id, typeof item.result === "string" && item.result.length > 0);
        } else if (item.type === "message" && !text) {
          // A gateway that sends the whole message at the end instead of deltas.
          for (const c of item.content ?? []) {
            if (c?.type === "output_text" && typeof c.text === "string" && c.text) {
              text += c.text;
              on.onText(c.text);
            }
          }
        }
        break;
      }
      case "response.failed":
        throw new Error(evt.response?.error?.message || "The model could not finish this reply.");
      case "response.incomplete":
        if (!text && calls.size === 0) {
          throw new Error(`The reply stopped early (${evt.response?.incomplete_details?.reason ?? "incomplete"}).`);
        }
        break;
      case "error":
        throw new Error(evt.message || evt.error?.message || "Neon AI Gateway error");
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

  return { text, toolCalls: [...calls.values()].map(({ id, name, arguments: a }) => ({ id, name, arguments: a })) };
}

/** The text of a non-streamed Responses reply. */
export function responsesOutputText(data: any): string {
  if (typeof data?.output_text === "string") return data.output_text;
  let out = "";
  for (const item of data?.output ?? []) {
    for (const c of item?.content ?? []) {
      if (c?.type === "output_text" && typeof c.text === "string") out += c.text;
    }
  }
  return out;
}
