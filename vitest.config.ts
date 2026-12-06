import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // Placeholders so modules that import the Supabase client load without a .env file.
    env: {
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    // src/lib/supabase.ts builds the client on import and throws without a URL.
    // Tests never reach the network, so a placeholder keeps them runnable on a
    // machine or CI job that has no .env.local.
    env: {
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
  },
})
