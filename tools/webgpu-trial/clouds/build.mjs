/* Bundles the clouds trial into playground_pages/webgpu-trial/clouds.js. node build.mjs ; same variables as ../build.mjs */
import { execFileSync } from 'node:child_process'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), out = join(here, '../../../playground_pages/webgpu-trial'), T = process.env.THREE187 || '/tmp/three187/package';
execFileSync(process.env.ESBUILD || '/tmp/es/node_modules/.bin/esbuild', [join(here, 'clouds.js'), '--bundle', '--format=esm', '--external:three', `--alias:three/webgpu=${T}/build/three.webgpu.js`, `--outfile=${out}/clouds.js`, '--log-level=error', '--minify-whitespace'], { stdio: 'inherit' });
