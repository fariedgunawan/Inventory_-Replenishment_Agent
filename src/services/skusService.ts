import { apiClient } from "@/lib/api";

export type SkuStatus =
  | "order now"
  | "below reorder point, order deferred (budget or storage)"
  | "stock sufficient";

export type SkuSortBy = "risk" | "order_value" | "stock";

export interface SkuItem {
  sid: string;
  store_nbr: number;
  item_nbr: number;
  family: string;
  supplier: string;
  on_hand: number;
  on_order: number;
  reorder_point: number;
  recommended_order: number;
  max_stockout_probability_before_next_delivery: number;
  status: SkuStatus;
  order_value: number;
}

export interface SkusQuery {
  store_nbr?: number | null;
  family?: string | null;
  supplier?: string | null;
  status?: string | null;
  at_risk_only?: boolean;
  sort_by?: SkuSortBy;
  limit?: number;
  offset?: number;
  search?: string | null;
}

export interface SkusResponse {
  as_of_week: string;
  matches: number;
  offset: number;
  shown: number;
  skus: SkuItem[];
}

export const skusService = {
  async getSkus(
    params?: SkusQuery,
    signal?: AbortSignal,
  ): Promise<SkusResponse> {
    const { data } = await apiClient.get<SkusResponse>("/skus", {
      params,
      signal,
    });
    return data;
  },
};
