import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      react: path.resolve(__dirname, 'static/frontend/node_modules/react'),
      'react-dom/server': path.resolve(__dirname, 'static/frontend/node_modules/react-dom/server'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
