import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageDirectory = dirname(require.resolve('@mediapipe/tasks-vision'));
const destination = new URL('../public/wasm/', import.meta.url);

mkdirSync(destination, { recursive: true });
cpSync(join(packageDirectory, 'wasm'), destination, { recursive: true });
