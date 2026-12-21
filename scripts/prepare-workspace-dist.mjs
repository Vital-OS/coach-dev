import './build-workspace-markdown.mjs'
import { copyFileSync, cpSync, mkdirSync } from 'node:fs'
copyFileSync('dist-workspace/coach-centre.html', 'dist-workspace/index.html')
// Only browser resources, never prompts, knowledge, credentials or runtime files.
for (const role of ['coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo']) {
  mkdirSync(`dist-workspace/workspaces/${role}`, { recursive: true })
  cpSync(`workspaces/${role}/dashboard.html`, `dist-workspace/workspaces/${role}/dashboard.html`)
}
cpSync('workspaces/_shared', 'dist-workspace/workspaces/_shared', {
  recursive: true,
  filter: (path) => !/\.(?:bak|map)$/.test(path) && !path.endsWith('-source.js'),
})
