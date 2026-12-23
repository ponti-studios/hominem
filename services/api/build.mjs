import { build } from 'rolldown';

const sharedConfig = {
  tsconfig: './tsconfig.json',
  platform: 'node',
  // Bundle all npm packages into a self-contained artifact.
  // Node.js builtins are automatically external via platform: 'node'.
  // Exclude optional native add-ons that are try/catch required by pg and ws.
  // Vite is only loaded by the development server branch. Keep that optional
  // tool out of the production bundle and its optional devtools imports.
  external: ['pg-native', 'bufferutil', 'utf-8-validate', 'vite'],
};

await build({
  ...sharedConfig,
  input: 'src/index.ts',
  output: { file: 'dist/index.mjs', format: 'esm', codeSplitting: false },
});
