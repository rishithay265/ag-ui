"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FileText, Plus, Upload, X } from "lucide-react";
import type { Companion, GatewaySettings, KnowledgeItem } from "@/lib/types";
import { DEFAULT_MODEL_ID } from "@/lib/models";
import { BUILT_IN_CATALOG, type CatalogModel } from "@/lib/model-catalog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { cn } from "@/lib/utils";

const fieldClass =
  "w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm leading-6 outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-[13px] leading-5 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function SystemPromptDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>System prompt</DialogTitle>
          <DialogDescription>
            Instructions the agent follows for this chat. They are sent with every message.
          </DialogDescription>
        </DialogHeader>
        <Field label="Instructions">
          {(id) => (
            <textarea
              id={id}
              rows={10}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className={cn(fieldClass, "resize-y font-mono text-[13px] leading-5")}
            />
          )}
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(draft.trim());
              onOpenChange(false);
            }}
          >
            Save prompt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: GatewaySettings;
  onSave: (settings: GatewaySettings) => void;
}) {
  const [draft, setDraft] = useState(settings);
  const demoId = useId();
  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gateway settings</DialogTitle>
          <DialogDescription>
            Where the agent sends model requests. These settings stay in this browser and are not saved to your
            account.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label
            htmlFor={demoId}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-accent/60"
          >
            <input
              id={demoId}
              type="checkbox"
              checked={draft.demoMode}
              onChange={(e) => setDraft({ ...draft, demoMode: e.target.checked })}
              className="mt-1 size-4 accent-[var(--primary)]"
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">Demo agent</span>
              <span className="text-[13px] leading-5 text-muted-foreground">
                Replies come from a built-in scripted agent, so no API key is needed. Turn this off to call the
                gateway.
              </span>
            </span>
          </label>
          <Input
            label="API key"
            type="password"
            autoComplete="off"
            placeholder="Your gateway API key"
            value={draft.apiKey}
            onChange={(apiKey) => setDraft({ ...draft, apiKey })}
          />
          <Input
            label="Base URL"
            type="url"
            placeholder="Leave empty to use the server gateway"
            value={draft.baseUrl}
            onChange={(baseUrl) => setDraft({ ...draft, baseUrl })}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave({ ...draft, apiKey: draft.apiKey.trim(), baseUrl: draft.baseUrl.trim() });
              onOpenChange(false);
            }}
          >
            Save settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MAX_ITEM_CHARS = 50_000;
const blank = (): Companion => ({
  id: `companion_${crypto.randomUUID()}`,
  name: "",
  emoji: "",
  description: "",
  systemPrompt: "",
  preferredModelId: DEFAULT_MODEL_ID,
  knowledgeBase: [],
  starterPrompts: [],
});

export function CompanionDialog({
  open,
  onOpenChange,
  companion,
  onSave,
  onDelete,
  catalog = BUILT_IN_CATALOG,
}: {
  catalog?: CatalogModel[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The companion being edited, or null to create one. */
  companion: Companion | null;
  onSave: (companion: Companion) => void;
  onDelete?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Companion>(blank);
  const [nameError, setNameError] = useState("");
  const [note, setNote] = useState({ title: "", content: "" });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(companion ? { ...companion } : blank());
    setNameError("");
    setNote({ title: "", content: "" });
  }, [open, companion]);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const items: KnowledgeItem[] = [];
    for (const file of Array.from(files)) {
      const content = (await file.text()).slice(0, MAX_ITEM_CHARS);
      items.push({
        id: `kb_${crypto.randomUUID()}`,
        name: file.name,
        type: /\.(csv|json)$/i.test(file.name) ? "dataset" : "file",
        content,
        size: content.length,
      });
    }
    setDraft((d) => ({ ...d, knowledgeBase: [...d.knowledgeBase, ...items] }));
    if (fileRef.current) fileRef.current.value = "";
  };

  const addNote = () => {
    const content = note.content.trim().slice(0, MAX_ITEM_CHARS);
    if (!content) return;
    setDraft((d) => ({
      ...d,
      knowledgeBase: [
        ...d.knowledgeBase,
        {
          id: `kb_${crypto.randomUUID()}`,
          name: note.title.trim() || "Note",
          type: "text",
          content,
          size: content.length,
        },
      ],
    }));
    setNote({ title: "", content: "" });
  };

  const save = () => {
    const name = draft.name.trim();
    if (!name) {
      setNameError("Give the companion a name.");
      return;
    }
    onSave({
      ...draft,
      name,
      emoji: draft.emoji.trim() || "🤖",
      description: draft.description.trim() || "Custom companion",
      systemPrompt: draft.systemPrompt.trim() || `You are ${name}, a helpful AI companion.`,
      starterPrompts: draft.starterPrompts.length
        ? draft.starterPrompts
        : ["Summarize what you know from your knowledge base", "How can you help me today?"],
      isBuiltIn: false,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{companion ? "Edit companion" : "New companion"}</DialogTitle>
          <DialogDescription>
            A companion is a saved agent: its own instructions, model and reference material. It is stored on your
            account.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 grid min-h-0 flex-1 gap-4 overflow-y-auto px-1 py-1">
          <div className="grid grid-cols-[5rem_1fr] gap-3">
            <Input
              label="Icon"
              placeholder="🤖"
              maxLength={4}
              value={draft.emoji}
              onChange={(emoji) => setDraft({ ...draft, emoji })}
            />
            <Input
              label="Name"
              placeholder="Release notes writer"
              value={draft.name}
              error={nameError || undefined}
              onChange={(name) => {
                setNameError("");
                setDraft({ ...draft, name });
              }}
            />
          </div>
          <Input
            label="Description"
            placeholder="What this companion is for"
            value={draft.description}
            onChange={(description) => setDraft({ ...draft, description })}
          />
          <Field label="Model">
            {(id) => (
              <select
                id={id}
                value={draft.preferredModelId}
                onChange={(e) => setDraft({ ...draft, preferredModelId: e.target.value })}
                className={cn(fieldClass, "h-10 py-0")}
              >
                {catalog.map((m) => (
                  <option key={m.id} value={m.id} className="bg-popover text-popover-foreground">
                    {m.name} · {m.provider}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Instructions" hint="Left empty, the companion gets a short default prompt with its name.">
            {(id) => (
              <textarea
                id={id}
                rows={5}
                value={draft.systemPrompt}
                onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
                placeholder="You write release notes from commit lists…"
                className={cn(fieldClass, "resize-y")}
              />
            )}
          </Field>

          <section aria-label="Knowledge base" className="grid gap-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Knowledge base</h3>
                <p className="text-[13px] leading-5 text-muted-foreground">
                  Text the agent can read with every message. Each item keeps its first 50,000 characters.
                </p>
              </div>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept=".txt,.md,.csv,.json,.sql,.ts,.py"
                className="sr-only"
                aria-label="Upload knowledge files"
                onChange={(e) => addFiles(e.target.files)}
              />
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" aria-hidden />
                Upload files
              </Button>
            </div>

            {draft.knowledgeBase.length > 0 && (
              <ul className="grid gap-1.5">
                {draft.knowledgeBase.map((item) => (
                  <li
                    key={item.id}
                    className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-card px-3"
                  >
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
                    <span className="shrink-0 font-mono text-[13px] text-muted-foreground tabular-nums">
                      {item.size.toLocaleString("en-US")} chars
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${item.name}`}
                      onClick={() =>
                        setDraft((d) => ({ ...d, knowledgeBase: d.knowledgeBase.filter((k) => k.id !== item.id) }))
                      }
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid gap-2">
              <Input
                label="Note title"
                placeholder="Pricing rules"
                value={note.title}
                onChange={(title) => setNote({ ...note, title })}
              />
              <Field label="Note text">
                {(id) => (
                  <textarea
                    id={id}
                    rows={3}
                    value={note.content}
                    onChange={(e) => setNote({ ...note, content: e.target.value })}
                    className={cn(fieldClass, "resize-y")}
                  />
                )}
              </Field>
              <div>
                <Button variant="secondary" size="sm" onClick={addNote} disabled={!note.content.trim()}>
                  <Plus className="size-4" aria-hidden />
                  Add note
                </Button>
              </div>
            </div>
          </section>
        </div>

        <DialogFooter className="sm:justify-between">
          {companion && onDelete ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => {
                onDelete(companion.id);
                onOpenChange(false);
              }}
            >
              Delete companion
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={save}>Save companion</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
