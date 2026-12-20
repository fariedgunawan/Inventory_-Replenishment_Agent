import { apiClient } from "@/lib/api";

export interface SupplierInfo {
  supplier: string;
  family: string;
  lead_time_mean: number;
}

export interface StoreLimit {
  store_nbr: number;
  budget_week: number;
  capacity_units: number;
}

export interface BacktestEntry {
  policy: string;
  "total cost": number;
  holding: number;
  ordering: number;
  "lost sales": number;
  "fill rate": number;
  "cycle service level": number;
  "avg stock value": number;
  orders: number;
  "budget violation weeks": number;
  "capacity violation weeks": number;
}

export interface OverviewResponse {
  as_of_week: string;
  horizon_weeks: number;
  policy: string;
  service_level_target: number;
  skus: number;
  stores: number[];
  families: string[];
  suppliers: SupplierInfo[];
  orders_this_week: number;
  order_value_this_week: number;
  skus_at_risk: number;
  skus_deferred: number;
  risk_definition?: string;
  store_limits?: StoreLimit[];
  backtest?: BacktestEntry[];
  data_note?: string;
}

export const overviewService = {
  async getOverview(signal?: AbortSignal): Promise<OverviewResponse> {
    const { data } = await apiClient.get<OverviewResponse>("/overview", {
      signal,
    });
    return data;
  },
};
