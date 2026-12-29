/**
 * Runs inside the sealed frame, before the code Claude wrote for the report. It fills in the
 * numbers, draws the ready-made charts and tells the app about clicks, errors and numbers that
 * came from nowhere. reportFrame.ts puts this text into the page as it is, so it uses nothing
 * from outside and is plain JavaScript.
 */
// oxlint-disable-next-line no-unused-vars
function startReportPage(data, knownNumbers, run) {
  const MAX_ERROR_CHARS = 300
  const TABLE_ROWS = 200
  const SERIES_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((place) => `var(--c${place})`)
  const colorAt = (place) => SERIES_COLORS[place % SERIES_COLORS.length]
  // The page has no network by its policy. The policy does not name direct calls between browsers,
  // so they are closed here, and so are frames inside the page, which would bring their own.
  window.RTCPeerConnection = undefined
  window.webkitRTCPeerConnection = undefined
  // The browser's own functions are kept aside, because the page's code can replace them.
  const { apply } = Reflect
  const { querySelectorAll } = Document.prototype
  const removeElement = Element.prototype.remove
  Element.prototype.attachShadow = undefined
  Element.prototype.setHTMLUnsafe = undefined
  ShadowRoot.prototype.setHTMLUnsafe = undefined
  Document.parseHTMLUnsafe = undefined
  Document.prototype.write = undefined
  Document.prototype.writeln = undefined
  const removeFrames = () => {
    const frames = apply(querySelectorAll, document, ['iframe,frame,object,embed'])
    for (let place = 0; place < frames.length; place++) apply(removeElement, frames[place], [])
  }
  new MutationObserver(removeFrames).observe(document, { childList: true, subtree: true })

  // The page is drawn while the manager may be typing in the chat, so it takes the keyboard only
  // after somebody touched it.
  const ownFocus = [HTMLElement, SVGElement].map(({ prototype }) => [prototype, prototype.focus])
  ownFocus.forEach(([prototype]) => (prototype.focus = () => {}))
  const allowFocus = () => ownFocus.forEach(([prototype, focus]) => (prototype.focus = focus))
  window.addEventListener('pointerdown', allowFocus, { capture: true, once: true })
  window.addEventListener('keydown', allowFocus, { capture: true, once: true })

  const tell = (message) => parent.postMessage({ run, ...message }, '*')
  const tellError = (error) => tell({ error: String(error?.message ?? error).slice(0, MAX_ERROR_CHARS) })
  const guarded = (work) => {
    try {
      work()
    } catch (error) {
      tellError(error)
    }
  }
  window.addEventListener('error', (event) => tellError(event.message))
  window.addEventListener('unhandledrejection', (event) => tellError(event.reason))

  // ---- Text and numbers ----
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  const esc = (value) => String(value).replace(/[&<>"']/g, (character) => ENTITIES[character])
  const calculated = new Set()
  const remember = (text) => {
    calculated.add(text.replace(/[%,]/g, ''))
    return text
  }
  const num = (value) =>
    typeof value === 'number' ? remember(value.toLocaleString('he-IL', { maximumFractionDigits: 1 })) : String(value ?? '')
  const pct = (part, whole) => remember(whole ? `${Math.round((part / whole) * 100)}%` : '0%')
  const sum = (values) => values.reduce((total, value) => total + value, 0)
  const highest = (values) => Math.max(1, ...values)

  function queryOf(id) {
    if (!Object.hasOwn(data, id)) throw new Error(`אין שאילתה בשם ${id}`)
    return data[id]
  }

  function changeText(query, measure) {
    const value = query.values[measure]
    const previous = query.previous[measure]
    if (previous === null) return 'אין נתונים מהתקופה הקודמת'
    if (value === previous) return `ללא שינוי מול ${query.previousText}`
    return `${num(Math.abs(value - previous))} ${value > previous ? 'יותר' : 'פחות'} מול ${query.previousText}`
  }

  /** "sum.events", "sum.events.change", "byLead.0.1", "byLead.0.label" */
  function lookUp(path) {
    const [id, first, second] = path.split('.')
    const query = queryOf(id)
    if (query.kind === 'missing') return { text: '—' }
    if (query.kind === 'total') {
      if (!Object.hasOwn(query.values, first)) throw new Error(`אין מדד ${first} בשאילתה ${id}`)
      if (second === 'change') return { text: changeText(query, first) }
      if (second === 'previous') return { text: num(query.previous[first]) }
      return { text: num(query.values[first]), show: `${id}.${first}` }
    }
    const row = query.rows[Number(first)]
    if (!row) return { text: '' }
    if (second === 'label') return { text: row.label ?? '' }
    const place = Number(second) || 0
    const value = (row.parts ?? row.values)[place]
    return query.kind === 'list' ? { text: num(value) } : { text: num(value), show: `${id}.${first}.${place}` }
  }

  // ---- Ready-made charts ----
  const NO_ROWS = '<p class="r-none">אין נתונים להצגה</p>'
  const button = (show, spoken, inside, extra = '') =>
    `<button type="button" data-show="${show}" aria-label="${esc(spoken)}" title="${esc(spoken)}" ${extra}>${inside}</button>`

  /** The first rows, or the latest ones when the rows are days, weeks or months. */
  function limited(rows, limit) {
    if (!limit) return rows
    return rows.some((row) => row.date) ? rows.slice(-limit) : rows.slice(0, limit)
  }

  /** The rows a chart draws. Each keeps its place in the query, so a click opens the right records. */
  function rowsOf(query, options) {
    const measure = options.measure ?? 0
    const rows = query.rows.map((row, place) => ({ ...row, place, value: row.values[measure] ?? 0 }))
    return limited(rows, options.limit)
  }
  const showOf = (id, row, options) => (row.parts ? `${id}.${row.place}` : `${id}.${row.place}.${options.measure ?? 0}`)
  const highlight = (options, row) => (options.highlight === row.label ? 'class="r-mark"' : '')

  function spokenRow(query, row) {
    if (!row.parts) return `${row.label}: ${num(row.value)}`
    const parts = row.parts.map((value, place) => `${query.series[place]} ${num(value)}`)
    return `${row.label}: ${num(row.value)} (${parts.join(', ')})`
  }

  function legend(names) {
    if (names.length < 2) return ''
    const items = names.map((name, place) => `<li><i style="background:${colorAt(place)}"></i>${esc(name)}</li>`)
    return `<ul class="r-legend">${items.join('')}</ul>`
  }

  function barParts(row) {
    if (!row.parts) return '<i style="flex:1"></i>'
    return row.parts.map((value, place) => (value ? `<i style="flex:${value};background:${colorAt(place)}"></i>` : '')).join('')
  }

  function timeAxis(rows) {
    const step = Math.ceil(rows.length / 9)
    const ticks = rows.map((row, place) => `<span>${place % step ? '' : esc(row.label)}</span>`)
    const note = rows.some((row) => row.partial) ? '<p class="r-note">התקופה הראשונה או האחרונה חלקית</p>' : ''
    return `<div class="r-ticks">${ticks.join('')}</div>${note}`
  }

  function bars(id, query, options) {
    const rows = rowsOf(query, options)
    const top = highest(rows.map((row) => row.value))
    const lines = rows.map((row) => {
      const run = `<span class="r-run" style="width:${(row.value / top) * 100}%">${barParts(row)}</span>`
      const inside = `<span>${esc(row.label)}</span>${run}<b>${num(row.value)}</b>`
      return button(showOf(id, row, options), spokenRow(query, row), inside, highlight(options, row))
    })
    return legend(query.series) + lines.join('')
  }

  function columns(id, query, options) {
    const rows = rowsOf(query, options)
    const top = highest(rows.map((row) => row.value))
    const hasRoomForNumbers = rows.length <= 14
    const marks = rows.map((row) => {
      const run = `<span class="r-run" style="height:${(row.value / top) * 82}%">${barParts(row)}</span>`
      const inside = (hasRoomForNumbers ? num(row.value) : '') + run
      return button(showOf(id, row, options), spokenRow(query, row), inside, highlight(options, row))
    })
    return `${legend(query.series)}<div class="r-plot">${marks.join('')}</div>${timeAxis(rows)}`
  }

  const MAX_LINES = 8
  function line(id, query, options) {
    const rows = rowsOf(query, options)
    const names = query.series.length ? query.series : query.names
    const isSplit = query.series.length > 0
    const places = names.map((_, place) => place)
    const shown = places.filter((place) => isSplit || options.measure === undefined || place === options.measure).slice(0, MAX_LINES)
    const leftOut = isSplit && names.length > MAX_LINES ? `<p class="r-note">מוצגים ${MAX_LINES} קווים מתוך ${num(names.length)}</p>` : ''
    const lines = shown.map((place) => rows.map((row) => (row.parts ?? row.values)[place] ?? 0))
    const top = highest(lines.flat())
    const x = (place) => 100 - ((place + 0.5) / rows.length) * 100
    const y = (value) => 96 - (value / top) * 88
    const pointsOf = (values) => values.map((value, place) => `${x(place)},${y(value)}`).join(' ')
    const area =
      options.area && lines.length === 1
        ? `<polygon points="${x(0)},96 ${pointsOf(lines[0])} ${x(rows.length - 1)},96" fill="${colorAt(0)}" opacity=".14"/>`
        : ''
    const drawn = lines.map((values, place) => `<polyline points="${pointsOf(values)}" style="stroke:${colorAt(place)}"/>`)
    const marks = rows.map((row, at) => {
      const spoken = shown.map((place, order) => `${names[place]} ${num(lines[order][at])}`).join(', ')
      const dots = lines.map((values, order) => `<i style="inset-block-start:${y(values[at])}%;background:${colorAt(order)}"></i>`)
      const show = isSplit ? `${id}.${row.place}` : `${id}.${row.place}.${shown[0]}`
      return button(show, `${row.label}: ${spoken}`, dots.join(''))
    })
    const picture = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${area}${drawn.join('')}</svg>`
    return `${legend(shown.map((place) => names[place]))}<div class="r-plot r-lines"><small>${num(top)}</small>${picture}${marks.join('')}</div>${timeAxis(rows)}${leftOut}`
  }

  /** An average is not a part of anything. */
  function checkIsPart(id, query, measure) {
    if (query.averages.includes(measure)) throw new Error(`אי אפשר להציג ממוצע כחלק מהשלם (שאילתה ${id}). צריך bars או columns`)
  }

  function share(id, query, options) {
    const measure = options.measure ?? 0
    checkIsPart(id, query, measure)
    const whole = query.whole[measure]
    const rows = rowsOf(query, options)
    const lines = rows.map((row) => {
      const track = `<span class="r-track"><i style="width:${(row.value / (whole || 1)) * 100}%"></i></span>`
      const inside = `<span>${esc(row.label)}</span>${track}<b>${pct(row.value, whole)}</b><small>${num(row.value)}</small>`
      return button(showOf(id, row, options), spokenRow(query, row), inside, highlight(options, row))
    })
    const notes = []
    if (query.total > rows.length) notes.push(`מוצגות ${num(rows.length)} שורות מתוך ${num(query.total)}. האחוזים הם מהכול.`)
    if (query.overlapping.includes(measure)) notes.push('אותו דבר יכול להיספר בכמה שורות, ולכן האחוזים יחד עוברים 100%.')
    return lines.join('') + (notes.length ? `<p class="r-note">${notes.join(' ')}</p>` : '')
  }

  /** At most eight slices: the small ones, and the rows the query left out, become one, "אחר". */
  function slicesOf(query, options) {
    const rows = rowsOf(query, { measure: options.measure }).filter((row) => row.value > 0)
    const isAll = rows.length <= 8 && query.total <= query.rows.length
    const named = isAll ? rows : rows.slice(0, 7)
    const rest = query.rowsSum[options.measure ?? 0] - sum(named.map((row) => row.value))
    return !isAll && rest > 0 ? [...named, { label: 'אחר', value: rest }] : named
  }

  function donut(id, query, options) {
    const measure = options.measure ?? 0
    checkIsPart(id, query, measure)
    const slices = slicesOf(query, options)
    const whole = sum(slices.map((slice) => slice.value))
    if (!whole) return NO_ROWS
    let from = 0
    const ring = slices.map((slice, place) => {
      const long = (slice.value / whole) * 100
      const dash = `stroke-dasharray="${Math.max(0, long - 0.8)} ${100 - long + 0.8}" stroke-dashoffset="${-from}"`
      from += long
      return `<circle r="${options.isPie ? 9 : 16}" cx="21" cy="21" pathLength="100" ${dash} style="stroke:${colorAt(place)}"/>`
    })
    const names = slices.map((slice, place) => {
      const inside = `<i style="background:${colorAt(place)}"></i><span>${esc(slice.label)}</span><b>${pct(slice.value, whole)}</b><small>${num(slice.value)}</small>`
      if (slice.place === undefined) return `<div class="r-other">${inside}</div>`
      return button(showOf(id, slice, options), spokenRow(query, slice), inside)
    })
    const middle = options.isPie ? '' : `<text x="21" y="23">${num(whole)}</text>`
    return `<svg viewBox="0 0 42 42" aria-hidden="true"><g transform="rotate(-90 21 21)">${ring.join('')}</g>${middle}</svg><div>${names.join('')}</div>`
  }

  function heat(id, query) {
    const headings = query.series.length ? query.series : query.names
    const cellsOf = (row) => row.parts ?? row.values
    const top = highest(query.rows.flatMap(cellsOf))
    const tone = (strength) =>
      `background:color-mix(in srgb,var(--c1) ${Math.round(6 + strength * 94)}%,var(--card));color:${strength > 0.5 ? 'var(--on)' : 'var(--ink)'}`
    const rows = query.rows.map((row, at) => {
      const cells = cellsOf(row).map((value, place) =>
        button(`${id}.${at}.${place}`, `${row.label}, ${headings[place]}: ${num(value)}`, num(value), `style="${tone(value / top)}"`),
      )
      return `<span>${esc(row.label)}</span>${cells.join('')}`
    })
    const heads = headings.map((heading) => `<span class="r-h">${esc(heading)}</span>`)
    return `<div class="r-cells" style="grid-template-columns:minmax(64px,auto) repeat(${headings.length},minmax(34px,1fr))"><span></span>${heads.join('')}${rows.join('')}</div>`
  }

  function scatter(id, query, options) {
    if (query.names.length < 2) throw new Error(`לתרשים scatter צריך שני מדדים בשאילתה ${id}`)
    const rows = rowsOf(query, options)
    const [across, up] = query.names
    const topAcross = highest(rows.map((row) => row.values[0]))
    const topUp = highest(rows.map((row) => row.values[1]))
    const dots = rows.map((row, order) => {
      const [first, second] = row.values
      const place = `inset-inline-start:${(first / (topAcross * 1.08)) * 100}%;inset-block-end:${(second / (topUp * 1.12)) * 100}%`
      const spoken = `${row.label}: ${across} ${num(first)}, ${up} ${num(second)}`
      return button(`${id}.${row.place}.0`, spoken, `<i></i>${order < 3 ? `<span>${esc(row.label)}</span>` : ''}`, `style="${place}"`)
    })
    return `<small>${esc(up)}</small><div class="r-plot">${dots.join('')}</div><p class="r-axis"><span>0</span><span>${esc(across)}</span><span>${num(topAcross)}</span></p>`
  }

  /** A date is written day first, so it is turned around to sort by time. */
  const sortable = (value) => String(value).replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3.$2.$1')
  function compareCells(first, second) {
    if (typeof first === 'number' && typeof second === 'number') return first - second
    return sortable(first).localeCompare(sortable(second), 'he')
  }

  function table(id, query, options) {
    const isList = query.kind === 'list'
    const headings = isList ? query.names : [query.by, ...(query.series.length ? query.series : query.names)]
    const rows = query.rows.map((row, place) => ({
      place,
      date: row.date,
      cells: isList ? row.values : [row.label, ...(row.parts ?? row.values)],
    }))
    const { sort } = options
    if (sort) {
      // Periods already stand in order, and their short names do not say it.
      const isByPeriod = !isList && sort.column === 0 && query.rows.some((row) => row.date)
      const compare = isByPeriod ? (a, b) => a.place - b.place : (a, b) => compareCells(a.cells[sort.column], b.cells[sort.column])
      rows.sort((a, b) => compare(a, b) * (sort.isUp ? 1 : -1))
    }
    const shown = sort ? rows.slice(0, options.limit ?? TABLE_ROWS) : limited(rows, options.limit ?? TABLE_ROWS)
    const isNumeric = headings.map((_, place) => rows.length > 0 && rows.every((row) => typeof row.cells[place] === 'number'))
    const numberClass = (place) => (isNumeric[place] ? 'class="n"' : '')
    const cell = (row, value, place) => {
      if (isList || place === 0) return `<td ${numberClass(place)}>${typeof value === 'number' ? num(value) : esc(value || '—')}</td>`
      const spoken = `${row.cells[0]}, ${headings[place]}: ${num(value)}`
      return `<td class="n">${button(`${id}.${row.place}.${place - 1}`, spoken, num(value))}</td>`
    }
    const arrow = (place) => (sort?.column === place ? (sort.isUp ? ' ↑' : ' ↓') : '')
    const heads = headings.map(
      (heading, place) => `<th ${numberClass(place)}><button type="button" data-sort="${place}">${esc(heading)}${arrow(place)}</button></th>`,
    )
    const lines = shown.map((row) => `<tr>${row.cells.map((value, place) => cell(row, value, place)).join('')}</tr>`)
    const note = query.total > shown.length ? `<p class="r-note">מוצגות ${num(shown.length)} שורות מתוך ${num(query.total)}</p>` : ''
    return `<div class="r-scroll"><table><thead><tr>${heads.join('')}</tr></thead><tbody>${lines.join('')}</tbody></table></div>${note}`
  }

  const CHARTS = {
    bars,
    columns,
    line,
    share,
    donut,
    pie: (id, query, options) => donut(id, query, { ...options, isPie: true }),
    heat,
    scatter,
    table,
  }

  function setColors(box, colors) {
    // Resolved first, so a colour may itself be one of the page's variables.
    const variables = getComputedStyle(document.documentElement)
    const resolved = colors.slice(0, 8).map((color) => String(color).replace(/var\((--[\w-]+)\)/g, (_, name) => variables.getPropertyValue(name)))
    resolved.forEach((color, place) => box.style.setProperty(`--c${place + 1}`, color))
  }

  /** Draws a ready-made chart into an element. The report may also draw anything of its own from R.data. */
  function chart(element, wantedKind, id, options = {}) {
    const box = typeof element === 'string' ? document.querySelector(element) : element
    if (!box) throw new Error(`אין בדף אלמנט לתרשים ${wantedKind}`)
    if (!Object.hasOwn(CHARTS, wantedKind)) throw new Error(`אין תרשים מסוג ${wantedKind}`)
    const query = queryOf(id)
    if (query.kind === 'missing') {
      box.innerHTML = '<p class="r-none">הנתון הזה כבר לא קיים במערכת</p>'
      return
    }
    // Parts that overlap do not make a circle.
    const isCircle = wantedKind === 'donut' || wantedKind === 'pie'
    const kind = isCircle && query.kind === 'group' && query.overlapping.includes(options.measure ?? 0) ? 'share' : wantedKind
    if (query.kind === 'total' || (query.kind === 'list' && kind !== 'table')) throw new Error(`השאילתה ${id} לא מתאימה לתרשים ${kind}`)
    box.classList.add('r-chart', `r-${kind}`)
    if (kind === 'pie') box.classList.add('r-donut')
    setColors(box, options.colors ?? [])
    if (options.height) box.style.setProperty('--height', `${parseInt(options.height, 10)}px`)
    box.innerHTML = query.rows.length ? CHARTS[kind](id, query, options) : NO_ROWS
    box.querySelectorAll('[data-sort]').forEach((heading) => {
      heading.onclick = () => {
        const column = Number(heading.dataset.sort)
        const isUp = options.sort?.column === column ? !options.sort.isUp : column === 0
        chart(box, kind, id, { ...options, sort: { column, isUp } })
      }
    })
  }

  window.R = { data, num, pct, esc, chart, text: (path) => lookUp(path).text }

  // ---- Clicks ----
  function makeClickable(element) {
    element.tabIndex = 0
    element.setAttribute('role', 'button')
  }
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]')
    if (link && !link.getAttribute('href').startsWith('#')) event.preventDefault()
    const target = event.target.closest('[data-show]')
    if (target) tell({ show: target.dataset.show })
  })
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (!event.target.matches('[role=button][data-show]')) return
    event.preventDefault()
    tell({ show: event.target.dataset.show })
  })
  document.addEventListener('submit', (event) => event.preventDefault())
  window.addEventListener('message', ({ source, data: message }) => {
    if (source !== parent || message?.run !== run || !message.rename) return
    const { from, to } = message.rename
    document.querySelectorAll('h1').forEach((heading) => {
      if (!heading.childElementCount && heading.textContent.trim() === from) heading.textContent = to
    })
  })

  // ---- Numbers from nowhere ----
  /** Small numbers are left out: days, hours and the marks of an axis. */
  const LARGEST_SMALL_NUMBER = 31
  function strangeNumbers() {
    const known = new Set([...knownNumbers, ...calculated])
    const found = new Set()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const { parentElement, data: text } = walker.currentNode
      if (!parentElement || parentElement.closest('script,style,noscript,.r-chart')) continue
      for (const [written] of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
        const plain = written.replace(/,/g, '')
        if (Number(plain) > LARGEST_SMALL_NUMBER && !known.has(plain)) found.add(plain)
      }
    }
    return [...found].slice(0, 6)
  }

  // ---- Start ----
  function fillNumber(element) {
    const { text, show } = lookUp(element.dataset.n)
    element.textContent = text
    if (show) element.dataset.show = show
  }
  /** A number wider than its card is made smaller, never cut. */
  function shrinkToFit(element) {
    for (let step = 0; step < 14 && element.clientWidth && element.scrollWidth > element.clientWidth + 1; step++) {
      element.style.fontSize = `${parseFloat(getComputedStyle(element).fontSize) * 0.92}px`
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const numbers = document.querySelectorAll('[data-n]')
    numbers.forEach((element) => guarded(() => fillNumber(element)))
    numbers.forEach(shrinkToFit)
    document.querySelectorAll('[data-chart]').forEach((element) =>
      guarded(() => chart(element, element.dataset.chart, element.dataset.q, JSON.parse(element.dataset.options || '{}'))),
    )
    document.querySelectorAll('[data-show]:not(button)').forEach(makeClickable)
    // The page's own code may draw after this event, so it gets a moment before the check.
    setTimeout(() => tell({ ready: true, strangeNumbers: strangeNumbers() }), 60)
  })
}
