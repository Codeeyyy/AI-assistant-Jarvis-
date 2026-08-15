// Central project-root resolver so every module builds absolute paths from
// its own location — not from the process CWD. Works no matter where the
// process is started from.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const ROOT = path.resolve(__dirname)
export const dir = (...parts) => path.join(ROOT, ...parts)