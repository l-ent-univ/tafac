// After `vite build` (npm run build): Tafac's MCP server (mcp/tafac-mcp.js)
// and the page's modules it reads, in one file the server serves at
// /tafac-mcp.mjs (Réglages › Agents IA downloads it from there). Node's own
// modules stay imports; nothing else is left to install.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

await build({
  configFile: false,
  root: ROOT,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: {
    ssr: path.join(ROOT, 'mcp/tafac-mcp.js'),
    outDir: path.join(ROOT, 'dist'),
    emptyOutDir: false,
    target: 'node20',
    minify: false,
    copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'tafac-mcp.mjs', inlineDynamicImports: true } },
  },
})
