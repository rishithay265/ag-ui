export function rowToCompanion(r: Record<string, unknown>) {
  return {
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    description: r.description,
    systemPrompt: r.system_prompt,
    preferredModelId: r.preferred_model_id,
    knowledgeBase: r.knowledge_base ?? [],
    starterPrompts: r.starter_prompts ?? [],
  };
}

