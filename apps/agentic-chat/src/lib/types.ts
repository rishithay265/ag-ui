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
  mimeType: string;
  dataUrl: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  reasoning?: string;
  attachments?: Attachment[];
  model?: string;
  toolCalls?: ToolCallRecord[];
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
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
