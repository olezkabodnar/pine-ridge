import type { Server } from 'node:http';
import { defineConfig } from 'vite';
import { attachRooms } from './server/socket';

export default defineConfig(({ isSsrBuild }) => ({
  // The server build does not need the game's static files.
  build: { copyPublicDir: !isSsrBuild },
  plugins: [
    {
      name: 'multiplayer-rooms',
      configureServer(server) {
        if (server.httpServer) attachRooms(server.httpServer as Server);
      },
    },
  ],
}));
