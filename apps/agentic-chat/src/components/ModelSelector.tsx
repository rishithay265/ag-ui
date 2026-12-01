"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Search, Sparkles, Check } from "lucide-react";
import { NEON_AI_GATEWAY_MODELS, NeonModel } from "@/lib/models";

interface ModelSelectorProps {
  selectedModelId: string;
  models?: NeonModel[];
  onSelect: (modelId: string) => void;
}

export function ModelSelector({ selectedModelId, models = NEON_AI_GATEWAY_MODELS, onSelect }: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [openWeightsOnly, setOpenWeightsOnly] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selected = models.find((m) => m.id === selectedModelId) || models[0] || NEON_AI_GATEWAY_MODELS[0];

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = models.filter((m) => {
    if (openWeightsOnly && !m.openWeights) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.lab.toLowerCase().includes(q)
    );
  });

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
        <span>{selected.name}</span>
        <span className="text-xs text-slate-400 font-normal hidden sm:inline">· {selected.lab}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141820] shadow-xl z-50 overflow-hidden">
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Neon AI Gateway models..."
                className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] text-slate-400">{filtered.length} models available</span>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={openWeightsOnly}
                  onChange={(e) => setOpenWeightsOnly(e.target.checked)}
                  className="rounded border-slate-300 accent-emerald-500"
                />
                Open weights only
              </label>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.map((m: NeonModel) => {
              const isSelected = m.id === selected.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    onSelect(m.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium truncate">{m.name}</span>
                      {m.openWeights && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          Open
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                      <span>{m.lab}</span>
                      <span>·</span>
                      <span>{m.context} ctx</span>
                      <span>·</span>
                      <span>{m.inputPrice}/M</span>
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
