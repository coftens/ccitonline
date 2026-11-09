import { defineConfig } from 'vite';

export default defineConfig({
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
    rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } },
  },
});
