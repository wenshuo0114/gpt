import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { 本机账号插件 } from "./dev-local-api.mjs";

const 项目目录 = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [
    本机账号插件(项目目录),
    tsconfigPaths(),
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
    }),
    viteReact(),
  ],
  server: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
  },
});
