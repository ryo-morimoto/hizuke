import { defineConfig } from "vitest/config";

// workspace のパッケージは "@hizuke/source" 条件で src を読む。
// ビルド前の clean clone でも tests/ から package 名で import できる。
export default defineConfig({
  resolve: {
    conditions: ["@hizuke/source"],
  },
  ssr: {
    resolve: {
      conditions: ["@hizuke/source"],
    },
  },
  test: {
    include: ["tests/**/*.test.ts", "packages/**/test/**/*.test.ts"],
    clearMocks: true,
    watch: false,
  },
});
