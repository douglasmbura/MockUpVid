import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["src/**/*.test.ts", "worker/src/**/*.test.ts"] },
  resolve: {
    alias: {
      "@": `${import.meta.dirname}/src`,
      // `server-only` throws outside React Server Components; tests run in plain Node.
      "server-only": `${import.meta.dirname}/src/test/empty.ts`,
    },
  },
});
