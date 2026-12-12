import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/vercel.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  sourcemap: true,
  clean: true,
  // The core package ships TypeScript sources; bundle it so the built server
  // has no runtime dependency on the workspace layout.
  noExternal: ['@karate/core'],
});
