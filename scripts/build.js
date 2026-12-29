const fs = require('fs');
const { build } = require('esbuild');

async function main() {
  fs.mkdirSync('dist', { recursive: true });
  await build({
    entryPoints: ['src/worker.ts'],
    outfile: 'dist/_worker.js',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'info',
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
