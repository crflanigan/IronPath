import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync } from 'fs';

const DIRNAME = import.meta.dirname;

// Mirrors the define in vite.config.ts. Without it, anything rendering the
// version would throw under test with `__APP_VERSION__ is not defined`.
const { version } = JSON.parse(
  readFileSync(path.resolve(DIRNAME, 'package.json'), 'utf-8'),
) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: [path.resolve(DIRNAME, 'vitest.setup.ts')],
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(DIRNAME, 'client', 'src'),
      '@shared': path.resolve(DIRNAME, 'shared'),
    },
  },
  root: path.resolve(DIRNAME, 'client'),
});
