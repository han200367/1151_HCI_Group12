import { cp, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const destination = path.join(root, 'public', 'wasm');

try {
  const entries = await readdir(source);
  await mkdir(destination, { recursive: true });
  await Promise.all(entries.map((entry) => cp(path.join(source, entry), path.join(destination, entry), { recursive: true })));
  console.log(`Copied MediaPipe WASM assets to ${path.relative(root, destination)}.`);
} catch (error) {
  console.error('Unable to prepare local MediaPipe WASM assets:', error);
  process.exitCode = 1;
}
