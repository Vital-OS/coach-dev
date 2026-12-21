import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Cloud practice has no dependency on local Plan/Fitness checkouts or Python.
export default defineConfig({
  root: import.meta.dirname,
  envDir: resolve(import.meta.dirname, '..'),
  publicDir: false,
  base: './',
  build: {
    outDir: resolve(import.meta.dirname, '../dist-workspace-cloud'),
    emptyOutDir: true,
    rollupOptions: {
      input: { 'coach-centre': resolve(import.meta.dirname, 'coach-centre.html'), practice: resolve(import.meta.dirname, 'practice.html') },
    },
  },
})
