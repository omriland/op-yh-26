import type { Decorator, Preview } from '@storybook/react-vite'
import '../src/index.css'
import { ToastProvider } from '../src/components/ui/Toast'
import { withAuth } from './decorators/withAuth'

type ThemeName = 'field' | 'command'

// Applied on <html> as well as the story wrapper, so HeroUI portals are themed too.
function applyDocumentSettings(theme: ThemeName) {
  const root = document.documentElement
  root.lang = 'he'
  root.dir = 'rtl'
  root.dataset.theme = theme
}

const withThemeAndDirection: Decorator = (Story, context) => {
  const theme: ThemeName = context.globals.theme === 'command' ? 'command' : 'field'
  applyDocumentSettings(theme)
  return (
    <div data-theme={theme} dir="rtl" lang="he" style={{ minHeight: '100%', padding: 16 }}>
      <Story />
    </div>
  )
}

const withToasts: Decorator = (Story) => (
  <ToastProvider>
    <Story />
  </ToastProvider>
)

// Breakpoints from design-system-design-instructions/04-layout.md.
const viewports = {
  mobile: { name: 'Mobile (≤640)', styles: { width: '390px', height: '844px' }, type: 'mobile' },
  tablet: { name: 'Tablet (641–1024)', styles: { width: '820px', height: '1180px' }, type: 'tablet' },
  desktop: { name: 'Desktop (≥1025)', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
}

const preview: Preview = {
  decorators: [withAuth, withToasts, withThemeAndDirection],
  globalTypes: {
    theme: {
      description: 'Theme context',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'field', title: 'Field / שטח' },
          { value: 'command', title: 'Command / מפקדה' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'field' },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: viewports },
    controls: { matchers: { color: /(background|color)$/i } },
  },
}

export default preview
