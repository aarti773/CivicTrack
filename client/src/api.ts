import axios from "axios";
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 30000,
});
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e.response?.status === 401 && !e.config?.url?.startsWith("/auth/"))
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
  department?: string;
};
export const toast = (message: string) =>
  window.dispatchEvent(new CustomEvent("toast", { detail: message }));
export function failure(e: unknown) {
  toast(
    axios.isAxiosError(e)
      ? e.response?.data?.error || e.message
      : e instanceof Error
        ? e.message
        : "Please try again",
  );
}
export function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form));
}
