// vite.config.ts
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

import { readFileSync, readdirSync, existsSync, createReadStream, statSync } from 'fs';
import { fileURLToPath } from 'url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

const ROOT = fileURLToPath(new URL('.', import.meta.url));
/**
 * Firmware images offered by the flash modal. Never part of the bundle: the
 * container gets the folder from the host through a bind mount, see
 * doc/docker_deployment.md. Not in git either.
 */
const FIRMWARE_DIR = 'bin';

/**
 * The flash modal lists `bin/` at runtime instead of build time, so dropping a
 * new firmware on the server is enough. In the container nginx `autoindex`
 * serves that listing; here we mimic it for `vite dev` and `vite preview`.
 */
function firmwareBin(): Plugin {
  const dir = `${ROOT}${FIRMWARE_DIR}`;

  const binFiles = (): string[] => {
    const entries = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
    return entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.bin'))
      .map((entry) => entry.name);
  };

  /** Same shape as nginx `autoindex_format json`, date included. */
  const listing = () =>
    binFiles().map((name) => {
      let mtime: string | null = null;
      try {
        mtime = statSync(`${dir}/${name}`).mtime.toUTCString();
      } catch {
        /* ignore */
      }
      return { name, type: 'file', mtime };
    });

  const handler = (
    req: IncomingMessage,
    res: ServerResponse,
    next: (err?: unknown) => void,
  ): void => {
    const url = decodeURIComponent((req.url ?? '').split('?')[0]);
    const base = `/${FIRMWARE_DIR}/`;

    if (url === base || url === base.slice(0, -1)) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-cache');
      res.end(JSON.stringify(listing()));
      return;
    }

    if (!url.startsWith(base)) {
      next();
      return;
    }

    const name = url.slice(base.length);
    if (!binFiles().includes(name)) {
      next();
      return;
    }

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    createReadStream(`${dir}/${name}`).pipe(res);
  };

  return {
    name: 'firmware-bin',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [
    basicSsl(),
    react({
      babel: {
        plugins: [
          [
            'babel-plugin-styled-components',
            {
              displayName: true,
              fileName: true,
              ssr: false,
              pure: true,
            },
          ],
        ],
      },
    }),
    firmwareBin(),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  server: {
    host: true,
  },
  esbuild: {
    drop: process.env.NODE_ENV === 'production' ? ['console', 'debugger'] : [],
  },
});
