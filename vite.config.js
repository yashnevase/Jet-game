import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { attachDeathmatch } from './server/rooms.js';

const online={
  name:'lowline-online',
  configureServer(server) {
    if(server.httpServer)attachDeathmatch(server.httpServer);
  },
  configurePreviewServer(server) {
    attachDeathmatch(server.httpServer);
  },
};
export default defineConfig({ plugins: [react(),online], base: './' });
