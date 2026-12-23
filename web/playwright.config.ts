import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Use a browser that is already on the machine, if there is one.
const ready = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests",
  timeout: 90_000,
  fullyParallel: true,
  use: { launchOptions: existsSync(ready) ? { executablePath: ready } : {} },
  webServer: [
    // The built site, as visitors get it.
    { command: "npx vite preview --port 4173 --strictPort", port: 4173 },
    // The development server, only used to compare raw numbers with Python.
    { command: "npx vite --port 5173 --strictPort", port: 5173, stderr: "ignore" },
  ],
});
