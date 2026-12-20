import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import dtsPlugin from 'vite-plugin-dts';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    lib: {
      entry: resolve(import.meta.dirname, 'src/vuejs-tour.ts'),
      name: 'VueJSTour',
      formats: ['es', 'umd'],
      fileName: 'vuejs-tour',
    },
    rollupOptions: {
      external: ['vue', 'nanopop', 'jump.js'],
      output: {
        globals: {
          vue: 'Vue',
          nanopop: 'nanopop',
          'jump.js': 'jump',
        },
        // Rename component CSS to avoid conflict with SCSS output
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith('.css')) {
            return 'component-styles.css';
          }
          return '[name].[ext]';
        },
      },
    },
    sourcemap: true,
    target: 'es2020',
  },
  plugins: [
    vue(),
    dtsPlugin({
      include: ['src/**/*.ts', 'src/**/*.vue'],
      exclude: ['src/**/*.spec.ts', 'test/**', 'node_modules/**'],
      entryRoot: 'src',
    }) as Plugin,
  ],
  server: {
    open: false, // Don't auto-open browser
    port: 3000,
  },
  preview: {
    port: 4173,
  },
});
