import dotenv from 'dotenv';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Load the project-root .env regardless of the server's working directory
// (npm workspaces run scripts with cwd = server/). The source lives at
// server/env.ts (one level below the root) while the build lives at
// server/dist/env.js (two levels below), so walk up to find the root .env.
let dir = here;
let envPath: string | undefined;
for (let i = 0; i < 4; i++) {
  const candidate = path.resolve(dir, '.env');
  if (existsSync(candidate)) {
    envPath = candidate;
    break;
  }
  dir = path.dirname(dir);
}
dotenv.config(envPath ? { path: envPath } : undefined);
