"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AGUIEventLog,
  Attachment,
  ChatMessage,
  ChatSession,
  Companion,
  GatewaySettings,
  ToolCallRecord,
} from "@/lib/types";
import { DEFAULT_MODEL_ID } from "@/lib/models";
import { BUILT_IN_COMPANIONS, DEFAULT_SYSTEM_PROMPT } from "@/lib/companions";
import { MAX_BINARY_CHARS, isBinary } from "@/lib/attachments";
import { useToast } from "./providers";

/** A chat in the sidebar. Its messages load the first time it is opened. */
export type WorkspaceSession = ChatSession & { loaded: boolean; stored: boolean };

const SETTINGS_KEY = "agui_chat_settings_v1";
const DEFAULT_SETTINGS: GatewaySettings = {
  apiKey: "",
  baseUrl: "",
  demoMode: true,
};

const uid = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function draftSession(companion?: Companion | null): WorkspaceSession {
  return {
    id: uid("chat"),
    title: companion ? companion.name : "New chat",
    modelId: companion?.preferredModelId || DEFAULT_MODEL_ID,
    companionId: companion?.id || null,
    systemPrompt: companion?.systemPrompt || DEFAULT_SYSTEM_PROMPT,
    messages: [],
    updatedAt: Date.now(),
    loaded: true,
    stored: false,
  };
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), {
      status: res.status,
      code: data.code as string | undefined,
    });
  }
  return data as T;
}

export function useWorkspace() {
  const { toast } = useToast();
  const [sessions, setSessions] = useState<WorkspaceSession[]>(() => [draftSession(null)]);
  const [activeId, setActiveId] = useState<string>(() => "");
  const [userCompanions, setUserCompanions] = useState<Companion[]>([]);
  const [settings, setSettingsState] = useState<GatewaySettings>(DEFAULT_SETTINGS);
  const [events, setEvents] = useState<AGUIEventLog[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  /** "on": chats are saved to Neon. "off": the database is not configured or failed. */
  const [storage, setStorage] = useState<"unknown" | "on" | "off">("unknown");
  const [storageMessage, setStorageMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const companions = useMemo(() => [...BUILT_IN_COMPANIONS, ...userCompanions], [userCompanions]);
  const active = sessions.find((s) => s.id === activeId) ?? sessions[0];
  const activeCompanion = active?.companionId
    ? companions.find((c) => c.id === active.companionId) ?? null
    : null;

  const noteStorageFailure = useCallback((err: unknown) => {
    const e = err as { code?: string; message?: string };
    setStorage("off");
    setStorageMessage(
      e.code === "database_not_configured"
        ? "Chats are not being saved yet: the Neon database connection is not configured."
        : "Chats are not being saved: the database request failed."
    );
  }, []);

  // Load this user's chats, companions and local gateway settings.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) {
        const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
        // Earlier versions saved a placeholder address that does not exist.
        if (parsed.baseUrl === "https://ai-gateway.neon.tech/v1") parsed.baseUrl = "";
        setSettingsState(parsed);
      }
    } catch {
      // Storage blocked: the defaults stand.
    }
    let cancelled = false;
    (async () => {
      try {
        const [s, c] = await Promise.all([
          api<{ sessions: Omit<ChatSession, "messages">[] }>("/api/sessions"),
          api<{ companions: Companion[] }>("/api/companions"),
        ]);
        if (cancelled) return;
        setStorage("on");
        setUserCompanions(c.companions);
        setSessions((drafts) => [
          ...drafts.filter((d) => !d.stored),
          ...s.sessions.map((row) => ({ ...row, messages: [], loaded: false, stored: true })),
        ]);
      } catch (err) {
        if (!cancelled) noteStorageFailure(err);
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [noteStorageFailure]);

  const patchSession = useCallback((id: string, updater: (s: WorkspaceSession) => WorkspaceSession) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? updater(s) : s)));
  }, []);

  const selectSession = useCallback(
    async (id: string) => {
      setActiveId(id);
      const target = sessions.find((s) => s.id === id);
      if (!target || target.loaded) return;
      try {
        const { session } = await api<{ session: ChatSession }>(`/api/sessions/${id}`);
        patchSession(id, (s) => ({ ...s, ...session, loaded: true, stored: true }));
      } catch (err) {
        toast({ title: "That chat could not be opened", description: (err as Error).message, status: "error" });
      }
    },
    [sessions, patchSession, toast]
  );

  const newChat = useCallback((companion?: Companion | null) => {
    const next = draftSession(companion);
    // One empty draft at a time: an unused draft is replaced, not stacked.
    setSessions((prev) => [next, ...prev.filter((s) => s.stored || s.messages.length > 0)]);
    setActiveId(next.id);
  }, []);

  const deleteSession = useCallback(
    async (id: string) => {
      const target = sessions.find((s) => s.id === id);
      const remaining = sessions.filter((s) => s.id !== id);
      const fallback = remaining[0] ?? draftSession(null);
      setSessions(remaining.length > 0 ? remaining : [fallback]);
      if (id === (active?.id ?? "")) setActiveId(fallback.id);
      if (target?.stored) {
        try {
          await api(`/api/sessions/${id}`, { method: "DELETE" });
        } catch (err) {
          toast({ title: "The chat was not deleted", description: (err as Error).message, status: "error" });
        }
      }
    },
    [sessions, active, toast]
  );

  const updateSessionMeta = useCallback(
    (id: string, patch: Partial<Pick<ChatSession, "title" | "modelId" | "systemPrompt">>) => {
      const target = sessions.find((s) => s.id === id);
      patchSession(id, (s) => ({ ...s, ...patch }));
      if (target?.stored) {
        api(`/api/sessions/${id}`, { method: "PATCH", body: JSON.stringify(patch) }).catch(noteStorageFailure);
      }
    },
    [sessions, patchSession, noteStorageFailure]
  );

  const saveCompanion = useCallback(
    async (companion: Companion) => {
      const record = { ...companion, isBuiltIn: false };
      setUserCompanions((prev) =>
        prev.some((c) => c.id === record.id) ? prev.map((c) => (c.id === record.id ? record : c)) : [...prev, record]
      );
      try {
        await api("/api/companions", { method: "POST", body: JSON.stringify(record) });
        toast({ title: `${record.name} saved`, status: "success" });
      } catch (err) {
        noteStorageFailure(err);
        toast({
          title: "The companion was not saved to your account",
          description: (err as Error).message,
          status: "error",
        });
      }
      return record;
    },
    [toast, noteStorageFailure]
  );

  const deleteCompanion = useCallback(
    async (id: string) => {
      setUserCompanions((prev) => prev.filter((c) => c.id !== id));
      try {
        await api(`/api/companions/${id}`, { method: "DELETE" });
      } catch (err) {
        toast({ title: "The companion was not deleted", description: (err as Error).message, status: "error" });
      }
    },
    [toast]
  );

  const setSettings = useCallback((next: GatewaySettings) => {
    setSettingsState(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked: the settings last for this visit.
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const send = useCallback(
    async (raw: string, attachments: Attachment[] = [], replaceFrom?: string) => {
      const text = raw.trim();
      if ((!text && attachments.length === 0) || !active || isStreaming) return;
      const sessionId = active.id;
      const userMsg: ChatMessage = {
        id: uid("u"),
        role: "user",
        content: text,
        attachments: attachments.length ? attachments : undefined,
        createdAt: Date.now(),
      };
      const assistantId = uid("a");
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        model: active.modelId,
        toolCalls: [],
        createdAt: Date.now() + 1,
      };
      const cut = replaceFrom ? active.messages.findIndex((m) => m.id === replaceFrom) : -1;
      const earlier = cut >= 0 ? active.messages.slice(0, cut) : active.messages;
      const history = [...earlier, userMsg];
      const title = earlier.length === 0 && !active.companionId ? (text || attachments[0]?.name || "New chat").slice(0, 60) : active.title;

      patchSession(sessionId, (s) => ({
        ...s,
        title,
        messages: [...history, assistantMsg],
        updatedAt: Date.now(),
      }));
      // The newest chat moves to the top of the list.
      setSessions((prev) => {
        const current = prev.find((s) => s.id === sessionId);
        return current ? [current, ...prev.filter((s) => s.id !== sessionId)] : prev;
      });

      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) =>
        patchSession(sessionId, (s) => ({
          ...s,
          messages: s.messages.map((m) => (m.id === assistantId ? fn(m) : m)),
        }));

      // Images and PDFs from earlier turns go along while they fit; the newest are kept first.
      let budget = MAX_BINARY_CHARS;
      const outgoing = [...history]
        .reverse()
        .map((m) => {
          const kept: Attachment[] = [];
          let note = "";
          for (const a of m.role === "user" ? (m.attachments ?? []) : []) {
            if (!isBinary(a) || a.data.length <= budget) {
              if (isBinary(a)) budget -= a.data.length;
              kept.push(a);
            } else {
              note += `\n\n[Earlier attachment not resent: ${a.name}]`;
            }
          }
          return { role: m.role, content: m.content + note, attachments: kept.length ? kept : undefined };
        })
        .reverse();

      setIsStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model: active.modelId,
            systemPrompt: active.systemPrompt,
            knowledgeBase: activeCompanion?.knowledgeBase || [],
            apiKey: settings.apiKey,
            baseUrl: settings.baseUrl,
            demoMode: settings.demoMode,
            session: { id: sessionId, title, companionId: active.companionId },
            userMessageId: userMsg.id,
            assistantMessageId: assistantId,
            replaceFromMessageId: cut >= 0 ? replaceFrom : undefined,
            messages: outgoing,
          }),
        });
        if (res.status === 401) {
          window.location.assign("/auth/sign-in");
          return;
        }
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `The request failed (${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let saved = true;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;
            let ev: Record<string, unknown> & { type: string };
            try {
              ev = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            setEvents((prev) => [
              {
                id: uid("ev"),
                type: ev.type,
                timestamp: (ev.timestamp as number) || Date.now(),
                payload:
                  ev.name === "image"
                    ? { ...ev, value: { ...(ev.value as Attachment), data: "(image data omitted)" } }
                    : ev,
              },
              ...prev.slice(0, 199),
            ]);

            if (ev.type === "TEXT_MESSAGE_CONTENT" && typeof ev.delta === "string") {
              const delta = ev.delta;
              patchAssistant((m) => ({ ...m, content: m.content + delta }));
            } else if (ev.type === "TOOL_CALL_START") {
              const tc: ToolCallRecord = {
                id: String(ev.toolCallId),
                name: String(ev.toolCallName),
                args: "",
                status: "running",
              };
              patchAssistant((m) => ({ ...m, toolCalls: [...(m.toolCalls || []), tc] }));
            } else if (ev.type === "TOOL_CALL_ARGS") {
              patchAssistant((m) => ({
                ...m,
                toolCalls: (m.toolCalls || []).map((tc) =>
                  tc.id === ev.toolCallId ? { ...tc, args: tc.args + String(ev.delta ?? "") } : tc
                ),
              }));
            } else if (ev.type === "TOOL_CALL_RESULT") {
              patchAssistant((m) => ({
                ...m,
                toolCalls: (m.toolCalls || []).map((tc) =>
                  tc.id === ev.toolCallId ? { ...tc, result: String(ev.content ?? ""), status: "completed" } : tc
                ),
              }));
            } else if (ev.type === "RUN_ERROR") {
              patchAssistant((m) => ({ ...m, content: `${m.content}\n\n> **Error:** ${String(ev.message)}` }));
            } else if (ev.type === "CUSTOM" && ev.name === "image" && ev.value) {
              const image = ev.value as Attachment;
              patchAssistant((m) => ({ ...m, attachments: [...(m.attachments ?? []), image] }));
            } else if (ev.type === "CUSTOM" && ev.name === "suggestions" && Array.isArray(ev.value)) {
              const value = (ev.value as unknown[]).filter((x): x is string => typeof x === "string");
              patchAssistant((m) => ({ ...m, suggestions: value }));
            } else if (ev.type === "CUSTOM" && ev.name === "storage_notice") {
              saved = false;
              setStorage("off");
              setStorageMessage(String(ev.value));
            }
          }
        }
        if (saved) {
          setStorage("on");
          setStorageMessage(null);
          patchSession(sessionId, (s) => ({ ...s, stored: true }));
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          patchAssistant((m) => ({ ...m, content: `> **Connection error:** ${(err as Error).message}` }));
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [active, activeCompanion, isStreaming, settings, patchSession]
  );

  /** Replace a sent message with new text and run the agent again from there. */
  const editMessage = useCallback(
    (messageId: string, text: string) => {
      const original = active?.messages.find((m) => m.id === messageId && m.role === "user");
      if (original) void send(text, original.attachments ?? [], messageId);
    },
    [active, send]
  );

  /** Run the agent again for the user message that led to this reply. */
  const retry = useCallback(
    (assistantMessageId: string) => {
      const list = active?.messages ?? [];
      const at = list.findIndex((m) => m.id === assistantMessageId);
      const prompt = at > 0 ? list[at - 1] : undefined;
      if (prompt?.role === "user") void send(prompt.content, prompt.attachments ?? [], prompt.id);
    },
    [active, send]
  );

  return {
    editMessage,
    retry,
    sessions,
    active,
    activeCompanion,
    companions,
    settings,
    events,
    isStreaming,
    loadingHistory,
    storage,
    storageMessage,
    selectSession,
    newChat,
    deleteSession,
    updateSessionMeta,
    saveCompanion,
    deleteCompanion,
    setSettings,
    clearEvents: () => setEvents([]),
    send,
    stop,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
