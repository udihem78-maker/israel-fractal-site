import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Only the real public page, without authentication or background collectors.
// This separate root is never included in the production build.
export default defineConfig({
  root: path.resolve(import.meta.dirname, "harness"),
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "../src") },
    dedupe: ["react", "react-dom"],
  },
  server: { host: "127.0.0.1", port: 4179, strictPort: true },
});
