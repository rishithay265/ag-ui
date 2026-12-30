import { NextRequest } from "next/server";
import { getUserId } from "@/lib/auth/server";
import { db, DatabaseNotConfiguredError } from "@/lib/db";
import {
  MAX_BINARY_CHARS,
  isBinary,
  sanitizeAttachments,
  toModelContent,
} from "@/lib/attachments";
import { resolveGateway } from "@/lib/gateway";
import { directModels, directProviderFor } from "@/lib/providers";
import {
  CHAT_ONLY,
  HOSTED_TOOLS,
  type HostedTool,
  hostedToolSpec,
  isOpenAIChatModel,
  refusedHostedTool,
  RESPONSES_ONLY,
  needsResponsesApi,
  readResponsesStream,
  responsesOutputText,
  toResponsesInput,
  toResponsesTools,
} from "@/lib/responses-api";
import {
  BUILT_IN_CATALOG,
  isImageModel,
  prettyName,
} from "@/lib/model-catalog";
import type { Attachment } from "@/lib/types";

export const runtime = "nodejs";

interface KnowledgeItem {
  id: string;
  name: string;
  type: string;
  content: string;
}

interface IncomingMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | ReturnType<typeof toModelContent>;
  attachments?: Attachment[];
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

/** Image data in any of the shapes OpenAI-compatible gateways use for image-output models. */
function imageUrlOf(part: unknown): string | null {
  if (!part || typeof part !== "object") return null;
  const p = part as Record<string, unknown>;
  const nested = (p.image_url ??
    p.image ??
    p.inline_data ??
    p.inlineData ??
    p.source) as Record<string, unknown> | string | undefined;
  const fromData = (o: Record<string, unknown>) => {
    const data = o.data ?? o.b64_json;
    const mime = o.mime_type ?? o.mimeType ?? o.media_type ?? "image/png";
    return typeof data === "string" && data.length > 100
      ? `data:${String(mime)};base64,${data}`
      : null;
  };
  if (typeof nested === "string")
    return /^(data:image\/|https:\/\/)/.test(nested) ? nested : null;
  if (nested && typeof nested === "object") {
    if (typeof nested.url === "string") return nested.url;
    return fromData(nested);
  }
  if (typeof p.url === "string" && /^(data:image\/|https:\/\/)/.test(p.url))
    return p.url;
  return fromData(p);
}

const KNOWN_DELTA_KEYS = new Set([
  "role",
  "content",
  "images",
  "tool_calls",
  "refusal",
  "reasoning",
  "reasoning_content",
]);
const loggedKeys = new Set<string>();

/** Text and images carried by one streamed delta (or a final message). */
function readDelta(delta: Record<string, unknown>): {
  text: string;
  images: string[];
} {
  let text = "";
  const images: string[] = [];
  const content = delta.content;
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    for (const part of content) {
      if (typeof part === "string") text += part;
      else if (part && typeof part.text === "string") text += part.text;
      else {
        const url = imageUrlOf(part);
        if (url) images.push(url);
      }
    }
  }
  if (Array.isArray(delta.images)) {
    for (const part of delta.images) {
      const url =
        typeof part === "string" ? imageUrlOf({ url: part }) : imageUrlOf(part);
      if (url) images.push(url);
    }
  }
  return { text, images };
}

const AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "search_knowledge_base",
      description:
        "Search the active Companion's uploaded knowledge base, documents, and datasets for relevant information.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "The search query or keywords to look up in the knowledge base.",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate",
      description:
        "Evaluate a mathematical expression accurately (e.g., '(15850 - 12400) / 12400 * 100').",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description:
              "A valid arithmetic expression using numbers and +, -, *, /, (, ), %.",
          },
        },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_current_datetime",
      description: "Get the current UTC date and time.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
];

function executeTool(
  name: string,
  argsJson: string,
  knowledgeBase: KnowledgeItem[],
): string {
  try {
    const args = argsJson ? JSON.parse(argsJson) : {};
    if (name === "search_knowledge_base") {
      const query = String(args.query || "").toLowerCase();
      if (!knowledgeBase || knowledgeBase.length === 0) {
        return JSON.stringify({
          found: false,
          message:
            "No knowledge base items or datasets are attached to this Companion.",
        });
      }
      const terms = query.split(/\s+/).filter(Boolean);
      const matches = knowledgeBase
        .map((item) => {
          const text = `${item.name}\n${item.content}`.toLowerCase();
          const score = terms.reduce(
            (acc, t) => acc + (text.includes(t) ? 1 : 0),
            0,
          );
          return { item, score };
        })
        .filter((m) => m.score > 0 || terms.length === 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((m) => ({
          name: m.item.name,
          type: m.item.type,
          excerpt: m.item.content.slice(0, 1500),
        }));

      return JSON.stringify({
        found: matches.length > 0,
        results:
          matches.length > 0
            ? matches
            : knowledgeBase.slice(0, 2).map((k) => ({
                name: k.name,
                excerpt: k.content.slice(0, 800),
              })),
      });
    }

    if (name === "calculate") {
      const expr = String(args.expression || "");
      if (!/^[0-9+\-*/().%\s]+$/.test(expr)) {
        return JSON.stringify({ error: "Invalid characters in expression." });
      }
      const result = Function(`"use strict"; return (${expr});`)();
      return JSON.stringify({ expression: expr, result });
    }

    if (name === "get_current_datetime") {
      return JSON.stringify({ utc: new Date().toISOString() });
    }

    return JSON.stringify({ error: `Unknown tool: ${name}` });
  } catch (err) {
    return JSON.stringify({
      error: err instanceof Error ? err.message : "Tool execution failed",
    });
  }
}

function encodeSSE(event: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

interface StoredToolCall {
  id: string;
  name: string;
  args: string;
  result?: string;
  status: "running" | "completed" | "error";
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) {
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  }

  const body = await req.json();
  const {
    messages = [],
    model = "claude-sonnet-5-5",
    systemPrompt = "",
    knowledgeBase = [],
    apiKey: clientApiKey = "",
    baseUrl: clientBaseUrl = "",
    demoMode = false,
    session,
    userMessageId,
    assistantMessageId,
    replaceFromMessageId,
  } = body as {
    messages: IncomingMessage[];
    model: string;
    systemPrompt: string;
    knowledgeBase: KnowledgeItem[];
    apiKey?: string;
    baseUrl?: string;
    demoMode?: boolean;
    session?: { id: string; title: string; companionId: string | null };
    userMessageId?: string;
    assistantMessageId?: string;
    /** An edited or retried user message: it and everything after it are replaced by this run. */
    replaceFromMessageId?: string;
  };

  // Attachments arrive on user messages. Keep well-formed ones, within the size budget.
  let binaryChars = 0;
  const cleaned = messages.map((m) => {
    const text = typeof m.content === "string" ? m.content : "";
    const attachments =
      m.role === "user" ? sanitizeAttachments(m.attachments) : [];
    binaryChars += attachments
      .filter(isBinary)
      .reduce((sum, a) => sum + a.data.length, 0);
    return { ...m, content: text, attachments };
  });
  if (binaryChars > MAX_BINARY_CHARS) {
    return Response.json(
      { error: "The attached files are too large to send together." },
      { status: 413 },
    );
  }
  const lastUserMessage = [...cleaned].reverse().find((m) => m.role === "user");

  // Store the chat and the user's message before the run starts, under this user.
  let sql: Awaited<ReturnType<typeof db>> | null = null;
  let storageNotice: string | null = null;
  if (session?.id && userMessageId && assistantMessageId) {
    try {
      sql = await db();
      const owned = await sql`
        INSERT INTO chat_sessions (id, user_id, title, model_id, companion_id, system_prompt)
        VALUES (${session.id}, ${userId}, ${String(session.title || "New chat").slice(0, 200)}, ${model},
                ${session.companionId ?? null}, ${systemPrompt})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title, model_id = EXCLUDED.model_id,
          system_prompt = EXCLUDED.system_prompt, updated_at = now()
        WHERE chat_sessions.user_id = ${userId}
        RETURNING id`;
      if (owned.length === 0) {
        return Response.json(
          { error: "That chat belongs to another account." },
          { status: 403 },
        );
      }
      if (replaceFromMessageId) {
        await sql`
          DELETE FROM chat_messages
          WHERE session_id = ${session.id} AND user_id = ${userId}
            AND created_at >= (
              SELECT created_at FROM chat_messages
              WHERE id = ${replaceFromMessageId} AND session_id = ${session.id} AND user_id = ${userId})`;
      }
      await sql`
        INSERT INTO chat_messages (id, session_id, user_id, role, content, attachments)
        VALUES (${userMessageId}, ${session.id}, ${userId}, 'user', ${lastUserMessage?.content ?? ""},
                ${JSON.stringify(lastUserMessage?.attachments ?? [])}::jsonb)
        ON CONFLICT (id) DO NOTHING`;
    } catch (err) {
      sql = null;
      storageNotice =
        err instanceof DatabaseNotConfiguredError
          ? "This chat is not being saved: DATABASE_URL is not set."
          : "This chat is not being saved: the database request failed.";
      if (!(err instanceof DatabaseNotConfiguredError)) console.error(err);
    }
  }

  const gateway = resolveGateway(clientApiKey, clientBaseUrl);
  // Some providers (Cohere) are called directly with the server's own key for them.
  const direct = directProviderFor(String(model ?? ""));
  const apiKey = direct?.apiKey ?? gateway.apiKey;
  const baseUrl = direct?.baseUrl ?? gateway.baseUrl;
  const responsesUrl = direct ? "" : gateway.responsesUrl;

  const runId = `run_${Date.now()}`;
  const threadId = session?.id ?? `thread_${Date.now()}`;

  const stream = new ReadableStream({
    async start(controller) {
      // Everything sent to the client passes through emit, so the stored
      // assistant message is assembled from the same events.
      let replyText = "";
      const toolCalls: StoredToolCall[] = [];
      let suggestions: string[] = [];
      /** Images the model produced in this run. */
      const images: Attachment[] = [];
      let clientGone = false;

      const emit = (event: Record<string, unknown>) => {
        if (
          event.type === "TEXT_MESSAGE_CONTENT" &&
          typeof event.delta === "string"
        ) {
          replyText += event.delta;
        } else if (event.type === "TOOL_CALL_START") {
          toolCalls.push({
            id: String(event.toolCallId),
            name: String(event.toolCallName),
            args: "",
            status: "running",
          });
        } else if (event.type === "TOOL_CALL_ARGS") {
          const tc = toolCalls.find((t) => t.id === event.toolCallId);
          if (tc) tc.args += String(event.delta ?? "");
        } else if (event.type === "TOOL_CALL_RESULT") {
          const tc = toolCalls.find((t) => t.id === event.toolCallId);
          if (tc) {
            tc.result = String(event.content ?? "");
            tc.status = "completed";
          }
        } else if (
          event.type === "CUSTOM" &&
          event.name === "suggestions" &&
          Array.isArray(event.value)
        ) {
          suggestions = event.value as string[];
        } else if (event.type === "RUN_ERROR") {
          replyText += `\n\n> **Error:** ${String(event.message ?? "Unknown error")}`;
        }
        if (clientGone) return;
        try {
          controller.enqueue(encodeSSE({ ...event, timestamp: Date.now() }));
        } catch {
          // The reader stopped (the Stop button, a closed tab): keep what arrived.
          clientGone = true;
        }
      };

      const finish = async () => {
        if (
          sql &&
          session?.id &&
          assistantMessageId &&
          (replyText || toolCalls.length > 0 || images.length > 0)
        ) {
          try {
            await sql`
              INSERT INTO chat_messages (id, session_id, user_id, role, content, model, tool_calls, suggestions, attachments)
              VALUES (${assistantMessageId}, ${session.id}, ${userId}, 'assistant', ${replyText}, ${model},
                      ${JSON.stringify(toolCalls)}::jsonb, ${JSON.stringify(suggestions)}::jsonb,
                      ${JSON.stringify(images)}::jsonb)
              ON CONFLICT (id) DO NOTHING`;
            await sql`UPDATE chat_sessions SET updated_at = now() WHERE id = ${session.id} AND user_id = ${userId}`;
          } catch (err) {
            console.error(err);
          }
        }
        if (!clientGone) {
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        }
      };

      try {
        emit({ type: "RUN_STARTED", threadId, runId, model });
        if (storageNotice)
          emit({
            type: "CUSTOM",
            name: "storage_notice",
            value: storageNotice,
          });

        // If Demo Mode is enabled or no API key is configured
        if (demoMode || !apiKey) {
          const lastUserMsg = lastUserMessage?.content || "";
          const attached = lastUserMessage?.attachments ?? [];
          const msgId = `msg_${Date.now()}`;

          if (!demoMode && !apiKey) {
            emit({
              type: "TEXT_MESSAGE_START",
              messageId: msgId,
              role: "assistant",
            });
            const notice =
              `### Neon AI Gateway API Key Required\n\n` +
              `To converse with **${model}** via Neon AI Gateway, add your API key in **Settings** (bottom-left) or set \`NEON_AI_GATEWAY_API_KEY\` in \`.env.local\`.\n\n` +
              `> **Tip:** You can also enable **Demo Agent Mode** in Settings to test AG-UI streaming, tool calls, and Companion knowledge bases immediately.`;
            emit({
              type: "TEXT_MESSAGE_CONTENT",
              messageId: msgId,
              delta: notice,
            });
            emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
            emit({ type: "RUN_FINISHED", threadId, runId });
            await finish();
            return;
          }

          // Demo Mode: simulate a realistic AG-UI agentic run with tool calls
          const shouldSearchKB = knowledgeBase.length > 0;
          const shouldCalc =
            /\d+\s*[\+\-\*\/]\s*\d+|calculate|growth|percent/i.test(
              lastUserMsg,
            );

          if (shouldSearchKB) {
            const tcId = `tc_${Date.now()}_kb`;
            const args = JSON.stringify({ query: lastUserMsg.slice(0, 60) });
            emit({
              type: "TOOL_CALL_START",
              toolCallId: tcId,
              toolCallName: "search_knowledge_base",
              parentMessageId: msgId,
            });
            emit({ type: "TOOL_CALL_ARGS", toolCallId: tcId, delta: args });
            emit({ type: "TOOL_CALL_END", toolCallId: tcId });
            const result = executeTool(
              "search_knowledge_base",
              args,
              knowledgeBase,
            );
            emit({
              type: "TOOL_CALL_RESULT",
              toolCallId: tcId,
              content: result,
            });
          }

          if (shouldCalc) {
            const tcId = `tc_${Date.now()}_calc`;
            const args = JSON.stringify({
              expression: "(15850 - 12400) / 12400 * 100",
            });
            emit({
              type: "TOOL_CALL_START",
              toolCallId: tcId,
              toolCallName: "calculate",
              parentMessageId: msgId,
            });
            emit({ type: "TOOL_CALL_ARGS", toolCallId: tcId, delta: args });
            emit({ type: "TOOL_CALL_END", toolCallId: tcId });
            const result = executeTool("calculate", args, knowledgeBase);
            emit({
              type: "TOOL_CALL_RESULT",
              toolCallId: tcId,
              content: result,
            });
          }

          emit({
            type: "TEXT_MESSAGE_START",
            messageId: msgId,
            role: "assistant",
          });
          const demoReply =
            `**[Demo Agent Mode · ${model}]**\n\n` +
            (lastUserMsg
              ? `I received your message: "${lastUserMsg}".\n\n`
              : "") +
            (attached.length
              ? `I received ${attached.length} attachment(s): ${attached.map((a) => `\`${a.name}\``).join(", ")}. The demo agent does not read file contents; a live model does.\n\n`
              : "") +
            (shouldSearchKB
              ? `I searched your Companion's **${knowledgeBase.length} knowledge base item(s)** using the \`search_knowledge_base\` AG-UI tool.\n\n`
              : "") +
            `Everything you see—including the **AG-UI Inspector** events on the right—is streaming over standard AG-UI SSE events (\`RUN_STARTED\`, \`TOOL_CALL_*\`, \`TEXT_MESSAGE_*\`, \`RUN_FINISHED\`).\n\n` +
            `Add your **Neon AI Gateway** key in **Settings** to switch to live inference.`;

          const words = demoReply.split(/(\s+)/);
          for (const word of words) {
            emit({
              type: "TEXT_MESSAGE_CONTENT",
              messageId: msgId,
              delta: word,
            });
            await new Promise((r) => setTimeout(r, 15));
          }
          emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
          emit({
            type: "CUSTOM",
            name: "suggestions",
            value: shouldCalc
              ? [
                  "Show the calculation step by step",
                  "What would 10% growth look like?",
                  "Explain how AG-UI streams tool calls",
                ]
              : [
                  "Show me a tool call",
                  "Which AG-UI events did this run emit?",
                  "Compare Neon AI Gateway models",
                ],
          });
          emit({ type: "RUN_FINISHED", threadId, runId });
          await finish();
          return;
        }

        if (!/^https?:\/\//.test(baseUrl)) {
          emit({
            type: "RUN_ERROR",
            message:
              "No gateway address is set. Set NEON_AI_GATEWAY_BASE_URL on the server, or enter a base URL with your API key in gateway settings.",
          });
          await finish();
          return;
        }

        // Live Neon AI Gateway Agentic Loop (supports up to 3 tool-call rounds)
        const kbSummary =
          knowledgeBase.length > 0
            ? `\n\nYou have access to ${knowledgeBase.length} knowledge base item(s) (${knowledgeBase.map((k) => k.name).join(", ")}). Use the \`search_knowledge_base\` tool whenever the user asks about them.`
            : "";

        const known = [...BUILT_IN_CATALOG, ...directModels()].find(
          (m) => m.id === model,
        );
        const inputs = known?.inputs ?? ["text", "image", "pdf"];
        const makesImages = isImageModel(
          known ?? { id: model, name: prettyName(model), outputs: [] },
        );
        // Image models often reject tools, and some gateways need image output asked for.
        let askForImages = makesImages;
        const accepts = {
          image: inputs.includes("image"),
          pdf: inputs.includes("pdf"),
        };
        const conversation: IncomingMessage[] = [
          { role: "system", content: `${systemPrompt}${kbSummary}`.trim() },
          ...cleaned.map(({ attachments, ...m }) => ({
            ...m,
            content: toModelContent(m.content, attachments, accepts),
          })),
        ];

        const addImage = (url: string) => {
          if (images.some((a) => a.data === url)) return;
          const mime = url.match(/^data:([^;]+);/)?.[1] ?? "image/png";
          const image: Attachment = {
            id: `img_${Date.now()}_${images.length}`,
            name: `image-${images.length + 1}.${mime.split("/")[1] ?? "png"}`,
            mime,
            size: Math.round(url.length * 0.75),
            kind: "image",
            data: url,
          };
          images.push(image);
          emit({ type: "CUSTOM", name: "image", value: image });
        };
        // GPT models go to the Responses API, where the gateway's own tools live (web search,
        // image generation, code interpreter). Any of those the gateway refuses is dropped and
        // the request asked again; the agent's own function tools stay unless refused too.
        const hostedTools: HostedTool[] = [...HOSTED_TOOLS];
        let functionTools = !makesImages;
        let useResponses =
          Boolean(responsesUrl) &&
          (RESPONSES_ONLY.has(model) ||
            (isOpenAIChatModel(model) && !CHAT_ONLY.has(model)));
        let retries = 0;
        let sources: Array<{ url: string; title: string }> = [];

        for (let step = 0; step < 3; step++) {
          const msgId = `msg_${Date.now()}_${step}`;
          let textStarted = false;
          let fullText = "";
          const writeText = (delta: string) => {
            if (!textStarted) {
              emit({
                type: "TEXT_MESSAGE_START",
                messageId: msgId,
                role: "assistant",
              });
              textStarted = true;
            }
            fullText += delta;
            emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta });
          };
          let toolCalls: Array<{
            id: string;
            name: string;
            arguments: string;
          }> = [];

          if (useResponses) {
            const { instructions: baseInstructions, input } =
              toResponsesInput(conversation);
            const toolList = [
              ...hostedTools.map(hostedToolSpec),
              ...(functionTools ? toResponsesTools(AGENT_TOOLS) : []),
            ];
            const tools = toolList.length ? toolList : undefined;
            const abilities = [
              hostedTools.includes("web_search") &&
                "search the web with web_search for anything current or that you are unsure of, and cite the pages",
              hostedTools.includes("image_generation") &&
                "create and edit images with image_generation (use it when asked for a picture or to change an attached image)",
              hostedTools.includes("code_interpreter") &&
                "run Python with code_interpreter for calculations, data and charts",
            ].filter(Boolean);
            const instructions = abilities.length
              ? `${baseInstructions}\n\nYou can ${abilities.join("; ")}. Use these tools instead of saying you cannot.`.trim()
              : baseInstructions;
            const res = await fetch(responsesUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model,
                ...(instructions ? { instructions } : {}),
                input,
                ...(tools ? { tools } : {}),
                stream: true,
              }),
            });
            if (!res.ok) {
              const errText = await res.text();
              const refused =
                tools && res.status === 400
                  ? refusedHostedTool(errText, hostedTools)
                  : null;
              if (refused && retries++ < 6) {
                if (refused !== "unknown")
                  hostedTools.splice(hostedTools.indexOf(refused), 1);
                else if (hostedTools.length) hostedTools.length = 0;
                else functionTools = false;
                step--;
                continue;
              }
              if (
                !RESPONSES_ONLY.has(model) &&
                (res.status === 404 || res.status === 400) &&
                retries++ < 6
              ) {
                // This model was sent here by default but the gateway does not serve it on
                // the Responses API: use chat completions for it from now on.
                CHAT_ONLY.add(model);
                useResponses = false;
                step--;
                continue;
              }
              throw new Error(
                `Neon AI Gateway error (${res.status}): ${errText}`,
              );
            }
            if (!res.body)
              throw new Error("No response stream from Neon AI Gateway");
            const toolStart = (id: string, name: string) =>
              emit({
                type: "TOOL_CALL_START",
                toolCallId: id,
                toolCallName: name,
                parentMessageId: msgId,
              });
            const result = await readResponsesStream(res.body, {
              onText: writeText,
              onImage: addImage,
              onToolStart: toolStart,
              onToolArgs: (id, delta) =>
                emit({ type: "TOOL_CALL_ARGS", toolCallId: id, delta }),
              onHostedStart: toolStart,
              onHostedArgs: (id, delta) =>
                emit({ type: "TOOL_CALL_ARGS", toolCallId: id, delta }),
              onHostedEnd: (id, content) => {
                emit({ type: "TOOL_CALL_END", toolCallId: id });
                emit({ type: "TOOL_CALL_RESULT", toolCallId: id, content });
              },
            });
            for (const src of result.sources)
              if (!sources.some((x) => x.url === src.url)) sources.push(src);
            toolCalls = result.toolCalls;
          } else {
            const response = await fetch(`${baseUrl}/chat/completions`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model,
                messages: conversation,
                ...(direct?.extra ?? {}),
                ...(makesImages ? {} : { tools: AGENT_TOOLS }),
                ...(askForImages ? { modalities: ["image", "text"] } : {}),
                stream: true,
              }),
            });

            if (!response.ok) {
              const errText = await response.text();
              if (needsResponsesApi(response.status, errText) && responsesUrl) {
                // This model lives on the Responses API only: remember that and ask there.
                RESPONSES_ONLY.add(model);
                useResponses = true;
                step--;
                continue;
              }
              const hasImageParts = conversation.some(
                (m) =>
                  Array.isArray(m.content) &&
                  m.content.some((p) => p.type === "image_url"),
              );
              if (
                response.status === 400 &&
                hasImageParts &&
                /image|content|vision|multimodal/i.test(errText)
              ) {
                // This model or endpoint refused pictures: describe them in words and ask again.
                for (const m of conversation) {
                  if (!Array.isArray(m.content)) continue;
                  const text = m.content
                    .map((p) =>
                      p.type === "text"
                        ? p.text
                        : p.type === "image_url"
                          ? "[An image was attached, but this model could not receive it.]"
                          : "",
                    )
                    .filter(Boolean)
                    .join("\n\n");
                  const rest = m.content.filter((p) => p.type === "file");
                  m.content = rest.length
                    ? [{ type: "text", text }, ...rest]
                    : text;
                }
                step--;
                continue;
              }
              if (response.status === 400 && askForImages) {
                // This gateway does not take the modalities field: ask again without it.
                askForImages = false;
                step--;
                continue;
              }
              throw new Error(
                `${direct?.name ?? "Neon AI Gateway"} error (${response.status}): ${errText}`,
              );
            }

            const reader = response.body?.getReader();
            if (!reader)
              throw new Error("No response stream from Neon AI Gateway");

            const decoder = new TextDecoder();
            let buffer = "";
            const toolCallsMap: Record<
              number,
              { id: string; name: string; arguments: string }
            > = {};

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith("data:")) continue;
                const dataStr = trimmed.slice(5).trim();
                if (dataStr === "[DONE]") continue;

                try {
                  const parsed = JSON.parse(dataStr);
                  const delta =
                    parsed.choices?.[0]?.delta ?? parsed.choices?.[0]?.message;
                  if (!delta) continue;

                  const part = readDelta(delta);
                  // Helps diagnose a gateway that sends output in a field this route does not read.
                  for (const key of Object.keys(delta)) {
                    if (!KNOWN_DELTA_KEYS.has(key) && !loggedKeys.has(key)) {
                      loggedKeys.add(key);
                      console.warn(
                        `[chat] unread field in model output: "${key}" (model ${model})`,
                      );
                    }
                  }
                  if (part.text) writeText(part.text);
                  for (const url of part.images) addImage(url);

                  if (delta.tool_calls) {
                    for (const tc of delta.tool_calls) {
                      const idx = tc.index ?? 0;
                      if (!toolCallsMap[idx]) {
                        toolCallsMap[idx] = {
                          id: tc.id || `tc_${Date.now()}_${idx}`,
                          name: tc.function?.name || "",
                          arguments: "",
                        };
                        if (toolCallsMap[idx].name) {
                          emit({
                            type: "TOOL_CALL_START",
                            toolCallId: toolCallsMap[idx].id,
                            toolCallName: toolCallsMap[idx].name,
                            parentMessageId: msgId,
                          });
                        }
                      }
                      if (tc.function?.name && !toolCallsMap[idx].name) {
                        toolCallsMap[idx].name = tc.function.name;
                        emit({
                          type: "TOOL_CALL_START",
                          toolCallId: toolCallsMap[idx].id,
                          toolCallName: toolCallsMap[idx].name,
                          parentMessageId: msgId,
                        });
                      }
                      if (tc.function?.arguments) {
                        toolCallsMap[idx].arguments += tc.function.arguments;
                        emit({
                          type: "TOOL_CALL_ARGS",
                          toolCallId: toolCallsMap[idx].id,
                          delta: tc.function.arguments,
                        });
                      }
                    }
                  }
                } catch {
                  // Ignore malformed SSE chunks
                }
              }
            }

            toolCalls = Object.values(toolCallsMap);
          }

          if (textStarted) {
            emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
          }

          if (toolCalls.length === 0) {
            break;
          }

          // Execute tool calls and continue the agent loop
          conversation.push({
            role: "assistant",
            content: fullText || "",
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.name, arguments: tc.arguments },
            })),
          });

          for (const tc of toolCalls) {
            emit({ type: "TOOL_CALL_END", toolCallId: tc.id });
            const result = executeTool(tc.name, tc.arguments, knowledgeBase);
            emit({
              type: "TOOL_CALL_RESULT",
              toolCallId: tc.id,
              content: result,
            });
            conversation.push({
              role: "tool",
              tool_call_id: tc.id,
              content: result,
            });
          }
        }

        // Pages the web search used, listed under the reply.
        const unlisted = sources
          .filter((src) => !replyText.includes(src.url))
          .slice(0, 8);
        if (unlisted.length && !clientGone) {
          const id = `msg_${Date.now()}_sources`;
          emit({
            type: "TEXT_MESSAGE_START",
            messageId: id,
            role: "assistant",
          });
          emit({
            type: "TEXT_MESSAGE_CONTENT",
            messageId: id,
            delta: `\n\n**Sources**\n${unlisted.map((src, i) => `${i + 1}. [${src.title.replace(/[[\]]/g, "")}](${src.url})`).join("\n")}`,
          });
          emit({ type: "TEXT_MESSAGE_END", messageId: id });
        }

        // Ask the model what the user is likely to want next. A failure here never fails the run.
        if (replyText.trim() && !clientGone) {
          try {
            const onResponses = useResponses;
            const res = await fetch(
              onResponses ? responsesUrl : `${baseUrl}/chat/completions`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${apiKey}`,
                },
                signal: AbortSignal.timeout(onResponses ? 15000 : 8000),
                body: JSON.stringify({
                  model,
                  ...(onResponses ? {} : { max_tokens: 200 }),
                  ...(direct?.quickExtra ?? {}),
                  [onResponses ? "input" : "messages"]: [
                    {
                      role: onResponses ? "developer" : "system",
                      content:
                        "You suggest follow-ups in a chat app. Given the user's last message and the assistant's reply, " +
                        "write the 3 messages the user is most likely to send next. Write them in the user's voice and " +
                        "language, each under 60 characters, specific to this conversation. " +
                        "Answer with a JSON array of 3 strings and nothing else.",
                    },
                    {
                      role: "user",
                      content: `User: ${(lastUserMessage?.content ?? "").slice(0, 2000)}\n\nAssistant: ${replyText.slice(0, 4000)}`,
                    },
                  ],
                }),
              },
            );
            if (res.ok) {
              const data = await res.json();
              const raw = onResponses
                ? responsesOutputText(data)
                : String(data?.choices?.[0]?.message?.content ?? "");
              const parsed: unknown = JSON.parse(
                raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1),
              );
              if (Array.isArray(parsed)) {
                const value = parsed
                  .filter(
                    (x): x is string =>
                      typeof x === "string" && x.trim().length > 0,
                  )
                  .map((x) => x.trim().slice(0, 120))
                  .slice(0, 3);
                if (value.length)
                  emit({ type: "CUSTOM", name: "suggestions", value });
              }
            }
          } catch {
            // No suggestions this time.
          }
        }

        emit({ type: "RUN_FINISHED", threadId, runId });
        await finish();
      } catch (err) {
        emit({
          type: "RUN_ERROR",
          message:
            err instanceof Error && err.message === "fetch failed"
              ? `The gateway at ${new URL(baseUrl).host} could not be reached. Check the gateway base URL.`
              : err instanceof Error
                ? err.message
                : "Unknown error",
        });
        await finish();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
