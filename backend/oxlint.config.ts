import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '.wrangler/**'],
  rules: {
    // Repo convention uses T[] syntax across frontend, shared, and backend.
    'typescript/array-type': ['error', { default: 'array' }],
  },
  overrides: [
    {
      // Workers surface unhandled exceptions in Workers Logs via console.error.
      files: ['src/index.ts'],
      rules: {
        'no-console': ['error', { allow: ['error'] }],
      },
    },
  ],
})
