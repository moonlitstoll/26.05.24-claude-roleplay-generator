import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Same "@/" as in tsconfig.json, so a test can load an API route.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
