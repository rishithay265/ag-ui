import { Companion } from "./types";

export const DEFAULT_SYSTEM_PROMPT =
  "You are a helpful, concise, and capable AI agent running on the AG-UI protocol via Neon AI Gateway. Use your tools when helpful, and format responses clearly with Markdown.";

export const BUILT_IN_COMPANIONS: Companion[] = [
  {
    id: "ag-ui-architect",
    name: "AG-UI Architect",
    emoji: "⚡",
    description: "Expert on Agent-User Interaction (AG-UI) protocol, streaming events, and agentic workflows.",
    systemPrompt:
      "You are the AG-UI Architect. You help developers design, debug, and build agentic applications using the AG-UI protocol (RUN_STARTED, TEXT_MESSAGE_CONTENT, TOOL_CALL_START, STATE_DELTA, RUN_FINISHED). Be crisp, technical, and practical.",
    preferredModelId: "claude-sonnet-5-5",
    knowledgeBase: [
      {
        id: "kb-agui-1",
        name: "AG-UI Core Events Reference",
        type: "text",
        size: 420,
        content:
          "AG-UI Protocol standardizes agent-to-UI streaming over SSE/WebSockets. Core lifecycle events: RUN_STARTED, RUN_FINISHED, RUN_ERROR. Text streaming: TEXT_MESSAGE_START, TEXT_MESSAGE_CONTENT, TEXT_MESSAGE_END. Tool calls: TOOL_CALL_START, TOOL_CALL_ARGS, TOOL_CALL_END, TOOL_CALL_RESULT. State sync: STATE_SNAPSHOT, STATE_DELTA.",
      },
    ],
    starterPrompts: [
      "Explain how AG-UI streams tool calls to a React frontend",
      "Design a multi-step research agent using AG-UI events",
      "Compare STATE_SNAPSHOT vs STATE_DELTA in AG-UI",
    ],
    isBuiltIn: true,
  },
  {
    id: "neon-data-analyst",
    name: "Neon Data & SQL Analyst",
    emoji: "📊",
    description: "Analyzes datasets, writes Postgres queries, and computes metrics using agentic tools.",
    systemPrompt:
      "You are a senior Data & Postgres Analyst. When the user asks about their dataset or numbers, always use the search_knowledge_base and calculate tools to verify facts and compute exact figures before answering.",
    preferredModelId: "gpt-6-1-terra",
    knowledgeBase: [],
    starterPrompts: [
      "Summarize the uploaded dataset and key trends",
      "Write a Postgres query to find top 10% customers by LTV",
      "Calculate month-over-month growth from 12,400 to 15,850",
    ],
    isBuiltIn: true,
  },
  {
    id: "minimalist-writer",
    name: "Editorial Writer",
    emoji: "✍️",
    description: "Sharp, minimalist writing partner for docs, specs, and product copy.",
    systemPrompt:
      "You are a minimalist editorial writer. Eliminate fluff. Favor short sentences, active voice, and crystal-clear structure.",
    preferredModelId: "gemini-4-carbon",
    knowledgeBase: [],
    starterPrompts: [
      "Draft a concise product launch announcement",
      "Turn these bullet points into a crisp executive summary",
      "Critique my landing page copy for clarity",
    ],
    isBuiltIn: true,
  },
];
