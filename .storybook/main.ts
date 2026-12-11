import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { StorybookConfig } from '@storybook/react-vite'
import { mergeConfig } from 'vite'

const storybookDir = path.dirname(fileURLToPath(import.meta.url))

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx', '../src/**/*.mdx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  framework: '@storybook/react-vite',
  async viteFinal(baseConfig) {
    return mergeConfig(baseConfig, {
      plugins: [tailwindcss(), react()],
      resolve: {
        alias: [
          {
            // Matches "./supabase", "../lib/supabase" and "../../lib/supabase" from src/.
            find: /^(\.{1,2}\/)+(lib\/)?supabase$/,
            replacement: path.join(storybookDir, 'mocks/supabase.ts'),
          },
        ],
      },
      define: {
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://storybook.invalid'),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('storybook-placeholder-key'),
        'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(''),
        // Non-empty, so the update notice can compare it with a newer version.
        'import.meta.env.VITE_APP_VERSION': JSON.stringify('storybook'),
      },
    })
  },
}

export default config
