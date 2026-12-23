import appConfig from '../src/app/vite.config.js'
import { resolve } from 'node:path'

// Reuse the pinned Plan aliases and API proxy, but own the workspace entries/output.
export default async (env) => {
  const config = await appConfig({ ...env, mode: 'coach' })
  return {
    ...config,
    root: import.meta.dirname,
    publicDir: false,
    server: { ...config.server, port: 5904 },
    build: {
      ...config.build,
      outDir: resolve(import.meta.dirname, '../dist-workspace'),
      rollupOptions: {
        ...config.build.rollupOptions,
        input: Object.fromEntries(
          ['coach-centre', 'local', 'clientforge', 'ceo', 'coo', 'practice'].map((name) => [
            name,
            resolve(import.meta.dirname, `${name}.html`),
          ]),
        ),
      },
    },
  }
}
