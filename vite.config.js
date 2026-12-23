import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version: mediapipeVersion } = JSON.parse(readFileSync(
  new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url),
  'utf8',
));

export default defineConfig({
  base: './',
  define: {
    __MEDIAPIPE_VERSION__: JSON.stringify(mediapipeVersion),
  },
});
