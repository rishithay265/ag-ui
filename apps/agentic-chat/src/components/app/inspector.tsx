"use client";

import { useState } from "react";
import { ChevronRight, Trash2, X } from "lucide-react";
import type { AGUIEventLog } from "@/lib/types";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";

function tone(type: string) {
  if (type.startsWith("RUN_ERROR")) return "bg-destructive";
  if (type.startsWith("RUN")) return "bg-primary";
  if (type.startsWith("TOOL")) return "bg-warning";
  if (type.startsWith("TEXT")) return "bg-muted-foreground";
  return "bg-border";
}

function time(ts: number) {
  const d = new Date(ts);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/** Live list of the AG-UI protocol events behind the current chat, newest first. */
export function Inspector({
  events,
  onClear,
  onClose,
}: {
  events: AGUIEventLog[];
  onClear: () => void;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <aside aria-label="Protocol events" className="flex h-full min-h-0 w-full flex-col bg-sidebar">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">Protocol events</h2>
        </div>
        <div className="flex items-center gap-1">
          <span className="mr-1 font-mono text-[13px] text-muted-foreground tabular-nums">{events.length}</span>
          <Button variant="ghost" size="icon" aria-label="Clear events" onClick={onClear} disabled={!events.length}>
            <Trash2 className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Close events panel" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
      </header>

      {events.length === 0 ? (
        <div className="flex flex-1 flex-col justify-center gap-2 px-6">
          <p className="text-sm font-medium">No events yet</p>
          <p className="text-[13px] leading-5 text-muted-foreground">
            Send a message. Every AG-UI event the agent streams is listed here as it arrives: run lifecycle, text
            deltas and tool calls.
          </p>
        </div>
      ) : (
        <ol className="min-h-0 flex-1 overflow-y-auto py-1">
          {events.map((event) => {
            const open = openId === event.id;
            return (
              <li key={event.id} className="border-b border-border/60 last:border-b-0">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : event.id)}
                  className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
                >
                  <span className={cn("size-1.5 shrink-0 rounded-full", tone(event.type))} aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{event.type}</span>
                  <span className="shrink-0 font-mono text-[13px] text-muted-foreground tabular-nums">
                    {time(event.timestamp)}
                  </span>
                  <ChevronRight
                    className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
                    aria-hidden
                  />
                </button>
                {open && (
                  <pre className="mx-4 mb-3 max-h-64 overflow-auto rounded-md border border-border bg-background p-3 font-mono text-[13px] leading-5 text-muted-foreground">
                    {JSON.stringify(event.payload, null, 2)}
                  </pre>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
