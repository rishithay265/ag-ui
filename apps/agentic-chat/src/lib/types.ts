export interface ToolCallRecord {
  id: string;
  name: string;
  args: string;
  result?: string;
  status: "running" | "completed" | "error";
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "pdf" | "text";
  /** A data URL for images and PDFs; the file's text for text files. */
  data: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  model?: string;
  toolCalls?: ToolCallRecord[];
  attachments?: Attachment[];
  /** Follow-up prompts the agent proposed after this reply. */
  suggestions?: string[];
  createdAt: number;
}

export interface KnowledgeItem {
  id: string;
  name: string;
  type: "file" | "text" | "dataset";
  content: string;
  size: number;
}

export interface Companion {
  id: string;
  name: string;
  emoji: string;
  description: string;
  systemPrompt: string;
  preferredModelId: string;
  knowledgeBase: KnowledgeItem[];
  starterPrompts: string[];
  isBuiltIn?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  modelId: string;
  companionId: string | null;
  systemPrompt: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface AGUIEventLog {
  id: string;
  type: string;
  timestamp: number;
  payload: Record<string, unknown>;
}

export interface GatewaySettings {
  apiKey: string;
  baseUrl: string;
  demoMode: boolean;
}
