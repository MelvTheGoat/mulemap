import { defineConfig, type Plugin } from "vite";

// The browser itself blocks every request to another website.
// "blob:" is only for the worker that we start ourselves in src/engine.ts.
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src blob:",
  "connect-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// Added only to the built site, because the development server needs looser rules.
const securityPolicy: Plugin = {
  name: "security-policy",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: POLICY }, injectTo: "head-prepend" },
  ],
};

export default defineConfig({
  // Relative links, so the site works under any folder name on GitHub Pages.
  base: "./",
  plugins: [securityPolicy],
  // The SQL files live in the Python package, one folder up.
  server: { fs: { allow: [".."] } },
  // One plain file for the worker. The security policy blocks workers that load other files as modules.
  worker: { format: "iife" },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
