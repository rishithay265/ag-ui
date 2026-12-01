"use client";

import React, { useState, useRef } from "react";
import { X, Upload, Plus, Trash2, FileText, Database } from "lucide-react";
import { Companion, KnowledgeItem } from "@/lib/types";
import { NEON_AI_GATEWAY_MODELS, DEFAULT_MODEL_ID } from "@/lib/models";

interface CompanionModalProps {
  initialCompanion?: Companion | null;
  onClose: () => void;
  onSave: (companion: Companion) => void;
}

export function CompanionModal({ initialCompanion, onClose, onSave }: CompanionModalProps) {
  const [name, setName] = useState(initialCompanion?.name || "");
  const [emoji, setEmoji] = useState(initialCompanion?.emoji || "🤖");
  const [description, setDescription] = useState(initialCompanion?.description || "");
  const [systemPrompt, setSystemPrompt] = useState(initialCompanion?.systemPrompt || "");
  const [preferredModelId, setPreferredModelId] = useState(
    initialCompanion?.preferredModelId || DEFAULT_MODEL_ID
  );
  const [knowledgeBase, setKnowledgeBase] = useState<KnowledgeItem[]>(
    initialCompanion?.knowledgeBase || []
  );
  const [kbTitle, setKbTitle] = useState("");
  const [kbContent, setKbContent] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const text = await file.text();
      const item: KnowledgeItem = {
        id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        type: file.name.endsWith(".csv") || file.name.endsWith(".json") ? "dataset" : "file",
        content: text.slice(0, 50000),
        size: file.size,
      };
      setKnowledgeBase((prev) => [...prev, item]);
    }
    e.target.value = "";
  };

  const handleAddTextKB = () => {
    if (!kbTitle.trim() || !kbContent.trim()) return;
    setKnowledgeBase((prev) => [
      ...prev,
      {
        id: `kb_${Date.now()}`,
        name: kbTitle.trim(),
        type: "text",
        content: kbContent.trim(),
        size: kbContent.trim().length,
      },
    ]);
    setKbTitle("");
    setKbContent("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      id: initialCompanion?.id || `comp_${Date.now()}`,
      name: name.trim(),
      emoji: emoji.trim() || "🤖",
      description: description.trim() || "Custom AG-UI Companion",
      systemPrompt: systemPrompt.trim() || `You are ${name.trim()}, a helpful AI companion.`,
      preferredModelId,
      knowledgeBase,
      starterPrompts: initialCompanion?.starterPrompts || [
        "Summarize what you know from your knowledge base",
        "How can you help me today?",
      ],
      isBuiltIn: initialCompanion?.isBuiltIn,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141820] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white/95 dark:bg-[#141820]/95 backdrop-blur-xs z-10">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {initialCompanion ? "Edit Companion" : "Create Companion (GPT)"}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-[72px_1fr] gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Icon</label>
              <input
                type="text"
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                className="w-full text-center text-2xl py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                maxLength={4}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Postgres Performance Tuner"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description of what this Companion does"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">Preferred Model</label>
            <select
              value={preferredModelId}
              onChange={(e) => setPreferredModelId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              {NEON_AI_GATEWAY_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.lab} · {m.context})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              System Prompt / Instructions
            </label>
            <textarea
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Define the Companion's persona, rules, and how it should use its tools..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-y"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Knowledge Base & Datasets
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Upload .txt, .md, .csv, .json files or paste snippets. Indexed automatically for the agent&apos;s{" "}
                  <code className="text-emerald-600 dark:text-emerald-400">search_knowledge_base</code> tool.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.md,.csv,.json,.sql,.ts,.py"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            {knowledgeBase.length > 0 && (
              <div className="space-y-1.5">
                {knowledgeBase.map((kb) => (
                  <div
                    key={kb.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {kb.type === "dataset" ? (
                        <Database className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      )}
                      <span className="text-xs font-medium truncate">{kb.name}</span>
                      <span className="text-[11px] text-slate-400">
                        ({(kb.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setKnowledgeBase((prev) => prev.filter((x) => x.id !== kb.id))}
                      className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <input
                type="text"
                value={kbTitle}
                onChange={(e) => setKbTitle(e.target.value)}
                placeholder="Snippet / Dataset title (e.g., Q4 Revenue CSV)"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs focus:outline-none"
              />
              <textarea
                rows={2}
                value={kbContent}
                onChange={(e) => setKbContent(e.target.value)}
                placeholder="Paste text, documentation, or dataset rows..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs focus:outline-none resize-y"
              />
              <button
                type="button"
                onClick={handleAddTextKB}
                disabled={!kbTitle.trim() || !kbContent.trim()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add to Knowledge Base
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-sm font-medium bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Save Companion
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
