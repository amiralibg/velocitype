import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // drei/fiber must share the app's single three.js instance
    dedupe: ['three', '@react-three/fiber'],
  },
  server: {
    // local leaderboard api (server/): npm run dev in server/, then this
    // makes same-origin /api work in dev exactly like the nginx proxy in prod
    proxy: { '/api': 'http://localhost:3000' },
  },
});
