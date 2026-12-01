import { NextRequest } from "next/server";

export const runtime = "nodejs";

interface KnowledgeItem {
  id: string;
  name: string;
  type: string;
  content: string;
}

interface AttachmentPayload {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
}

interface IncomingMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | Array<Record<string, unknown>>;
  attachments?: AttachmentPayload[];
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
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
            description: "The search query or keywords to look up in the knowledge base.",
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
      description: "Evaluate a mathematical expression accurately (e.g., '(15850 - 12400) / 12400 * 100').",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description: "A valid arithmetic expression using numbers and +, -, *, /, (, ), %.",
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

function executeTool(name: string, argsJson: string, knowledgeBase: KnowledgeItem[]): string {
  try {
    const args = argsJson ? JSON.parse(argsJson) : {};
    if (name === "search_knowledge_base") {
      const query = String(args.query || "").toLowerCase();
      if (!knowledgeBase || knowledgeBase.length === 0) {
        return JSON.stringify({
          found: false,
          message: "No knowledge base items or datasets are attached to this Companion.",
        });
      }
      const terms = query.split(/\s+/).filter(Boolean);
      const matches = knowledgeBase
        .map((item) => {
          const text = `${item.name}\n${item.content}`.toLowerCase();
          const score = terms.reduce((acc, t) => acc + (text.includes(t) ? 1 : 0), 0);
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
        results: matches.length > 0 ? matches : knowledgeBase.slice(0, 2).map((k) => ({ name: k.name, excerpt: k.content.slice(0, 800) })),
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
    return JSON.stringify({ error: err instanceof Error ? err.message : "Tool execution failed" });
  }
}

function encodeSSE(event: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    messages = [],
    model = "claude-sonnet-5-5",
    systemPrompt = "",
    knowledgeBase = [],
    apiKey: clientApiKey = "",
    baseUrl: clientBaseUrl = "",
    demoMode = false,
  } = body as {
    messages: IncomingMessage[];
    model: string;
    systemPrompt: string;
    knowledgeBase: KnowledgeItem[];
    apiKey?: string;
    baseUrl?: string;
    demoMode?: boolean;
  };

  const apiKey =
    clientApiKey?.trim() ||
    process.env.NEON_AI_GATEWAY_API_KEY ||
    process.env.NEON_AI_GATEWAY_TOKEN ||
    "";
  const rawBaseUrl = (
    clientBaseUrl?.trim() ||
    process.env.NEON_AI_GATEWAY_BASE_URL ||
    "https://ai-gateway.neon.tech"
  ).replace(/\/+$/, "");

  const gatewayRoot = rawBaseUrl
    .replace(/\/openai\/v1\/responses$/, "")
    .replace(/\/v1\/chat\/completions$/, "")
    .replace(/\/openai\/v1$/, "")
    .replace(/\/v1$/, "");

  const runId = `run_${Date.now()}`;
  const threadId = `thread_${Date.now()}`;

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: Record<string, unknown>) => {
        controller.enqueue(encodeSSE({ ...event, timestamp: Date.now() }));
      };

      try {
        emit({ type: "RUN_STARTED", threadId, runId, model });
        emit({
          type: "STATE_SNAPSHOT",
          snapshot: { phase: "running", model, toolCallsExecuted: 0 },
        });

        // If Demo Mode is enabled or no API key is configured
        if (demoMode || !apiKey) {
          const rawLastContent = [...messages].reverse().find((m) => m.role === "user")?.content;
          const lastUserMsg = typeof rawLastContent === "string" ? rawLastContent : "";
          const msgId = `msg_${Date.now()}`;

          if (!demoMode && !apiKey) {
            emit({ type: "TEXT_MESSAGE_START", messageId: msgId, role: "assistant" });
            const notice =
              `### Neon AI Gateway API Key Required\n\n` +
              `To converse with **${model}** via Neon AI Gateway, add your API key in **Settings** (bottom-left) or set \`NEON_AI_GATEWAY_API_KEY\` in \`.env.local\`.\n\n` +
              `> **Tip:** You can also enable **Demo Agent Mode** in Settings to test AG-UI streaming, tool calls, and Companion knowledge bases immediately.`;
            emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta: notice });
            emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
            emit({ type: "RUN_FINISHED", threadId, runId });
            controller.close();
            return;
          }

          // Demo Mode: simulate a realistic AG-UI agentic run with tool calls
          const shouldSearchKB = knowledgeBase.length > 0;
          const shouldCalc = /\d+\s*[\+\-\*\/]\s*\d+|calculate|growth|percent/i.test(lastUserMsg);

          if (shouldSearchKB) {
            const tcId = `tc_${Date.now()}_kb`;
            const args = JSON.stringify({ query: lastUserMsg.slice(0, 60) });
            emit({ type: "TOOL_CALL_START", toolCallId: tcId, toolCallName: "search_knowledge_base", parentMessageId: msgId });
            emit({ type: "TOOL_CALL_ARGS", toolCallId: tcId, delta: args });
            emit({ type: "TOOL_CALL_END", toolCallId: tcId });
            const result = executeTool("search_knowledge_base", args, knowledgeBase);
            emit({ type: "TOOL_CALL_RESULT", toolCallId: tcId, content: result });
          }

          if (shouldCalc) {
            const tcId = `tc_${Date.now()}_calc`;
            const args = JSON.stringify({ expression: "(15850 - 12400) / 12400 * 100" });
            emit({ type: "TOOL_CALL_START", toolCallId: tcId, toolCallName: "calculate", parentMessageId: msgId });
            emit({ type: "TOOL_CALL_ARGS", toolCallId: tcId, delta: args });
            emit({ type: "TOOL_CALL_END", toolCallId: tcId });
            const result = executeTool("calculate", args, knowledgeBase);
            emit({ type: "TOOL_CALL_RESULT", toolCallId: tcId, content: result });
          }

          emit({ type: "TEXT_MESSAGE_START", messageId: msgId, role: "assistant" });
          const demoReply =
            `**[Demo Agent Mode · ${model}]**\n\n` +
            `I received your message: *"${lastUserMsg}"*.\n\n` +
            (shouldSearchKB
              ? `I searched your Companion's **${knowledgeBase.length} knowledge base item(s)** using the \`search_knowledge_base\` AG-UI tool.\n\n`
              : "") +
            `Everything you see—including the **AG-UI Inspector** events on the right—is streaming over standard AG-UI SSE events (\`RUN_STARTED\`, \`TOOL_CALL_*\`, \`TEXT_MESSAGE_*\`, \`RUN_FINISHED\`).\n\n` +
            `Add your **Neon AI Gateway** key in **Settings** to switch to live inference.`;

          const words = demoReply.split(/(\s+)/);
          for (const word of words) {
            emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta: word });
            await new Promise((r) => setTimeout(r, 15));
          }
          emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
          emit({ type: "RUN_FINISHED", threadId, runId });
          controller.close();
          return;
        }

        // Live Neon AI Gateway Agentic Loop (supports up to 3 tool-call rounds)
        const kbSummary =
          knowledgeBase.length > 0
            ? `\n\nYou have access to ${knowledgeBase.length} knowledge base item(s) (${knowledgeBase.map((k) => k.name).join(", ")}). Use the \`search_knowledge_base\` tool whenever the user asks about them.`
            : "";

        const formattedMessages: IncomingMessage[] = messages.map((m) => {
          if (m.attachments && m.attachments.length > 0 && typeof m.content === "string") {
            const parts: Array<Record<string, unknown>> = [];
            if (m.content) parts.push({ type: "text", text: m.content });
            for (const att of m.attachments) {
              parts.push({ type: "image_url", image_url: { url: att.dataUrl } });
            }
            return { role: m.role, content: parts };
          }
          return { role: m.role, content: m.content };
        });

        const conversation: IncomingMessage[] = [
          { role: "system", content: `${systemPrompt}${kbSummary}`.trim() },
          ...formattedMessages,
        ];

        const RESPONSES_ONLY_MODELS = new Set(["gpt-5-3-codex"]);

        if (RESPONSES_ONLY_MODELS.has(model)) {
          const responsesEndpoint = `${gatewayRoot}/openai/v1/responses`;
          const inputMessages = [
            ...(systemPrompt ? [{ role: "system", content: `${systemPrompt}${kbSummary}`.trim() }] : []),
            ...messages.map((m) => {
              if (m.attachments && m.attachments.length > 0 && typeof m.content === "string") {
                const parts: Array<Record<string, unknown>> = [];
                if (m.content) parts.push({ type: "input_text", text: m.content });
                for (const att of m.attachments) {
                  if (att.mimeType.startsWith("image/")) {
                    parts.push({ type: "input_image", image_url: att.dataUrl });
                  } else {
                    parts.push({ type: "input_file", filename: att.name, file_data: att.dataUrl });
                  }
                }
                return { role: m.role, content: parts };
              }
              return { role: m.role, content: m.content };
            }),
          ];

          const response = await fetch(responsesEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              input: inputMessages,
              tools: [{ type: "web_search" }, { type: "image_generation" }],
              stream: true,
            }),
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Neon AI Gateway Responses error (${response.status}): ${errText}`);
          }

          const reader = response.body?.getReader();
          if (!reader) throw new Error("No response stream from Neon AI Gateway");

          const decoder = new TextDecoder();
          let buffer = "";
          const msgId = `msg_${Date.now()}`;
          let textStarted = false;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const dataStr = trimmed.slice(5).trim();
              if (!dataStr || dataStr === "[DONE]") continue;

              try {
                const ev = JSON.parse(dataStr);
                if (ev.type === "response.output_text.delta" && ev.delta) {
                  if (!textStarted) {
                    emit({ type: "TEXT_MESSAGE_START", messageId: msgId, role: "assistant" });
                    textStarted = true;
                  }
                  emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta: ev.delta });
                } else if (ev.type === "response.output_item.done" && ev.item?.type === "image_generation_call" && ev.item?.result) {
                  if (!textStarted) {
                    emit({ type: "TEXT_MESSAGE_START", messageId: msgId, role: "assistant" });
                    textStarted = true;
                  }
                  const imgMd = `\n\n![Generated Image](data:image/png;base64,${ev.item.result})\n\n`;
                  emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta: imgMd });
                }
              } catch {
                // Ignore malformed SSE chunks
              }
            }
          }

          if (textStarted) {
            emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
          }
          emit({ type: "RUN_FINISHED", threadId, runId });
          controller.close();
          return;
        }

        const chatEndpoint = `${gatewayRoot}/v1/chat/completions`;

        let lastUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null = null;
        let toolCallsExecuted = 0;

        for (let step = 0; step < 3; step++) {
          const response = await fetch(chatEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages: conversation,
              tools: AGENT_TOOLS,
              stream: true,
              stream_options: { include_usage: true },
            }),
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Neon AI Gateway error (${response.status}): ${errText}`);
          }

          const reader = response.body?.getReader();
          if (!reader) throw new Error("No response stream from Neon AI Gateway");

          const decoder = new TextDecoder();
          let buffer = "";
          const msgId = `msg_${Date.now()}_${step}`;
          let textStarted = false;
          let fullText = "";
          const toolCallsMap: Record<number, { id: string; name: string; arguments: string }> = {};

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
                if (parsed.usage) {
                  lastUsage = parsed.usage;
                }
                const delta = parsed.choices?.[0]?.delta;
                if (!delta) continue;

                if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
                  emit({ type: "REASONING_CONTENT", messageId: msgId, delta: delta.reasoning_content });
                }

                if (delta.content) {
                  let chunkText = "";
                  let reasoningText = "";
                  if (typeof delta.content === "string") {
                    chunkText = delta.content;
                  } else if (Array.isArray(delta.content)) {
                    for (const block of delta.content) {
                      if (block?.type === "text" && typeof block.text === "string") {
                        chunkText += block.text;
                      } else if (block?.type === "reasoning" && Array.isArray(block.summary)) {
                        reasoningText += block.summary.map((s: { text?: string }) => s?.text || "").join("");
                      } else if (block?.type === "image_url" && block.image_url?.url) {
                        chunkText += `\n\n![Generated Image](${block.image_url.url})\n\n`;
                      }
                    }
                  }
                  if (reasoningText) {
                    emit({ type: "REASONING_CONTENT", messageId: msgId, delta: reasoningText });
                  }
                  if (chunkText) {
                    if (!textStarted) {
                      emit({ type: "TEXT_MESSAGE_START", messageId: msgId, role: "assistant" });
                      textStarted = true;
                    }
                    fullText += chunkText;
                    emit({ type: "TEXT_MESSAGE_CONTENT", messageId: msgId, delta: chunkText });
                  }
                }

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

          if (textStarted) {
            emit({ type: "TEXT_MESSAGE_END", messageId: msgId });
          }

          const toolCalls = Object.values(toolCallsMap);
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
            emit({ type: "TOOL_CALL_RESULT", toolCallId: tc.id, content: result });
            toolCallsExecuted += 1;
            emit({
              type: "STATE_DELTA",
              delta: [{ op: "replace", path: "/toolCallsExecuted", value: toolCallsExecuted }],
            });
            conversation.push({
              role: "tool",
              tool_call_id: tc.id,
              content: result,
            });
          }
        }

        emit({
          type: "STATE_DELTA",
          delta: [{ op: "replace", path: "/phase", value: "completed" }],
        });
        emit({ type: "RUN_FINISHED", threadId, runId, usage: lastUsage });
        controller.close();
      } catch (err) {
        emit({
          type: "RUN_ERROR",
          message: err instanceof Error ? err.message : "Unknown error",
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
