import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "client", "");
  return {
    plugins: [react(), tailwind()],
    server: {
      strictPort: true,
      proxy: env.API_PROXY ? { "/api": env.API_PROXY } : undefined,
    },
  };
});
