// Before `vite build` (npm run build): Tafac's MCP server (mcp/tafac-mcp.js)
// and the page's modules it reads, in one file, nothing else to install.
// vite.config.js puts it in the build (served at /tafac-mcp.mjs) and its
// sha256 in the page (Réglages › Agents IA checks the download against it).
// Node's own modules stay imports.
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
    outDir: path.join(ROOT, 'node_modules/.cache/tafac-mcp'),
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'tafac-mcp.mjs', inlineDynamicImports: true } },
  },
})
