import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 행사 당일 주소를 고정하기 위해 포트를 4173으로 고정 (명세 2절)
  preview: { port: 4173, strictPort: true },
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'] },
});
