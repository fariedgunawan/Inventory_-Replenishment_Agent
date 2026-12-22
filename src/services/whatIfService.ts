import { apiClient } from "@/lib/api";

export interface WhatIfPrefill {
  mode?: "scenario" | "optimize";
  sid?: string;
  store_nbr?: number;
  family?: string;
  supplier?: string;
  lead_time_delta_weeks?: number;
  demand_shock_pct?: number;
}

export interface ScenarioRequest {
  supplier?: string | null;
  family?: string | null;
  store_nbr?: number | null;
  lead_time_delta_weeks: number;
  demand_shock_pct: number;
  service_level?: number | null;
  top?: number;
}

export interface ScenarioSkuItem {
  sid: string;
  store_nbr: number;
  family: string;
  supplier: string;
  inventory_position: number;
  stockout_probability_now: number;
  stockout_probability_scenario: number;
  reorder_point_now: number;
  reorder_point_scenario: number;
  units_short_scenario: number;
  lost_sales_cost_scenario: number;
  extra_units_needed: number;
}

export interface ScenarioResponse {
  as_of_week: string;
  scenario: {
    supplier: string | null;
    family: string | null;
    store: number | null;
    lead_time_delta_weeks: number;
    demand_shock_pct: number;
    service_level: number;
  };
  summary: {
    skus_in_scope: number;
    at_risk_now: number;
    at_risk_scenario: number;
    newly_at_risk: number;
    lost_sales_cost_now: number;
    lost_sales_cost_scenario: number;
    extra_units_needed: number;
  };
  top_skus: ScenarioSkuItem[];
  notes?: string[];
}

export interface OptimizeRequest {
  store_nbr: number;
  budget?: number | null;
  budget_factor?: number | null;
  capacity_weeks?: number | null;
  top?: number;
}

export interface OptimizeOrderItem {
  sid: string;
  family: string;
  supplier: string;
  inventory_position: number;
  reorder_point: number;
  wanted: number;
  decision: string;
  order_qty: number;
  order_value: number;
  stockout_probability_after: number;
  cut: boolean;
}

export interface OptimizeResponse {
  as_of_week: string;
  store: number;
  status: string;
  limits: {
    budget: number;
    storage_room_units: number;
  };
  summary: {
    skus_needing_order: number;
    orders_placed: number;
    orders_full: number;
    orders_minimal: number;
    orders_dropped: number;
    budget_used: number;
    storage_used_units: number;
    order_value: number;
  };
  orders: OptimizeOrderItem[];
  notes?: string[];
}

export const whatIfService = {
  async runScenario(
    payload: ScenarioRequest,
    signal?: AbortSignal,
  ): Promise<ScenarioResponse> {
    const { data } = await apiClient.post<ScenarioResponse>(
      "/scenario",
      payload,
      { signal },
    );
    return data;
  },

  async runOptimize(
    payload: OptimizeRequest,
    signal?: AbortSignal,
  ): Promise<OptimizeResponse> {
    const { data } = await apiClient.post<OptimizeResponse>(
      "/optimize",
      payload,
      { signal },
    );
    return data;
  },
};
