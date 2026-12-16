"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, Eye, FileText, ImageIcon, Search } from "lucide-react";
import { isImageModel, type CatalogModel } from "@/lib/model-catalog";
import { cn } from "@/lib/utils";

const PROVIDER_TINT: Record<string, string> = {
  OpenAI: "#10a37f",
  Anthropic: "#d97757",
  Google: "#4285f4",
  xAI: "#9ca3af",
  DeepSeek: "#4d6bfe",
  "Moonshot AI": "#16a34a",
  Alibaba: "#ff6a00",
  Meta: "#0866ff",
  Mistral: "#fa520f",
};

function ProviderMark({ provider, className }: { provider: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid size-5 shrink-0 place-items-center rounded-md text-[11px] font-semibold text-white", className)}
      style={{ background: PROVIDER_TINT[provider] ?? "#52525b" }}
    >
      {provider.charAt(0)}
    </span>
  );
}

function formatContext(tokens?: number) {
  if (!tokens) return null;
  return tokens >= 1_000_000 ? `${+(tokens / 1_000_000).toFixed(1)}M` : `${Math.round(tokens / 1000)}K`;
}

type Filter = "all" | "image" | "vision";

/** Searchable model menu: every model the gateway offers, grouped by provider. */
export function ModelPicker({
  models,
  value,
  onChange,
  source,
  loading,
  disabled,
}: {
  models: CatalogModel[];
  value: string;
  onChange: (id: string) => void;
  source: "gateway" | "built-in";
  loading?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = models.find((m) => m.id === value);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (filter === "image" && !isImageModel(m)) return false;
      if (filter === "vision" && !m.inputs.includes("image")) return false;
      return !q || `${m.name} ${m.id} ${m.provider}`.toLowerCase().includes(q);
    });
  }, [models, query, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, CatalogModel[]>();
    for (const m of visible) map.set(m.provider, [...(map.get(m.provider) ?? []), m]);
    return [...map.entries()];
  }, [visible]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setFilter("all");
    const at = Math.max(0, models.findIndex((m) => m.id === value));
    setCursor(at);
  }, [open, models, value]);

  useEffect(() => setCursor(0), [query, filter]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  let index = -1;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        aria-label={`Model: ${current?.name ?? value}`}
        className="flex h-8 max-w-[11rem] min-w-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 data-[popup-open]:bg-accent data-[popup-open]:text-foreground sm:max-w-[15rem]"
      >
        {current ? <ProviderMark provider={current.provider} className="size-4 text-[10px]" /> : null}
        <span className="truncate">{current?.name ?? value}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={10} collisionPadding={12} className="z-50">
          <Popover.Popup
            className="flex max-h-[min(32rem,70dvh)] w-[min(26rem,calc(100vw-1.5rem))] origin-[var(--transform-origin)] flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-black/40 transition-[transform,opacity] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none"
          >
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${models.length} models`}
                aria-label="Search models"
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={visible[cursor] ? `${listId}-${cursor}` : undefined}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCursor((c) => Math.min(visible.length - 1, c + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCursor((c) => Math.max(0, c - 1));
                  } else if (e.key === "Enter" && visible[cursor]) {
                    e.preventDefault();
                    choose(visible[cursor].id);
                  }
                }}
                className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div role="radiogroup" aria-label="Filter models" className="flex gap-1.5 border-b border-border px-3 py-2">
              {(
                [
                  ["all", "All"],
                  ["image", "Makes images"],
                  ["vision", "Reads images"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    filter === key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div ref={listRef} id={listId} role="listbox" aria-label="Models" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
              {groups.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">No model matches “{query}”.</p>
              ) : (
                groups.map(([provider, list]) => (
                  <div key={provider} role="group" aria-label={provider}>
                    <p className="sticky top-0 z-10 bg-popover/95 px-4 pt-2.5 pb-1.5 text-[12px] font-medium tracking-wide text-muted-foreground uppercase backdrop-blur">
                      {provider}
                    </p>
                    {list.map((m) => {
                      index += 1;
                      const i = index;
                      const selected = m.id === value;
                      return (
                        <button
                          key={m.id}
                          id={`${listId}-${i}`}
                          data-index={i}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onMouseMove={() => setCursor(i)}
                          onClick={() => choose(m.id)}
                          className={cn(
                            "mx-1.5 flex min-h-12 w-[calc(100%-0.75rem)] items-center gap-3 rounded-xl px-2.5 py-1.5 text-left outline-none",
                            i === cursor && "bg-accent"
                          )}
                        >
                          <ProviderMark provider={m.provider} />
                          <span className="grid min-w-0 flex-1">
                            <span className="truncate text-sm font-medium">{m.name}</span>
                            <span className="truncate font-mono text-[12px] text-muted-foreground">{m.id}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                            {isImageModel(m) && (
                              <ImageIcon className="size-3.5 text-neon" aria-label="Makes images" />
                            )}
                            {m.inputs.includes("image") && <Eye className="size-3.5" aria-label="Reads images" />}
                            {m.inputs.includes("pdf") && <FileText className="size-3.5" aria-label="Reads PDFs" />}
                            {formatContext(m.context) && (
                              <span className="ml-1 font-mono text-[12px] tabular-nums">{formatContext(m.context)}</span>
                            )}
                          </span>
                          <Check className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} aria-hidden />
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
            <p className="border-t border-border px-4 py-2 text-[12px] text-muted-foreground">
              {loading
                ? "Loading models from your gateway…"
                : source === "gateway"
                  ? `${models.length} models from your gateway`
                  : "Built-in list: your gateway's model list could not be loaded"}
            </p>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
