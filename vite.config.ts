import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://himeshahuja.github.io/rubiks-cube/
export default defineConfig({
  base: '/rubiks-cube/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 },
});
