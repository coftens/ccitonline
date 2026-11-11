import { defineConfig } from 'vite';
import { build as buildScript } from 'esbuild';

export default defineConfig({
  plugins: [{
    name: 'campus-route-boot',
    async generateBundle(_options, bundle) {
      // One complete module can be read from any release node before evaluation. Do not let
      // a nested browser import choose a failed host or evaluate half an entry twice.
      const entries = Object.values(bundle).filter(item => item.type === 'chunk');
      if (entries.length !== 1 || entries[0].type !== 'chunk' || entries[0].imports.length
        || entries[0].dynamicImports.length) throw new Error('The routed client must be one self-contained module');
      const boot = await buildScript({ entryPoints: ['src/net/routeBoot.ts'], absWorkingDir: process.cwd(),
        bundle: true, write: false, minify: true, format: 'esm', platform: 'browser', target: 'es2022' });
      this.emitFile({ type: 'asset', fileName: 'route-boot.js', source: boot.outputFiles[0].text });
    },
  }],
  server: {
    host: true,
    port: Number(process.env.VITE_PORT ?? 5180),
    // game server (apps/server) in development; production puts nginx in front of both
    proxy: {
      '/campus/ws': { target: `ws://127.0.0.1:${process.env.GAME_PORT ?? 8787}`, ws: true },
      '/campus/api': { target: `http://127.0.0.1:${process.env.GAME_PORT ?? 8787}` },
      '/campus/admin': { target: `http://127.0.0.1:${process.env.GAME_PORT ?? 8787}` },
    },
  },
  preview: { host: true, port: 5181 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
