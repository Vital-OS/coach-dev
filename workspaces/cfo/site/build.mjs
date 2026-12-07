import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const output = path.join(root, 'dist-workspace-cloud')
await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
for (const file of ['index.html', 'styles.css', 'app.js']) {
  await cp(path.join(root, file), path.join(output, file))
}
