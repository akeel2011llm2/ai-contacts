import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Load the project-root .env regardless of the server's working directory
// (npm workspaces run scripts with cwd = server/).
dotenv.config({ path: path.resolve(here, '../.env') });
