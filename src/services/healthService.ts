import { apiClient } from "@/lib/api";

export interface HealthResponse {
  status: string;
  as_of_week?: string;
  skus?: number;
}

export const RESTOCK_API_READY_EVENT = "restock:api-ready";

export const healthService = {
  async getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    const { data } = await apiClient.get<HealthResponse>("/health", {
      signal,
    });
    return data;
  },
};
