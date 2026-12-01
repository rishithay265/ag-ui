"use client";

import React, { useState } from "react";
import { Activity, Trash2, ChevronRight, ChevronDown } from "lucide-react";
import { AGUIEventLog } from "@/lib/types";

interface AGUIInspectorProps {
  events: AGUIEventLog[];
  onClear: () => void;
}

const EVENT_COLORS: Record<string, string> = {
  RUN_STARTED: "text-emerald-500 bg-emerald-500/10",
  RUN_FINISHED: "text-emerald-500 bg-emerald-500/10",
  RUN_ERROR: "text-red-500 bg-red-500/10",
  TOOL_CALL_START: "text-amber-500 bg-amber-500/10",
  TOOL_CALL_ARGS: "text-amber-400 bg-amber-500/10",
  TOOL_CALL_END: "text-amber-500 bg-amber-500/10",
  TOOL_CALL_RESULT: "text-blue-500 bg-blue-500/10",
  TEXT_MESSAGE_START: "text-slate-500 bg-slate-500/10",
  TEXT_MESSAGE_CONTENT: "text-slate-400 bg-slate-500/10",
  TEXT_MESSAGE_END: "text-slate-500 bg-slate-500/10",
};

export function AGUIInspector({ events, onClear }: AGUIInspectorProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <aside className="w-80 border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0e1117] flex flex-col h-full shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-500" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            AG-UI Event Stream
          </span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {events.length}
          </span>
        </div>
        <button
          onClick={onClear}
          title="Clear events"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {events.length === 0 ? (
          <div className="text-center py-12 px-4">
            <p className="text-xs text-slate-400">
              Send a message to inspect live AG-UI protocol events (
              <code className="text-slate-500">RUN_STARTED</code>,{" "}
              <code className="text-slate-500">TOOL_CALL_*</code>,{" "}
              <code className="text-slate-500">TEXT_MESSAGE_*</code>).
            </p>
          </div>
        ) : (
          events.map((ev) => {
            const isExpanded = expandedId === ev.id;
            const badgeClass = EVENT_COLORS[ev.type] || "text-slate-500 bg-slate-500/10";
            return (
              <div
                key={ev.id}
                className="rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white dark:bg-[#141820] overflow-hidden"
              >
                <button
                  onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium truncate ${badgeClass}`}>
                      {ev.type}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                </button>
                {isExpanded && (
                  <pre className="px-3 py-2 text-[10px] font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
                    {JSON.stringify(ev.payload, null, 2)}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
