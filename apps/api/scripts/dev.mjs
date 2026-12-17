import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tscBin = path.join(apiRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

// 1. Initial compile so dist/main.js exists with full emitDecoratorMetadata.
const initial = spawnSync(tscBin, ['-p', 'tsconfig.json'], {
  cwd: apiRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (initial.status !== 0) {
  process.exit(initial.status ?? 1);
}

// 2. Run tsc --watch and node --watch dist/main.js side by side.
const tscWatch = spawn(tscBin, ['-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'], {
  cwd: apiRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const server = spawn(process.execPath, ['--watch', 'dist/main.js'], {
  cwd: apiRoot,
  stdio: 'inherit',
});

function shutdown(code = 0) {
  tscWatch.kill();
  server.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

server.on('exit', (code) => {
  if (code !== null && code !== 0) {
    shutdown(code);
  }
});
