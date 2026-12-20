import { apiClient } from "@/lib/api";

export interface StoreSummary {
  store_nbr: number;
  skus: number;
  orders: number;
  order_value: number;
  budget: number;
  order_units: number;
  storage_room_units: number;
  at_risk: number;
  held_back: number;
}

export interface StoresResponse {
  as_of_week: string;
  stores: StoreSummary[];
}

export const storesService = {
  async getStores(signal?: AbortSignal): Promise<StoresResponse> {
    const { data } = await apiClient.get<StoresResponse>("/stores", {
      signal,
    });
    return data;
  },
};
