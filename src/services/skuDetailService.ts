import { apiClient } from "@/lib/api";
import type { SkuStatus } from "@/services/skusService";

export interface SkuDetailInfo {
  sid: string;
  store_nbr: number;
  item_nbr: number;
  family: string;
  segment: string;
  supplier: string;
  lead_time_mean: number;
  unit_cost: number;
  case_pack: number;
  moq: number;
  on_hand: number;
  on_order: number;
  inventory_position_before_order: number;
  reorder_point: number;
  order_up_to: number;
  safety_stock: number;
  expected_protection_demand: number;
  recommended_order: number;
  order_value: number;
  max_stockout_probability_before_next_delivery: number;
  status: SkuStatus;
}

export interface SkuWeekAhead {
  h: number;
  target_week: string;
  demand_p50: number;
  demand_p90: number;
  projected_stock_p50: number;
  stockout_probability: number;
  within_protection: boolean;
}

export interface SkuStatusResponse {
  as_of_week: string;
  sku: SkuDetailInfo;
  weeks_ahead: SkuWeekAhead[];
  notes?: string[];
}

export interface SkuForecastWeek {
  h: number;
  target_week: string;
  p50: number;
  p90: number;
}

export interface SkuForecastResponse {
  as_of_week: string;
  sku: string;
  model: string;
  weeks: SkuForecastWeek[];
  notes?: string[];
}

export interface SkuDriver {
  driver: string;
  share: number;
  direction: "raises" | "lowers";
}

export interface SkuTopDriverByWeek {
  h: number;
  target_week: string;
  top_driver: string;
  direction: string;
}

export interface SkuExplainResponse {
  as_of_week: string;
  sku: string;
  drivers_overall: SkuDriver[];
  top_driver_by_week?: SkuTopDriverByWeek[];
  notes?: string[];
}

export const skuDetailService = {
  async getStatus(
    sku: string,
    signal?: AbortSignal,
  ): Promise<SkuStatusResponse> {
    const { data } = await apiClient.get<SkuStatusResponse>(
      `/sku/${encodeURIComponent(sku)}/status`,
      { signal },
    );
    return data;
  },

  async getForecast(
    sku: string,
    signal?: AbortSignal,
  ): Promise<SkuForecastResponse> {
    const { data } = await apiClient.get<SkuForecastResponse>(
      `/sku/${encodeURIComponent(sku)}/forecast`,
      { signal },
    );
    return data;
  },

  async getExplain(
    sku: string,
    signal?: AbortSignal,
  ): Promise<SkuExplainResponse> {
    const { data } = await apiClient.get<SkuExplainResponse>(
      `/sku/${encodeURIComponent(sku)}/explain`,
      { signal },
    );
    return data;
  },
};
