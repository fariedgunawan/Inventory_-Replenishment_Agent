import axios from "axios";

export const API_URL: string = import.meta.env.VITE_API_URL;

if (!API_URL) {
  throw new Error("VITE_API_URL belum diset. Salin .env.example ke .env lalu isi.");
}

export class ApiError extends Error {
  status: number;
  code?: string;
  suggestions?: unknown[];

  constructor(
    message: string,
    status: number,
    code?: string,
    suggestions?: unknown[],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.suggestions = suggestions;
  }
}

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 120_000,
  headers: {
    Accept: "application/json",
  },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 0;
      const data = error.response?.data as
        | { error?: string; message?: string; suggestions?: unknown[] }
        | undefined;

      const message =
        data?.message ||
        (status === 0
          ? "Can't reach the data server"
          : `Request failed (${status})`);

      return Promise.reject(
        new ApiError(message, status, data?.error, data?.suggestions),
      );
    }

    return Promise.reject(error);
  },
);
