import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the demo from a folder named after the repo
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1];

export default defineConfig({
  base: process.env.GITHUB_ACTIONS && repo ? `/${repo}/` : '/',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        ws: true,
        changeOrigin: false, // the server compares Host and Origin
      },
    },
  },
});
