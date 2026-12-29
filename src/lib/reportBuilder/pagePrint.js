/**
 * Runs inside the frame that is printed, before the code Claude wrote for the report. It makes the
 * page fit for paper: whatever hides behind a tab is laid open, and a wide table turns the paper.
 * reportFrame.ts puts this text into the page as it is, so it uses nothing from outside.
 */
// oxlint-disable-next-line no-unused-vars
function startPrintPage(run) {
  // The frame may open windows such as print(), so the page's own code gets none of them.
  const print = window.print.bind(window)
  for (const name of ['print', 'alert', 'confirm', 'prompt']) window[name] = () => {}

  /** Long enough for the page's own code, which may draw after it is loaded. */
  const DRAWING_MS = 400
  /** Shorter than the app's own patience. A map or a photo that did not arrive by then is printed as it is. */
  const PARTS_MS = 7500
  const LOOK_AGAIN_MS = 100
  const PORTRAIT_WIDTH = 703
  const LANDSCAPE_WIDTH = 1032
  const SCROLLS = /auto|scroll/
  const HOLDS_NUMBERS = '[data-n],[data-chart],[data-show],.r-chart,table'

  /** Finished and not cancelled: a part that fades in would otherwise stay invisible. */
  function finishAnimations() {
    for (const animation of document.getAnimations()) {
      try {
        animation.finish()
      } catch {
        animation.cancel()
      }
    }
  }

  /** A tab is laid out like the tab beside it that is open. */
  function openDisplay(element) {
    const beside = [...element.parentElement.children].find((other) => other.tagName === element.tagName && getComputedStyle(other).display !== 'none')
    return beside ? getComputedStyle(beside).display : 'block'
  }

  function layOpen() {
    document.querySelectorAll('details').forEach((details) => (details.open = true))
    for (const element of document.body.querySelectorAll('*')) {
      if (!element.matches(HOLDS_NUMBERS) && !element.querySelector(HOLDS_NUMBERS)) continue
      const { display, visibility, position } = getComputedStyle(element)
      if (display === 'none') element.style.setProperty('display', openDisplay(element), 'important')
      if (visibility === 'hidden') element.style.setProperty('visibility', 'visible', 'important')
      // On paper a fixed part is repeated on every page, over what is there.
      if (position === 'fixed' || position === 'sticky') element.style.setProperty('position', 'static', 'important')
    }
  }

  /** Paper does not scroll: what a box hides would be missing from the file. Inner boxes first, because they make the outer ones longer. */
  function openScrollBoxes() {
    for (const element of [...document.body.querySelectorAll('*')].reverse()) {
      const { overflowX, overflowY } = getComputedStyle(element)
      if (!SCROLLS.test(overflowX + overflowY)) continue
      const isCut = element.scrollHeight > element.clientHeight + 1
      element.style.setProperty('overflow', 'visible', 'important')
      if (!isCut) continue
      element.style.setProperty('height', 'auto', 'important')
      element.style.setProperty('max-height', 'none', 'important')
    }
  }

  function neededWidth() {
    const tables = [...document.querySelectorAll('.r-scroll,.r-heat')].map((box) => window.innerWidth + box.scrollWidth - box.clientWidth)
    return Math.max(document.documentElement.scrollWidth, ...tables)
  }

  function choosePaper() {
    const width = neededWidth()
    if (width <= PORTRAIT_WIDTH + 1) return
    const style = document.createElement('style')
    style.textContent = '@page{size:A4 landscape}'
    document.head.append(style)
    if (width > LANDSCAPE_WIDTH) document.body.style.zoom = LANDSCAPE_WIDTH / width
  }

  /** Maps and photos come from the app, after the page is drawn. */
  async function waitForParts() {
    const until = Date.now() + PARTS_MS
    while (document.querySelector('.r-chart[aria-busy=true]') && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
  }

  const tell = (message) => parent.postMessage({ run, ...message }, '*')
  window.addEventListener('message', (event) => {
    if (event.source === parent && event.data?.print === run) print()
  })
  window.addEventListener('load', () => {
    setTimeout(async () => {
      finishAnimations()
      layOpen()
      await waitForParts()
      openScrollBoxes()
      choosePaper()
      tell({ printable: true, height: document.documentElement.scrollHeight })
    }, DRAWING_MS)
  })
}
