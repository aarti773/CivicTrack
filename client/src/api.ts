import axios from "axios";
export const isExpired = (e: unknown) =>
  axios.isAxiosError(e) && e.response?.status === 401;
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 30000,
});
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (
      isExpired(e) &&
      !["/auth/login", "/auth/logout"].includes(e.config?.url) &&
      !(e.config?.url === "/auth/me" && e.config.method === "get")
    )
      window.dispatchEvent(new Event("expired"));
    return Promise.reject(e);
  },
);
export type Account = {
  _id: string;
  name: string;
  email: string;
  role: "Citizen" | "Admin" | "Officer";
  disabled: boolean;
  demo?: boolean;
  verified?: boolean;
  emailUpdates?: boolean;
  mailEnabled?: boolean;
  department?: string;
};
export const toast = (message: string) =>
  window.dispatchEvent(new CustomEvent("toast", { detail: message }));
export function errorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    if (!e.response)
      return "Cannot reach CivicTrack. Check your connection and try again.";
    return e.response.data?.error || e.message;
  }
  return e instanceof Error ? e.message : "Please try again";
}
export function failure(e: unknown) {
  toast(errorMessage(e));
}
export function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form));
}
