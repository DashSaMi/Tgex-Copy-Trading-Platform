import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // The dev server's dependency optimizer defaults to Vite's `modules` target
    // (chrome87, edge88, firefox78, es2020, safari14). esbuild's `safari14`
    // entry wrongly reports destructuring as unsupported, which aborts the
    // pre-bundle with "Transforming destructuring ... is not supported yet".
    // Pin the dev-time targets to es2022 to match `build.target` below.
    esbuild: {
      target: 'es2022',
    },
    optimizeDeps: {
      esbuildOptions: {
        target: 'es2022',
      },
    },
    build: {
      target: 'es2022',
      cssCodeSplit: true,
      cssMinify: true,
      sourcemap: false,
      chunkSizeWarningLimit: 700,
      modulePreload: { polyfill: false },
      rollupOptions: {
        output: {
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            // Match package folders exactly. A substring check for "react" or "motion"
            // pulled lucide-react and motion into both chunks and crashed production
            // with "Cannot read properties of undefined (reading 'createContext')".
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(norm)) {
              return 'vendor-react';
            }
            if (/\/node_modules\/(recharts|victory-vendor|d3-[^/]+)\//.test(norm)) {
              return 'vendor-charts';
            }
            if (/\/node_modules\/lucide-react\//.test(norm)) {
              return 'vendor-icons';
            }
            if (/\/node_modules\/(motion|framer-motion)\//.test(norm)) {
              return 'vendor-motion';
            }
            // Keep the landing page in its own parallel-loaded chunk so the entry
            // bundle stays under the single-asset performance budget and long-term
            // caching is finer-grained (HomePage changes no longer invalidate the
            // entry chunk, and vice versa).
            if (/\/src\/components\/pages\/HomePage\.tsx$/.test(norm)) {
              return 'page-home';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
