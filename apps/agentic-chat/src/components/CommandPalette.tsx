"use client";

import React, { useState, useEffect } from "react";
import { Search, Plus, Sparkles, Activity, Sun, Moon, Download } from "lucide-react";
import { NeonModel } from "@/lib/models";
import { Companion } from "@/lib/types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  models: NeonModel[];
  companions: Companion[];
  onSelectModel: (modelId: string) => void;
  onSelectCompanion: (companion: Companion) => void;
  onNewChat: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
  onExportMarkdown: () => void;
}

export function CommandPalette({
  open,
  onClose,
  models,
  companions,
  onSelectModel,
  onSelectCompanion,
  onNewChat,
  onToggleInspector,
  onToggleTheme,
  onExportMarkdown,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!open) return null;

  const q = query.toLowerCase().trim();
  const filteredModels = models
    .filter((m) => !q || m.name.toLowerCase().includes(q) || m.lab.toLowerCase().includes(q))
    .slice(0, 6);
  const filteredCompanions = companions.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
  );

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/50 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141820] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, model, or Companion..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            autoFocus
          />
          <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-3">
          <div>
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Actions
            </div>
            <button
              onClick={() => {
                onNewChat();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-500" />
              New Chat
            </button>
            <button
              onClick={() => {
                onToggleInspector();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-amber-500" />
              Toggle AG-UI Inspector
            </button>
            <button
              onClick={() => {
                onToggleTheme();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-blue-500 dark:hidden" />
              <Moon className="w-3.5 h-3.5 text-blue-400 hidden dark:block" />
              Toggle Light / Dark Theme
            </button>
            <button
              onClick={() => {
                onExportMarkdown();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              Export Conversation as Markdown
            </button>
          </div>

          {filteredCompanions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Companions
              </div>
              {filteredCompanions.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectCompanion(c);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>{c.emoji}</span>
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          )}

          {filteredModels.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Switch Model
              </div>
              {filteredModels.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onSelectModel(m.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                    {m.name}
                  </span>
                  <span className="text-[11px] text-slate-400">{m.lab}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
