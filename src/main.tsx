import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PostHogErrorBoundary, PostHogProvider } from '@posthog/react'
import './index.css'
import './lib/bindAppViewport'
import { POSTHOG_TOKEN, posthogOptions } from './lib/posthog'
import { initDatadog } from './lib/datadog'
import { reportCrash } from './lib/crashReport'
import App from './App.tsx'

initDatadog()

const app = POSTHOG_TOKEN ? (
  <PostHogProvider apiKey={POSTHOG_TOKEN} options={posthogOptions}>
    <PostHogErrorBoundary
      fallback={
        <div className="shell" data-theme="field">
          <main className="shell__main">
            <p className="t-body">משהו השתבש. רעננו את העמוד ונסו שוב.</p>
          </main>
        </div>
      }
    >
      <App />
    </PostHogErrorBoundary>
  </PostHogProvider>
) : (
  <App />
)

/** Runs when the "משהו השתבש" message replaces the page. */
function handlePageCrash(error: unknown) {
  // React logs the error itself unless this handler is set. Datadog reads it from the console.
  console.error(error)
  void reportCrash(error)
}

createRoot(document.getElementById('root')!, { onCaughtError: handlePageCrash }).render(
  <StrictMode>{app}</StrictMode>,
)
