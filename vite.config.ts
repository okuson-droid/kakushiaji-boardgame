import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages の下位のパスに置いても動くように、相対パスで出力する。
  base: './',
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts', 'sim/**/*.test.ts', 'tools/**/*.test.mjs'],
  },
});
