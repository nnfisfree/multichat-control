// Shared by the Twitch and Kick panels. Rust puts isolate.js or kick.js right after this.

// Rust catches these URLs and blocks them

const tellApp = (kind, data) => { location.href = 'https://nnf-panel.invalid/' + kind + '#' + encodeURIComponent(JSON.stringify(data || {})) }

const preparePage = (css) => {

  // Twitch's CSP blocks normal style tags, but not these

  const sheets = { base: new CSSStyleSheet(), skin: new CSSStyleSheet() }
  const adopt = () => { document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((s) => s !== sheets.base && s !== sheets.skin), sheets.base, sheets.skin] }
  sheets.base.replaceSync(css)
  adopt()
  const root = document.documentElement
  const state = window.__nnfPanel = { loadedAt: Date.now(), lastInput: 0, lastClick: 0, signedIn: null, onScreen: false, query: '' }
  const input = () => { state.lastInput = Date.now() }
  document.addEventListener('pointerdown', input, true)
  document.addEventListener('keydown', input, true)
  state.skin = (text) => { sheets.skin.replaceSync(text || ''); adopt() }

  const notice = (text, action) => {
    let box = document.getElementById('nnf-notice')
    if (!text) return box && box.remove()
    if (!box) {
      box = document.createElement('div')
      box.id = 'nnf-notice'
      root.appendChild(box)
    }
    if (box.dataset.text === text) return
    box.dataset.text = text
    box.replaceChildren()
    const p = document.createElement('div')
    p.textContent = text
    box.appendChild(p)
    if (action) {
      const b = document.createElement('button')
      b.textContent = action.label
      b.addEventListener('click', action.run)
      box.appendChild(b)
    }
  }

  // React wipes class names when it redraws, so use data attributes

  const mark = (n, v) => { if (n.getAttribute('data-nnf') !== v) n.setAttribute('data-nnf', v) }

  // Hides the rewards that don't match the search. No items means no list is open.

  const filter = (items) => {
    if (!state.query && !document.querySelector('[data-nnf-hide], #nnf-none')) return
    let found = 0
    for (const item of items) {
      const match = item.textContent.toLowerCase().includes(state.query)
      item.toggleAttribute('data-nnf-hide', !match)
      if (match) found++
    }
    let none = document.getElementById('nnf-none')
    if (!items.length || found) return none && none.remove()
    if (none) return
    none = document.createElement('div')
    none.id = 'nnf-none'
    none.textContent = 'No reward with that name.'
    root.appendChild(none)
  }

  const start = (tick) => {
    state.find = (text) => { state.query = String(text || '').trim().toLowerCase(); tick() }
    let queued = false
    const soon = () => {
      if (queued) return
      queued = true

      // at most once per frame

      requestAnimationFrame(() => { queued = false; tick() })
    }
    new MutationObserver(soon).observe(root, { childList: true, subtree: true })
    setInterval(tick, 400)
    tick()
  }
  return { root, state, notice, mark, filter, start }
}

// WebView2 runs this before <html> exists

const whenReady = (main) => {
  const run = () => { if (!window.__nnfPanel && location.pathname.startsWith('/popout/')) main() }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true })
  else run()
}
