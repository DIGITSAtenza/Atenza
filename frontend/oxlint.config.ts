import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '.astro/**', 'dist/**'],
  // Migration baseline: rules with 0 findings across src/ are promoted to preset errors.
  overrides: [
    {
      files: ['**/*'],
      rules: {
        curly: 'warn',
        'no-unused-vars': 'warn',
        'quality/no-chained-type-assertions': 'warn',
        'react/exhaustive-deps': 'warn',
        'react/immutability': 'warn',
        'react/purity': 'warn',
        'react/set-state-in-effect': 'warn',
        'typescript/array-type': ['error', { default: 'array' }],
        'typescript/no-unnecessary-type-assertion': 'warn',
        'typescript/no-unsafe-argument': 'warn',
        'typescript/no-unsafe-assignment': 'warn',
        'typescript/no-unsafe-call': 'warn',
        'typescript/no-unsafe-member-access': 'warn',
        'typescript/no-unsafe-return': 'warn',
        'typescript/no-unsafe-type-assertion': 'warn',
        'unicorn/catch-error-name': 'warn',
        'unicorn/consistent-function-scoping': 'warn',
        'unicorn/numeric-separators-style': 'warn',
      },
    },
    {
      // Node CLI verification and maintenance scripts print directly to stdout/stderr.
      files: ['scripts/**/*'],
      rules: {
        'no-console': 'off',
      },
    },
  ],
})
