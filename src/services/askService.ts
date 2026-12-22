import { apiClient } from "@/lib/api";

export interface AskProductContext {
  sid: string;
  store_nbr?: number;
  family?: string;
  supplier?: string;
}

export type ChatRole = "user" | "assistant";

export interface ChatMessageTurn {
  role: ChatRole;
  content: string;
}

export interface ChatExamplesResponse {
  examples: string[];
  instant: boolean[];
  llm_configured: boolean;
  quota_left_today: number;
}

export interface ChatToolCall {
  tool: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  ms: number;
}

export interface ChatResponse {
  answer: string;
  grounded: boolean;
  ungrounded_numbers: Array<string | number>;
  repaired?: boolean;
  tool_calls: ChatToolCall[];
  llm_calls?: number;
  provider?: string;
  model?: string;
  latency_ms?: number;
  as_of_week?: string;
  cached?: boolean;
  precomputed?: boolean;
}

export const askService = {
  async getExamples(signal?: AbortSignal): Promise<ChatExamplesResponse> {
    const { data } = await apiClient.get<ChatExamplesResponse>(
      "/chat/examples",
      { signal },
    );
    return data;
  },

  async sendChat(
    messages: ChatMessageTurn[],
    signal?: AbortSignal,
  ): Promise<ChatResponse> {
    const { data } = await apiClient.post<ChatResponse>(
      "/chat",
      { messages },
      { signal },
    );
    return data;
  },
};
