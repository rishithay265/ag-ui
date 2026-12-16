"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Activity,
  Bot,
  ChevronsUpDown,
  Cpu,
  LogOut,
  MessageSquare,
  FileText,
  MoreHorizontal,
  Paperclip,
  PanelLeft,
  Pencil,
  Plus,
  ScrollText,
  Search,
  Settings2,
  SquarePen,
  SunMoon,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { BUILT_IN_CATALOG, findModel, type CatalogModel } from "@/lib/model-catalog";
import type { Attachment, Companion } from "@/lib/types";
import { MAX_ATTACHMENTS, MAX_BINARY_CHARS, isBinary } from "@/lib/attachments";
import { readAttachment } from "@/lib/read-attachment";
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarFooter,
  AnimatedSidebarGroup,
  AnimatedSidebarGroupContent,
  AnimatedSidebarGroupLabel,
  AnimatedSidebarHeader,
  AnimatedSidebarInset,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarProvider,
  AnimatedSidebarTrigger,
} from "@/components/motion/animated-sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/motion/dropdown-menu";
import { CommandPalette, type CommandItem } from "@/components/motion/command-palette";
import { ThemeToggle } from "@/components/motion/theme-toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/motion/tooltip";
import { Button } from "@/components/motion/button";
import { PromptInput } from "@/components/agents/prompt-input";
import { ContextMeter } from "@/components/agents/context-meter";
import { cn } from "@/lib/utils";
import { CompanionDialog, SettingsDialog, SystemPromptDialog } from "./dialogs";
import { Inspector } from "./inspector";
import { Logo } from "./logo";
import { Thread } from "./thread";
import { ModelPicker } from "./model-picker";
import { ImageViewerProvider } from "./image-viewer";
import { useToast } from "./providers";
import { useWorkspace } from "./use-workspace";

export type WorkspaceUser = { name: string; email: string; image: string | null };

/** The gateway's own model list, with the built-in list until it arrives or if it fails. */
function useModels(apiKey: string, baseUrl: string) {
  const [state, setState] = useState<{ models: CatalogModel[]; source: "gateway" | "built-in"; loading: boolean }>({
    models: BUILT_IN_CATALOG,
    source: "built-in",
    loading: true,
  });
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const headers: Record<string, string> = {};
    if (apiKey.trim()) {
      headers["x-gateway-key"] = apiKey.trim();
      if (baseUrl.trim()) headers["x-gateway-base"] = baseUrl.trim();
    }
    fetch("/api/models", { headers })
      .then((r) => r.json())
      .then((data: { models?: CatalogModel[]; source?: "gateway" | "built-in" }) => {
        if (cancelled) return;
        setState({
          models: data.models?.length ? data.models : BUILT_IN_CATALOG,
          source: data.source ?? "built-in",
          loading: false,
        });
      })
      .catch(() => !cancelled && setState({ models: BUILT_IN_CATALOG, source: "built-in", loading: false }));
    return () => {
      cancelled = true;
    };
  }, [apiKey, baseUrl]);
  return state;
}

const tokens = (text: string) => Math.ceil(text.length / 4);

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function Workspace({ user }: { user: WorkspaceUser }) {
  const ws = useWorkspace();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { toast } = useToast();
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [companionDialog, setCompanionDialog] = useState<{ open: boolean; companion: Companion | null }>({
    open: false,
    companion: null,
  });

  const { active, activeCompanion } = ws;
  const catalog = useModels(ws.settings.apiKey, ws.settings.baseUrl);
  const contextLimit = (id: string) => findModel(catalog.models, id)?.context ?? 200_000;
  const chatImages = useMemo(
    () => (active?.messages ?? []).flatMap((m) => (m.attachments ?? []).filter((a) => a.kind === "image")),
    [active?.messages]
  );
  const chats = ws.sessions.filter((s) => s.stored || s.messages.length > 0);
  const firstName = user.name.split(/\s+/)[0];

  const signOut = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };

  const send = (text: string) => {
    setDraft("");
    setAttachments([]);
    void ws.send(text, attachments);
  };

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const next = [...attachments];
    for (const file of files) {
      if (next.length >= MAX_ATTACHMENTS) {
        toast({ title: `You can attach up to ${MAX_ATTACHMENTS} files to a message`, status: "error" });
        break;
      }
      const result = await readAttachment(file);
      if ("error" in result) {
        toast({ title: "File not attached", description: result.error, status: "error" });
        continue;
      }
      const binary = [...next, result.attachment].filter(isBinary).reduce((sum, a) => sum + a.data.length, 0);
      if (binary > MAX_BINARY_CHARS) {
        toast({
          title: "File not attached",
          description: `${file.name} would take this message over the size limit for images and PDFs.`,
          status: "error",
        });
        continue;
      }
      next.push(result.attachment);
    }
    setAttachments(next);
    if (fileRef.current) fileRef.current.value = "";
  };

  const segments = useMemo(
    () => [
      { key: "system", label: "System prompt", tokens: tokens(active?.systemPrompt ?? "") },
      {
        key: "knowledge",
        label: "Knowledge base",
        tokens: (activeCompanion?.knowledgeBase ?? []).reduce((sum, item) => sum + tokens(item.content), 0),
      },
      {
        key: "messages",
        label: "Messages",
        tokens: (active?.messages ?? []).reduce((sum, m) => sum + tokens(m.content), 0),
      },
      { key: "draft", label: "Draft", tokens: tokens(draft) },
    ],
    [active?.systemPrompt, active?.messages, activeCompanion, draft]
  );

  const commands = useMemo<CommandItem[]>(
    () => [
      { id: "new", label: "New chat", group: "Actions", icon: SquarePen, onSelect: () => ws.newChat(null) },
      {
        id: "new-companion",
        label: "New companion",
        group: "Actions",
        icon: Plus,
        onSelect: () => setCompanionDialog({ open: true, companion: null }),
      },
      {
        id: "events",
        label: inspectorOpen ? "Hide protocol events" : "Show protocol events",
        group: "Actions",
        icon: Activity,
        onSelect: () => setInspectorOpen((v) => !v),
      },
      {
        id: "prompt",
        label: "Edit system prompt",
        group: "Actions",
        icon: ScrollText,
        onSelect: () => setPromptOpen(true),
      },
      {
        id: "settings",
        label: "Gateway settings",
        group: "Actions",
        icon: Settings2,
        onSelect: () => setSettingsOpen(true),
      },
      {
        id: "theme",
        label: resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        group: "Actions",
        icon: SunMoon,
        onSelect: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
      },
      { id: "sign-out", label: "Sign out", group: "Actions", icon: LogOut, onSelect: () => void signOut() },
      ...ws.companions.map((c) => ({
        id: `companion-${c.id}`,
        label: `Chat with ${c.name}`,
        group: "Companions",
        icon: Bot,
        keywords: [c.description],
        onSelect: () => ws.newChat(c),
      })),
      ...chats.slice(0, 40).map((s) => ({
        id: `chat-${s.id}`,
        label: s.title,
        group: "Chats",
        icon: MessageSquare,
        onSelect: () => void ws.selectSession(s.id),
      })),
      ...catalog.models.map((m) => ({
        id: `model-${m.id}`,
        label: `Use ${m.name}`,
        group: "Models",
        icon: Cpu,
        keywords: [m.provider, m.id],
        onSelect: () => active && ws.updateSessionMeta(active.id, { modelId: m.id }),
      })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ws.companions, ws.sessions, active?.id, inspectorOpen, resolvedTheme, catalog.models]
  );

  if (!active) return null;

  return (
    <AnimatedSidebarProvider className="h-dvh overflow-hidden" style={{ "--sidebar-width": "17.5rem" }}>
      <AnimatedSidebar collapsible="offcanvas" ariaLabel="Chats and companions">
        <AnimatedSidebarHeader className="gap-3">
          <div className="flex h-9 items-center gap-2.5 px-2">
            <Logo className="size-6" />
            <span className="text-[15px] font-semibold tracking-tight">Agentic Chat</span>
          </div>
          <AnimatedSidebarMenu>
            <AnimatedSidebarMenuItem>
              <AnimatedSidebarMenuButton icon={<SquarePen />} onSelect={() => ws.newChat(null)}>
                New chat
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
            <AnimatedSidebarMenuItem>
              <AnimatedSidebarMenuButton
                icon={<Search />}
                badge={<kbd className="font-mono text-[13px] text-muted-foreground">⌘K</kbd>}
                closeOnSelect
                onSelect={() => setPaletteOpen(true)}
              >
                Search
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          </AnimatedSidebarMenu>
        </AnimatedSidebarHeader>

        <AnimatedSidebarContent>
          <AnimatedSidebarGroup>
            <AnimatedSidebarGroupLabel>Companions</AnimatedSidebarGroupLabel>
            <AnimatedSidebarGroupContent>
              <AnimatedSidebarMenu>
                {ws.companions.map((c) => (
                  <AnimatedSidebarMenuItem key={c.id} className="group/row relative">
                    <AnimatedSidebarMenuButton
                      icon={
                        <span aria-hidden className="text-base leading-none">
                          {c.emoji}
                        </span>
                      }
                      onSelect={() => ws.newChat(c)}
                      className={cn(!c.isBuiltIn && "pr-10")}
                    >
                      {c.name}
                    </AnimatedSidebarMenuButton>
                    {!c.isBuiltIn && (
                      <button
                        type="button"
                        aria-label={`Edit ${c.name}`}
                        onClick={() => setCompanionDialog({ open: true, companion: c })}
                        className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:opacity-100"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    )}
                  </AnimatedSidebarMenuItem>
                ))}
                <AnimatedSidebarMenuItem>
                  <AnimatedSidebarMenuButton
                    icon={<Plus />}
                    onSelect={() => setCompanionDialog({ open: true, companion: null })}
                    className="text-muted-foreground"
                  >
                    New companion
                  </AnimatedSidebarMenuButton>
                </AnimatedSidebarMenuItem>
              </AnimatedSidebarMenu>
            </AnimatedSidebarGroupContent>
          </AnimatedSidebarGroup>

          <AnimatedSidebarGroup>
            <AnimatedSidebarGroupLabel>Your chats</AnimatedSidebarGroupLabel>
            <AnimatedSidebarGroupContent>
              {ws.loadingHistory ? (
                <ul aria-label="Loading chats" className="grid gap-1.5 px-2 py-1">
                  {[72, 56, 64].map((w) => (
                    <li key={w} className="h-7 animate-pulse rounded-md bg-muted" style={{ width: `${w}%` }} />
                  ))}
                </ul>
              ) : chats.length === 0 ? (
                <p className="px-2 py-1 text-[13px] leading-5 text-muted-foreground">
                  Chats you start are listed here and saved to your account.
                </p>
              ) : (
                <AnimatedSidebarMenu>
                  {chats.map((s) => (
                    <AnimatedSidebarMenuItem key={s.id} className="group/row relative">
                      <AnimatedSidebarMenuButton
                        isActive={s.id === active.id}
                        onSelect={() => void ws.selectSession(s.id)}
                        className="pr-10"
                      >
                        {s.title}
                      </AnimatedSidebarMenuButton>
                      <button
                        type="button"
                        aria-label={`Delete chat: ${s.title}`}
                        onClick={() => void ws.deleteSession(s.id)}
                        className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-accent hover:text-destructive focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </AnimatedSidebarMenuItem>
                  ))}
                </AnimatedSidebarMenu>
              )}
            </AnimatedSidebarGroupContent>
          </AnimatedSidebarGroup>
        </AnimatedSidebarContent>

        <AnimatedSidebarFooter>
          <DropdownMenu>
            <DropdownMenuTrigger>
              <button
                type="button"
                className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground"
                >
                  {initials(user.name)}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-sm font-medium">{user.name}</span>
                  <span className="truncate text-[13px] text-muted-foreground">{user.email}</span>
                </span>
                <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start">
              <DropdownMenuLabel>Account</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>Gateway settings</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
                {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOut()}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </AnimatedSidebarFooter>
      </AnimatedSidebar>

      <AnimatedSidebarInset className="h-dvh min-h-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
          <AnimatedSidebarTrigger className="text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <PanelLeft className="size-4" aria-hidden />
          </AnimatedSidebarTrigger>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {activeCompanion && (
              <span aria-hidden className="text-base leading-none">
                {activeCompanion.emoji}
              </span>
            )}
            <p className="truncate text-sm font-medium">{active.title}</p>
            {ws.settings.demoMode && (
              <Tooltip>
<TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="hidden shrink-0 rounded-full border border-border px-2 py-0.5 font-mono text-[13px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:block"
                >
                  demo agent
                </button>
              </TooltipTrigger>
<TooltipContent>Replies come from the built-in demo agent. Change this in gateway settings.</TooltipContent>
</Tooltip>
            )}
          </div>
          <Tooltip>
<TooltipTrigger asChild>
            <Button
              variant={inspectorOpen ? "secondary" : "ghost"}
              size="icon"
              aria-label="Protocol events"
              aria-pressed={inspectorOpen}
              onClick={() => setInspectorOpen((v) => !v)}
            >
              <Activity className="size-4" />
            </Button>
          </TooltipTrigger>
<TooltipContent>Protocol events</TooltipContent>
</Tooltip>
          <ThemeToggle variant="circle" className="hidden sm:inline-flex" />
          <DropdownMenu>
            <DropdownMenuTrigger>
              <Button variant="ghost" size="icon" aria-label="Chat options">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setPromptOpen(true)}>Edit system prompt</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>Gateway settings</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem tone="destructive" onSelect={() => void ws.deleteSession(active.id)}>
                Delete chat
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {ws.storage === "off" && ws.storageMessage && (
          <div
            role="status"
            className="flex shrink-0 items-start gap-2.5 border-b border-border bg-warning/10 px-4 py-2.5 text-[13px] leading-5"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p>{ws.storageMessage}</p>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <section
            aria-label="Chat"
            className="flex min-w-0 flex-1 flex-col"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }}
            onDrop={(e) => {
              if (e.dataTransfer.files.length === 0) return;
              e.preventDefault();
              void addFiles(Array.from(e.dataTransfer.files));
            }}
          >
            <ImageViewerProvider
              images={chatImages}
              useInPrompt={(image) => {
                setAttachments((list) =>
                  list.some((x) => x.data === image.data)
                    ? list
                    : [...list, { ...image, id: `att_${crypto.randomUUID()}` }]
                );
                document.querySelector<HTMLTextAreaElement>("form textarea")?.focus();
              }}
            >
            <Thread
                messages={active.messages}
                companion={activeCompanion}
                isStreaming={ws.isStreaming}
                loading={!active.loaded}
                firstName={firstName}
                onPrompt={send}
                onRetry={ws.retry}
                onEdit={ws.editMessage}
                catalog={catalog.models}
              />
            </ImageViewerProvider>
            <div className="shrink-0 px-3 pb-3 sm:px-4 sm:pb-4">
              <div className="mx-auto w-full max-w-3xl">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,text/*,.md,.csv,.json,.sql,.ts,.tsx,.js,.py,.yaml,.yml,.log"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Attach files"
                  onChange={(e) => void addFiles(Array.from(e.target.files ?? []))}
                />
                {attachments.length > 0 && (
                  <ul aria-label="Attached files" className="mb-2 flex flex-wrap gap-2">
                    {attachments.map((a) => (
                      <li
                        key={a.id}
                        className="flex h-12 max-w-56 items-center gap-2 rounded-xl border border-border bg-card py-1 pr-1 pl-1.5"
                      >
                        {a.kind === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={a.data} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                            <FileText className="size-4 text-muted-foreground" aria-hidden />
                          </span>
                        )}
                        <span className="min-w-0 truncate text-[13px]">{a.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${a.name}`}
                          onClick={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <X className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <PromptInput
                  allowEmpty={attachments.length > 0}
                  onPaste={(e) => {
                    const files = Array.from(e.clipboardData.files);
                    if (files.length === 0) return;
                    e.preventDefault();
                    void addFiles(files);
                  }}
                  value={draft}
                  onValueChange={setDraft}
                  actions={[
                    {
                      value: "attach",
                      label: "Attach files",
                      description: "Images, PDFs and text files",
                      icon: <Paperclip />,
                    },
                    {
                      value: "prompt",
                      label: "Edit system prompt",
                      description: "Instructions for this chat",
                      icon: <ScrollText />,
                    },
                    {
                      value: "companion",
                      label: "New companion",
                      description: "Save an agent with its own knowledge",
                      icon: <Bot />,
                    },
                    {
                      value: "settings",
                      label: "Gateway settings",
                      description: "API key, base URL and demo agent",
                      icon: <Settings2 />,
                    },
                  ]}
                  onAction={(action) => {
                    if (action === "attach") fileRef.current?.click();
                    if (action === "prompt") setPromptOpen(true);
                    if (action === "companion") setCompanionDialog({ open: true, companion: null });
                    if (action === "settings") setSettingsOpen(true);
                  }}
                  leadingAction={
                    <>
                      <ContextMeter segments={segments} limit={contextLimit(active.modelId)} />
                      <ModelPicker
                        models={catalog.models}
                        value={active.modelId}
                        onChange={(modelId) => ws.updateSessionMeta(active.id, { modelId })}
                        source={catalog.source}
                        loading={catalog.loading}
                        disabled={ws.isStreaming}
                      />
                    </>
                  }
                  onSubmit={(value) => send(value)}
                  loading={ws.isStreaming}
                  onStop={ws.stop}
                  minRows={1}
                  labels={{ placeholder: activeCompanion ? `Message ${activeCompanion.name}` : "Ask the agent anything" }}
                />
                <p className="mt-2 hidden text-center text-[13px] text-muted-foreground sm:block">
                  Token counts are estimates. Check anything important the agent tells you.
                </p>
              </div>
            </div>
          </section>

          {inspectorOpen && (
            <div className="fixed inset-0 z-40 lg:static lg:z-auto lg:w-[22.5rem] lg:shrink-0 lg:border-l lg:border-border">
              <Inspector events={ws.events} onClear={ws.clearEvents} onClose={() => setInspectorOpen(false)} />
            </div>
          )}
        </div>
      </AnimatedSidebarInset>

      <CommandPalette
        items={commands}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        placeholder="Search chats, companions, models and actions"
        recent="agui_chat_recent_commands"
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={ws.settings} onSave={ws.setSettings} />
      <SystemPromptDialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        value={active.systemPrompt}
        onSave={(systemPrompt) => ws.updateSessionMeta(active.id, { systemPrompt })}
      />
      <CompanionDialog
        open={companionDialog.open}
        onOpenChange={(open) => setCompanionDialog((d) => ({ ...d, open }))}
        companion={companionDialog.companion}
        onSave={(c) => void ws.saveCompanion(c)}
        onDelete={(id) => void ws.deleteCompanion(id)}
        catalog={catalog.models}
      />
    </AnimatedSidebarProvider>
  );
}
