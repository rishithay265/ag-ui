"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  PanelLeft,
  Plus,
  Send,
  Square,
  Activity,
  SlidersHorizontal,
  Trash2,
  Pencil,
  Wrench,
  CheckCircle2,
  Loader2,
  Database,
  Sparkles,
  MessageSquare,
  X,
  Paperclip,
  FileText,
  Copy,
  Check,
  RotateCcw,
  Mic,
  MicOff,
  Volume2,
  Sun,
  Moon,
  Download,
  Brain,
  Command,
} from "lucide-react";
import {
  ChatSession,
  ChatMessage,
  Companion,
  AGUIEventLog,
  ToolCallRecord,
  Attachment,
} from "@/lib/types";
import { DEFAULT_MODEL_ID, NEON_AI_GATEWAY_MODELS, NeonModel } from "@/lib/models";
import { BUILT_IN_COMPANIONS, DEFAULT_SYSTEM_PROMPT } from "@/lib/companions";
import { ModelSelector } from "@/components/ModelSelector";
import { CompanionModal } from "@/components/CompanionModal";
import { AGUIInspector } from "@/components/AGUIInspector";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { CommandPalette } from "@/components/CommandPalette";

const STORAGE_KEYS = {
  SESSIONS: "agui_chat_sessions_v1",
  COMPANIONS: "agui_chat_companions_v1",
};

function createNewSession(companion?: Companion | null): ChatSession {
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: companion ? `${companion.emoji} ${companion.name}` : "New Chat",
    modelId: companion?.preferredModelId || DEFAULT_MODEL_ID,
    companionId: companion?.id || null,
    systemPrompt: companion?.systemPrompt || DEFAULT_SYSTEM_PROMPT,
    messages: [],
    updatedAt: Date.now(),
  };
}

export default function AgenticChatPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const [companions, setCompanions] = useState<Companion[]>(BUILT_IN_COMPANIONS);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [events, setEvents] = useState<AGUIEventLog[]>([]);

  const [companionModalOpen, setCompanionModalOpen] = useState(false);
  const [editingCompanion, setEditingCompanion] = useState<Companion | null>(null);
  const [systemPromptModalOpen, setSystemPromptModalOpen] = useState(false);
  const [draftSystemPrompt, setDraftSystemPrompt] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState("");
  const [models, setModels] = useState<NeonModel[]>(NEON_AI_GATEWAY_MODELS);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Open sidebar by default on desktop, closed on mobile
  useEffect(() => {
    if (window.innerWidth >= 768) {
      setSidebarOpen(true);
    }
    setIsDark(document.documentElement.classList.contains("dark") || window.matchMedia("(prefers-color-scheme: dark)").matches);
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.models) && d.models.length > 0) {
          setModels(d.models);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
  };

  const handleExportMarkdown = () => {
    if (!activeSession) return;
    const md = activeSession.messages
      .map((m) => `### ${m.role === "user" ? "User" : "Assistant"}\n\n${m.content}`)
      .join("\n\n---\n\n");
    const blob = new Blob([`# ${activeSession.title}\n\n${md}`], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeSession.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVoiceInput = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = "en-US";
    recognition.interimResults = false;
    setIsListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleSpeak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#`*]/g, ""));
    window.speechSynthesis.speak(utterance);
  };

  // Hydrate from localStorage
  useEffect(() => {
    try {
      const savedCompanions = localStorage.getItem(STORAGE_KEYS.COMPANIONS);
      if (savedCompanions) {
        setCompanions(JSON.parse(savedCompanions));
      }
      const savedSessions = localStorage.getItem(STORAGE_KEYS.SESSIONS);
      if (savedSessions) {
        const parsed: ChatSession[] = JSON.parse(savedSessions);
        if (parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    const initial = createNewSession(null);
    setSessions([initial]);
    setActiveSessionId(initial.id);
  }, []);

  useEffect(() => {
    try {
      if (sessions.length > 0) {
        const sanitized = sessions.map((s) => ({
          ...s,
          messages: (s.messages || []).map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({
              ...a,
              dataUrl: a.dataUrl.length > 50000 ? "" : a.dataUrl,
            })),
          })),
        }));
        localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sanitized));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.COMPANIONS, JSON.stringify(companions));
    } catch {
      // Ignore storage quota errors
    }
  }, [companions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [sessions, activeSessionId, isStreaming]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const activeCompanion = activeSession?.companionId
    ? companions.find((c) => c.id === activeSession.companionId) || null
    : null;

  const updateActiveSession = (updater: (s: ChatSession) => ChatSession) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSessionId ? updater(s) : s))
    );
  };

  const handleNewChat = (companion?: Companion | null) => {
    const next = createNewSession(companion);
    setSessions((prev) => [next, ...prev]);
    setActiveSessionId(next.id);
  };

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const remaining = sessions.filter((s) => s.id !== id);
    if (remaining.length === 0) {
      const fresh = createNewSession(null);
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
    } else {
      setSessions(remaining);
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
    }
  };

  const handleSaveCompanion = (comp: Companion) => {
    setCompanions((prev) => {
      const exists = prev.some((c) => c.id === comp.id);
      return exists ? prev.map((c) => (c.id === comp.id ? comp : c)) : [...prev, comp];
    });
    setCompanionModalOpen(false);
    setEditingCompanion(null);
    handleNewChat(comp);
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setAttachments((prev) => [
            ...prev,
            {
              id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              mimeType: file.type || "application/octet-stream",
              dataUrl: reader.result as string,
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const handleCopyMessage = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const runStreamForMessages = async (historyMessages: ChatMessage[], assistantMsgId: string) => {
    setIsStreaming(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: activeSession.modelId,
          systemPrompt: activeSession.systemPrompt,
          knowledgeBase: activeCompanion?.knowledgeBase || [],
          demoMode: false,
          messages: historyMessages.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments,
          })),
        }),
      });

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream returned");

      const decoder = new TextDecoder();
      let buffer = "";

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

          try {
            const ev = JSON.parse(jsonStr);
            setEvents((prev) => [
              {
                id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                type: ev.type,
                timestamp: ev.timestamp || Date.now(),
                payload: ev,
              },
              ...prev.slice(0, 99),
            ]);

            if (ev.type === "REASONING_CONTENT" && ev.delta) {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, reasoning: (m.reasoning || "") + ev.delta } : m
                ),
              }));
            } else if (ev.type === "RUN_FINISHED" && ev.usage) {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        usage: {
                          promptTokens: ev.usage.prompt_tokens,
                          completionTokens: ev.usage.completion_tokens,
                          totalTokens: ev.usage.total_tokens,
                        },
                      }
                    : m
                ),
              }));
            } else if (ev.type === "TEXT_MESSAGE_CONTENT" && ev.delta) {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + ev.delta } : m
                ),
              }));
            } else if (ev.type === "TOOL_CALL_START") {
              const tc: ToolCallRecord = {
                id: ev.toolCallId,
                name: ev.toolCallName,
                args: "",
                status: "running",
              };
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, toolCalls: [...(m.toolCalls || []), tc] }
                    : m
                ),
              }));
            } else if (ev.type === "TOOL_CALL_ARGS") {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls || []).map((tc) =>
                          tc.id === ev.toolCallId ? { ...tc, args: tc.args + (ev.delta || "") } : tc
                        ),
                      }
                    : m
                ),
              }));
            } else if (ev.type === "TOOL_CALL_RESULT") {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls || []).map((tc) =>
                          tc.id === ev.toolCallId
                            ? { ...tc, result: ev.content, status: "completed" }
                            : tc
                        ),
                      }
                    : m
                ),
              }));
            } else if (ev.type === "RUN_ERROR") {
              updateActiveSession((s) => ({
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: m.content + `\n\n> **Error:** ${ev.message}` }
                    : m
                ),
              }));
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateActiveSession((s) => ({
          ...s,
          messages: s.messages.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `> **Connection Error:** ${(err as Error).message}` }
              : m
          ),
        }));
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleRetry = async (assistantMsgId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const history = activeSession.messages.slice(0, idx);
    const newAssistantId = `a_${Date.now()}`;
    const newAssistantMsg: ChatMessage = {
      id: newAssistantId,
      role: "assistant",
      content: "",
      model: activeSession.modelId,
      toolCalls: [],
      createdAt: Date.now(),
    };
    updateActiveSession((s) => ({
      ...s,
      messages: [...history, newAssistantMsg],
      updatedAt: Date.now(),
    }));
    await runStreamForMessages(history, newAssistantId);
  };

  const handleSaveEditMessage = async (userMsgId: string) => {
    if (!activeSession || isStreaming || !editingMsgText.trim()) return;
    const idx = activeSession.messages.findIndex((m) => m.id === userMsgId);
    if (idx === -1) return;
    const updatedUserMsg: ChatMessage = {
      ...activeSession.messages[idx],
      content: editingMsgText.trim(),
    };
    const history = [...activeSession.messages.slice(0, idx), updatedUserMsg];
    const newAssistantId = `a_${Date.now()}`;
    const newAssistantMsg: ChatMessage = {
      id: newAssistantId,
      role: "assistant",
      content: "",
      model: activeSession.modelId,
      toolCalls: [],
      createdAt: Date.now(),
    };
    setEditingMsgId(null);
    setEditingMsgText("");
    updateActiveSession((s) => ({
      ...s,
      messages: [...history, newAssistantMsg],
      updatedAt: Date.now(),
    }));
    await runStreamForMessages(history, newAssistantId);
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    const currentAttachments = textOverride ? [] : attachments;
    if ((!text && currentAttachments.length === 0) || !activeSession || isStreaming) return;

    setInput("");
    setAttachments([]);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      createdAt: Date.now(),
    };

    const assistantMsgId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      model: activeSession.modelId,
      toolCalls: [],
      createdAt: Date.now(),
    };

    const updatedMessages = [...activeSession.messages, userMsg];
    const isFirstMessage = activeSession.messages.length === 0;

    updateActiveSession((s) => ({
      ...s,
      title: isFirstMessage && !s.companionId ? (text || "Attachment").slice(0, 36) : s.title,
      messages: [...updatedMessages, assistantMsg],
      updatedAt: Date.now(),
    }));

    await runStreamForMessages(updatedMessages, assistantMsgId);
  };

  if (!activeSession) return null;

  const activeModel = NEON_AI_GATEWAY_MODELS.find((m) => m.id === activeSession.modelId);

  return (
    <div className="flex h-dvh w-full bg-white dark:bg-[#0b0d11] text-slate-900 dark:text-slate-100 overflow-hidden relative">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
        />
      )}

      {/* Left Sidebar */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 md:static w-72 md:w-64 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11141b] flex flex-col h-full shrink-0 shadow-xl md:shadow-none">
          <div className="p-3 flex items-center gap-2">
            <button
              onClick={() => {
                handleNewChat(null);
                if (window.innerWidth < 768) setSidebarOpen(false);
              }}
              className="flex-1 flex items-center gap-2 px-3 py-2.5 md:py-2 rounded-xl bg-white dark:bg-[#1a1f29] border border-slate-200 dark:border-slate-800 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-500" />
              <span>New Chat</span>
            </button>
            <button
              onClick={() => setSidebarOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 md:hidden cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 space-y-5">
            {/* Companions (GPTs) */}
            <div>
              <div className="flex items-center justify-between px-2 mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Companions
                </span>
                <button
                  onClick={() => {
                    setEditingCompanion(null);
                    setCompanionModalOpen(true);
                  }}
                  className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  + Create
                </button>
              </div>
              <div className="space-y-0.5">
                {companions.map((comp) => (
                  <div
                    key={comp.id}
                    onClick={() => handleNewChat(comp)}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                      activeCompanion?.id === comp.id
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm">{comp.emoji}</span>
                      <span className="truncate">{comp.name}</span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingCompanion(comp);
                        setCompanionModalOpen(true);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      title="Edit Companion"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Chat History */}
            <div>
              <div className="px-2 mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Recent Chats
                </span>
              </div>
              <div className="space-y-0.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                      s.id === activeSessionId
                        ? "bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                      <span className="truncate">{s.title}</span>
                    </div>
                    <button
                      onClick={(e) => handleDeleteSession(s.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-2 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5 font-medium">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                Neon AI Gateway
              </span>
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                AG-UI
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Bar */}
        <header className="h-14 border-b border-slate-100 dark:border-slate-800/80 px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Toggle sidebar"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <ModelSelector
              selectedModelId={activeSession.modelId}
              models={models}
              onSelect={(modelId) => updateActiveSession((s) => ({ ...s, modelId }))}
            />
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setCmdOpen(true)}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Command Palette (Cmd+K)"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="font-mono text-[10px]">⌘K</span>
            </button>

            <button
              onClick={handleExportMarkdown}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Export Markdown"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Toggle Theme"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                setDraftSystemPrompt(activeSession.systemPrompt);
                setSystemPromptModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden md:inline">System Prompt</span>
            </button>

            <button
              onClick={() => setInspectorOpen(!inspectorOpen)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                inspectorOpen
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AG-UI Inspector</span>
            </button>
          </div>
        </header>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {activeSession.messages.length === 0 ? (
              <div className="pt-12 pb-8 text-center space-y-6">
                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-3xl shadow-2xs">
                  {activeCompanion ? activeCompanion.emoji : "⚡"}
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                    {activeCompanion ? activeCompanion.name : "AG-UI Agentic Workspace"}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {activeCompanion
                      ? activeCompanion.description
                      : `Powered by Neon AI Gateway (${activeModel?.name || activeSession.modelId}) with live AG-UI tool calling and Companion knowledge bases.`}
                  </p>
                </div>

                {activeCompanion && activeCompanion.knowledgeBase.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
                    <Database className="w-3.5 h-3.5" />
                    <span>{activeCompanion.knowledgeBase.length} Knowledge Base item(s) attached</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto pt-2">
                  {(
                    activeCompanion?.starterPrompts || [
                      "Explain how AG-UI streams tool calls",
                      "Calculate (15850 - 12400) / 12400 * 100",
                      "Compare Neon AI Gateway models",
                    ]
                  ).map((prompt, idx) => (
                    <button
                      key={idx}
                      onClick={() => sendMessage(prompt)}
                      className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-left text-xs text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {msg.role === "user" ? (
                    <div className="group max-w-[85%] sm:max-w-[80%] space-y-1.5">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2">
                          {msg.attachments.map((att) =>
                            att.mimeType.startsWith("image/") ? (
                              <img
                                key={att.id}
                                src={att.dataUrl}
                                alt={att.name}
                                className="max-h-48 rounded-xl border border-slate-200 dark:border-slate-700 object-cover"
                              />
                            ) : (
                              <div
                                key={att.id}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                              >
                                <FileText className="w-3.5 h-3.5 text-emerald-500" />
                                <span className="truncate max-w-[160px]">{att.name}</span>
                              </div>
                            )
                          )}
                        </div>
                      )}
                      {editingMsgId === msg.id ? (
                        <div className="w-full min-w-[260px] sm:min-w-[380px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2">
                          <textarea
                            rows={3}
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
                            autoFocus
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setEditingMsgId(null)}
                              className="px-3 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleSaveEditMessage(msg.id)}
                              className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-slate-900 cursor-pointer"
                            >
                              Save &amp; Send
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {msg.content && (
                            <div className="px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white text-[15px] leading-relaxed">
                              {msg.content}
                            </div>
                          )}
                          <div className="flex justify-end gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Copy message"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => {
                                setEditingMsgId(msg.id);
                                setEditingMsgText(msg.content);
                              }}
                              disabled={isStreaming}
                              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                              title="Edit message"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="w-full space-y-3">
                      {/* Tool Calls */}
                      {msg.toolCalls && msg.toolCalls.length > 0 && (
                        <div className="space-y-1.5">
                          {msg.toolCalls.map((tc) => (
                            <details
                              key={tc.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11141b] text-xs overflow-hidden"
                            >
                              <summary className="flex items-center justify-between px-3 py-2 cursor-pointer select-none">
                                <div className="flex items-center gap-2">
                                  <Wrench className="w-3.5 h-3.5 text-amber-500" />
                                  <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                                    {tc.name}
                                  </span>
                                </div>
                                {tc.status === "running" ? (
                                  <Loader2 className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                )}
                              </summary>
                              <div className="px-3 py-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5 font-mono text-[11px] text-slate-500">
                                {tc.args && (
                                  <div>
                                    <span className="text-slate-400">args: </span>
                                    {tc.args}
                                  </div>
                                )}
                                {tc.result && (
                                  <div className="text-slate-600 dark:text-slate-300 break-all">
                                    <span className="text-slate-400">result: </span>
                                    {tc.result}
                                  </div>
                                )}
                              </div>
                            </details>
                          ))}
                        </div>
                      )}

                      {/* Reasoning Block */}
                      {msg.reasoning && (
                        <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11141b] text-xs overflow-hidden">
                          <summary className="flex items-center gap-2 px-3 py-2 cursor-pointer select-none text-slate-500">
                            <Brain className="w-3.5 h-3.5 text-purple-500" />
                            <span>Reasoning</span>
                          </summary>
                          <div className="px-3 py-2 border-t border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400 whitespace-pre-wrap">
                            {msg.reasoning}
                          </div>
                        </details>
                      )}

                      {/* Assistant Markdown */}
                      {msg.content ? (
                        <div className="group space-y-1.5">
                          <MarkdownRenderer content={msg.content} />
                          <div className="flex items-center justify-between pt-0.5">
                            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => handleCopyMessage(msg.id, msg.content)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title="Copy response"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    <span className="text-emerald-500">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => handleRetry(msg.id)}
                                disabled={isStreaming}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                                title="Retry response"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Retry</span>
                              </button>
                              <button
                                onClick={() => handleSpeak(msg.content)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title="Read aloud"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {msg.usage?.totalTokens && (
                              <span className="text-[10px] font-mono text-slate-400">
                                {msg.usage.totalTokens} tok
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        isStreaming && (
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                            <span>Thinking...</span>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Bottom Composer */}
        <div className="px-3 sm:px-4 pb-4 sm:pb-5 pt-2 shrink-0">
          <div className="max-w-3xl mx-auto">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="relative group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    {att.mimeType.startsWith("image/") ? (
                      <img src={att.dataUrl} alt={att.name} className="w-8 h-8 rounded-lg object-cover" />
                    ) : (
                      <FileText className="w-4 h-4 text-emerald-500" />
                    )}
                    <span className="max-w-[120px] truncate text-slate-700 dark:text-slate-300">
                      {att.name}
                    </span>
                    <button
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      className="p-0.5 rounded-full text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#141820] shadow-xs focus-within:ring-2 focus-within:ring-emerald-500/30 transition-shadow">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={`Message ${activeCompanion ? activeCompanion.name : activeModel?.name || "Agent"}...`}
                className="w-full px-4 pt-3.5 pb-11 bg-transparent text-[15px] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none resize-none max-h-44"
              />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Attach image, PDF, audio, or video"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,audio/*,video/*"
                    onChange={handleFileAttach}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={handleVoiceInput}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isListening
                        ? "text-red-500 bg-red-500/10"
                        : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    }`}
                    title="Voice input"
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-emerald-500" />
                    <span className="hidden sm:inline">Neon AI Gateway</span>
                  </span>
                </div>

                {isStreaming ? (
                  <button
                    onClick={handleStop}
                    className="p-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                    title="Stop generating"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    onClick={() => sendMessage()}
                    disabled={!input.trim() && attachments.length === 0}
                    className="p-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-30 hover:opacity-90 transition-opacity cursor-pointer"
                    title="Send message"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Right AG-UI Inspector */}
      {inspectorOpen && (
        <>
          <div
            onClick={() => setInspectorOpen(false)}
            className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs lg:hidden"
          />
          <div className="fixed inset-y-0 right-0 z-40 lg:static h-full shadow-xl lg:shadow-none">
            <AGUIInspector events={events} onClear={() => setEvents([])} />
          </div>
        </>
      )}

      {/* Modals */}
      {companionModalOpen && (
        <CompanionModal
          initialCompanion={editingCompanion}
          onClose={() => {
            setCompanionModalOpen(false);
            setEditingCompanion(null);
          }}
          onSave={handleSaveCompanion}
        />
      )}

      {systemPromptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141820] shadow-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              System Prompt
            </h2>
            <textarea
              rows={5}
              value={draftSystemPrompt}
              onChange={(e) => setDraftSystemPrompt(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setSystemPromptModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  updateActiveSession((s) => ({ ...s, systemPrompt: draftSystemPrompt }));
                  setSystemPromptModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-slate-900 dark:bg-white text-white dark:text-slate-900 cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        models={models}
        companions={companions}
        onSelectModel={(modelId) => updateActiveSession((s) => ({ ...s, modelId }))}
        onSelectCompanion={(c) => handleNewChat(c)}
        onNewChat={() => handleNewChat(null)}
        onToggleInspector={() => setInspectorOpen((p) => !p)}
        onToggleTheme={toggleTheme}
        onExportMarkdown={handleExportMarkdown}
      />
    </div>
  );
}
