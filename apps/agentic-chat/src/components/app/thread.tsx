"use client";

import { useState } from "react";
import { ArrowUpRight, CornerDownRight, Download, FileText, Pencil } from "lucide-react";
import type { ChatMessage, Companion } from "@/lib/types";
import { NEON_AI_GATEWAY_MODELS } from "@/lib/models";
import {
  Message,
  MessageContent,
  MessageGroup,
  MessageHeader,
  MessageScroller,
} from "@/components/agents/message";
import { MessageBubble, MessageBubbleContent } from "@/components/agents/message-bubble";
import { StreamingResponse } from "@/components/agents/streaming-response";
import { AgentActivity, type AgentActivityItem } from "@/components/agents/agent-activity";
import { ThinkingShimmer } from "@/components/agents/loading-states/thinking-shimmer";
import { CopyButton } from "@/components/motion/copy-button";
import { Button } from "@/components/motion/button";
import { Markdown } from "./markdown";
import { Logo } from "./logo";

const DEFAULT_STARTERS = [
  "Explain how AG-UI streams tool calls",
  "Calculate (15850 - 12400) / 12400 * 100",
  "Compare Neon AI Gateway models",
];

function modelName(id?: string) {
  return NEON_AI_GATEWAY_MODELS.find((m) => m.id === id)?.name ?? id ?? "Agent";
}

function compact(value: string, max = 600) {
  const text = value.trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function toolItems(message: ChatMessage): AgentActivityItem[] {
  return (message.toolCalls ?? []).map((call) => ({
    id: call.id,
    type: "trace",
    kind: "run",
    label: (
      <span>
        {call.status === "running" ? "Calling" : "Called"} <span className="font-mono">{call.name}</span>
      </span>
    ),
    detail:
      call.args || call.result ? (
        <span className="block font-mono text-[13px] leading-5 break-words whitespace-pre-wrap">
          {call.args ? compact(call.args, 300) : null}
          {call.result ? `\n→ ${compact(call.result)}` : null}
        </span>
      ) : undefined,
  }));
}

function UserMessage({
  message,
  locked,
  onEdit,
}: {
  message: ChatMessage;
  locked: boolean;
  onEdit: (messageId: string, text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const canSave = draft.trim().length > 0 || Boolean(message.attachments?.length);

  const save = () => {
    if (!canSave) return;
    setEditing(false);
    onEdit(message.id, draft.trim());
  };

  return (
    <Message from="user" animateIn>
      <MessageContent>
        {message.attachments?.length ? (
          <ul className="flex max-w-[85%] flex-wrap items-end justify-end gap-2">
            {message.attachments.map((a) =>
              a.kind === "image" ? (
                <li key={a.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={a.data}
                    alt={a.name}
                    className="max-h-56 max-w-full rounded-xl border border-border object-contain"
                  />
                </li>
              ) : (
                <li
                  key={a.id}
                  className="flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm"
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{a.name}</span>
                </li>
              )
            )}
          </ul>
        ) : null}
        {editing ? (
          <div className="w-full max-w-[85%] rounded-2xl border border-ring bg-card p-2">
            <textarea
              autoFocus
              aria-label="Edit message"
              rows={Math.min(8, Math.max(2, draft.split("\n").length))}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditing(false);
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
              }}
              className="block w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-6 outline-none"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="px-2 text-[13px] text-muted-foreground">Replies after this message are replaced.</p>
              <div className="flex shrink-0 gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={save} disabled={!canSave}>
                  Send
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {message.content ? (
              <MessageBubble variant="soft" className="max-w-[85%]">
                <MessageBubbleContent className="text-[15px] leading-6 whitespace-pre-wrap">
                  {message.content}
                </MessageBubbleContent>
              </MessageBubble>
            ) : null}
            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100 pointer-coarse:opacity-100">
              {message.content ? <CopyButton value={message.content} /> : null}
              <button
                type="button"
                aria-label="Edit message"
                disabled={locked}
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
                className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
              >
                <Pencil className="size-3.5" />
              </button>
            </div>
          </>
        )}
      </MessageContent>
    </Message>
  );
}

function AssistantMessage({
  message,
  live,
  onRetry,
  onPrompt,
}: {
  message: ChatMessage;
  live: boolean;
  onRetry?: () => void;
  /** Set on the newest reply: its follow-up suggestions can be sent. */
  onPrompt?: (text: string) => void;
}) {
  const tools = toolItems(message);
  const running = (message.toolCalls ?? []).some((c) => c.status === "running");
  const waiting = live && !message.content && tools.length === 0 && !message.attachments?.length;

  return (
    <Message from="assistant">
      <MessageContent className="gap-2.5">
        <MessageHeader className="text-[13px]">
          <Logo className="size-4" />
          <span className="font-medium text-foreground">{modelName(message.model)}</span>
        </MessageHeader>
        {tools.length > 0 && (
          <AgentActivity
            items={tools}
            contentType="trace"
            status={live && running ? "working" : "complete"}
            defaultOpen={false}
            summary={tools.length === 1 ? "1 tool call" : `${tools.length} tool calls`}
            activeLabel="Running tools"
            collapseOnComplete
            maxHeight={260}
            className="w-full"
          />
        )}
        {message.attachments?.length ? (
          <ul aria-label="Generated images" className="grid w-full gap-3 sm:grid-cols-2">
            {message.attachments
              .filter((a) => a.kind === "image")
              .map((a) => (
                <li key={a.id} className="group/image relative overflow-hidden rounded-xl border border-border bg-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.data} alt="Image generated by the agent" className="block h-auto w-full" />
                  <a
                    href={a.data}
                    download={a.name}
                    aria-label={`Download ${a.name}`}
                    className="absolute top-2 right-2 grid size-11 place-items-center rounded-lg border border-border bg-background/90 text-foreground opacity-0 transition-opacity group-hover/image:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:opacity-100"
                  >
                    <Download className="size-4" />
                  </a>
                </li>
              ))}
          </ul>
        ) : null}
        {waiting ? (
          <ThinkingShimmer className="text-sm">Thinking</ThinkingShimmer>
        ) : message.content ? (
          <StreamingResponse
            status={live ? "streaming" : "complete"}
            copyText={message.content}
            onRetry={onRetry}
            announce={false}
            className="w-full"
            contentClassName="text-[15px] leading-7"
          >
            <Markdown content={message.content} streaming={live} />
          </StreamingResponse>
        ) : !live && !message.attachments?.length ? (
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">The run ended without a reply.</p>
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                Try again
              </Button>
            )}
          </div>
        ) : null}
        {onPrompt && message.suggestions?.length ? (
          <ul aria-label="Suggested next messages" className="mt-1 grid w-full gap-1.5">
            {message.suggestions.map((suggestion) => (
              <li key={suggestion}>
                <button
                  type="button"
                  onClick={() => onPrompt(suggestion)}
                  className="group flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-border px-3.5 py-2 text-left text-sm transition-[transform,border-color,background-color] duration-200 hover:translate-x-0.5 hover:border-foreground/25 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:translate-x-0 motion-reduce:transition-none motion-reduce:hover:translate-x-0"
                >
                  <CornerDownRight
                    className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                    aria-hidden
                  />
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </MessageContent>
    </Message>
  );
}

export function Thread({
  messages,
  companion,
  isStreaming,
  loading,
  firstName,
  onPrompt,
  onRetry,
  onEdit,
}: {
  messages: ChatMessage[];
  companion: Companion | null;
  isStreaming: boolean;
  loading: boolean;
  firstName: string;
  onPrompt: (text: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onEdit: (messageId: string, text: string) => void;
}) {
  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <ThinkingShimmer className="text-sm">Loading the conversation</ThinkingShimmer>
      </div>
    );
  }

  if (messages.length === 0) {
    const starters = companion?.starterPrompts?.length ? companion.starterPrompts : DEFAULT_STARTERS;
    return (
      <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 pb-6 sm:justify-center">
        <div className="mx-auto w-full max-w-3xl">
          {companion ? (
            <span
              aria-hidden
              className="mb-5 grid size-12 place-items-center rounded-xl border border-border bg-card text-2xl"
            >
              {companion.emoji}
            </span>
          ) : (
            <Logo className="mb-5 size-10" />
          )}
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {companion ? companion.name : `What are we working on, ${firstName}?`}
          </h1>
          <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
            {companion
              ? companion.description
              : "Ask a question, hand over a task or pick a companion. Each reply streams as AG-UI events and the chat is saved to your account."}
          </p>
          <ul className="mt-8 grid gap-2 sm:grid-cols-3">
            {starters.slice(0, 3).map((prompt) => (
              <li key={prompt}>
                <button
                  type="button"
                  onClick={() => onPrompt(prompt)}
                  className="group flex h-full min-h-24 w-full flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 text-left text-sm leading-5 transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/25 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <span>{prompt}</span>
                  <ArrowUpRight
                    className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground motion-reduce:transition-none"
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const lastId = messages[messages.length - 1]?.id;

  return (
    <MessageScroller
      busy={isStreaming}
      label="Conversation"
      className="min-h-0 flex-1"
      contentClassName="mx-auto w-full max-w-3xl px-4 pt-8 pb-10"
    >
      <MessageGroup spacing="default" className="gap-8">
        {messages.map((message) =>
          message.role === "user" ? (
            <UserMessage key={message.id} message={message} locked={isStreaming} onEdit={onEdit} />
          ) : (
            <AssistantMessage
              key={message.id}
              message={message}
              live={isStreaming && message.id === lastId}
              onRetry={!isStreaming ? () => onRetry(message.id) : undefined}
              onPrompt={!isStreaming && message.id === lastId ? onPrompt : undefined}
            />
          )
        )}
      </MessageGroup>
    </MessageScroller>
  );
}
