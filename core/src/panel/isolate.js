(() => {

// WebView2 runs this before <html> exists

const main = () => {
  if (window.__nnfPanel || !location.pathname.startsWith('/popout/')) return

  // Rust catches these URLs and blocks them

  const tellApp = (kind, data) => { location.href = 'https://nnf-panel.invalid/' + kind + '#' + encodeURIComponent(JSON.stringify(data || {})) }

  // Twitch's CSP blocks normal style tags, but not these

  const sheets = { base: new CSSStyleSheet(), skin: new CSSStyleSheet() }
  const adopt = () => { document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((s) => s !== sheets.base && s !== sheets.skin), sheets.base, sheets.skin] }
  sheets.base.replaceSync(__NNF_CSS__)
  adopt()
  const root = document.documentElement
  const state = window.__nnfPanel = { loadedAt: Date.now(), autoUntil: Date.now() + 10000, lastInput: 0, lastClick: 0, signedIn: null, hadDialog: false, missingSince: 0, blankSince: 0, gaveUp: false, reloading: 0, wantReload: false, userAsked: false, reason: '', onScreen: false }
  const input = () => { state.lastInput = Date.now() }
  document.addEventListener('pointerdown', input, true)
  document.addEventListener('keydown', input, true)
  const balance = () => {
    const box = document.querySelector('.chat-input__buttons-container')
    if (!box) return null
    const buttons = [...box.querySelectorAll('button')]
    return buttons.find((b) => /points|bits/i.test(b.getAttribute('aria-label') || '') && b.getAttribute('data-a-target') !== 'bits-button')
      || buttons.find((b) => !b.getAttribute('data-a-target') && /\d/.test(b.innerText))
  }
  const openPopover = () => {
    const button = balance()
    if (!button || Date.now() - state.lastClick < 2000) return
    state.lastClick = Date.now()
    button.click()
  }
  state.open = () => { state.autoUntil = Date.now() + 8000 }
  const signIn = { label: 'Sign in to Twitch', run: () => { location.href = 'https://www.twitch.tv/login' } }

  // a fresh page opens the popover cleanly

  const reopen = { label: 'Open Rewards & Power-ups', run: () => {
    if (state.gaveUp) { state.gaveUp = false; refresh('you pressed Open', true); return }
    state.lastClick = 0; state.autoUntil = Date.now() + 5000; openPopover()
  } }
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
  const isolate = (dialog, content) => {
    if (dialog.getAttribute('data-nnf') !== 'root') {
      document.querySelectorAll('[data-nnf]').forEach((e) => e.removeAttribute('data-nnf'))
      mark(dialog, 'root')
      dialog.style.removeProperty('translate')
      state.dx = 0
      state.dy = 0
    }

    // Twitch redraws these, so do it every time. Only stretch the way down to the rewards.

    for (let n = dialog.parentElement; n && n !== document.body; n = n.parentElement) mark(n, 'flat')
    for (let n = content; n && n !== dialog; n = n.parentElement) mark(n, 'fill')

    // pull the popover back if Twitch's layout pushes it away

    const r = dialog.getBoundingClientRect()
    if (Math.abs(r.x) > 0.5 || Math.abs(r.y) > 0.5) {
      state.dx = (state.dx || 0) - r.x
      state.dy = (state.dy || 0) - r.y
      dialog.style.setProperty('translate', state.dx + 'px ' + state.dy + 'px', 'important')
    }
  }
  const refresh = (reason, user) => {
    state.reason = reason
    state.userAsked = !!user
    state.reloading = Date.now()
    state.wantReload = true
    tellApp('reload', { reason, user: !!user })
    state.blankSince = 0
    root.classList.remove('nnf-rewards')
    notice('Refreshing…')
  }
  state.skin = (css) => { sheets.skin.replaceSync(css || ''); adopt() }

  // Rust calls this after two quick refreshes, so the panel can't get stuck in a loop.

  state.pause = () => { state.gaveUp = true; state.reloading = 0; state.wantReload = false }
  const tick = () => {
    if (state.signedIn === false) {
      root.classList.remove('nnf-rewards')
      notice('Sign in to Twitch here once to see your custom Power-ups and your points. You stay signed in.', signIn)
      return
    }

    // If the reload never comes, offer the Open button.

    if (state.reloading) {
      if (Date.now() - state.reloading < 6000) return
      state.reloading = 0
      state.wantReload = false
      state.hadDialog = false
    }
    if (state.gaveUp) {
      root.classList.remove('nnf-rewards')
      notice('Rewards & Power-ups closed.', reopen)
      return
    }
    const content = document.querySelector('.reward-center__content')
    const dialog = content && content.closest('[role="dialog"]')
    if (dialog) {
      isolate(dialog, content)
      root.classList.add('nnf-rewards')
      notice(null)
      state.hadDialog = true
      state.missingSince = 0

      // Twitch sometimes leaves the popover open but blank.

      if (!state.onScreen) { state.blankSince = 0; return }
      const r = content.getBoundingClientRect()
      const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
      const empty = r.width < 40 || r.height < 40 || !content.innerText.trim() || !hit || hit === document.body || hit === root
      if (!empty) { state.blankSince = 0; return }
      state.blankSince = state.blankSince || Date.now()

      // It can take several seconds to load, so only 20 s of nothing counts as stuck.

      if (Date.now() - state.blankSince < 20000) return
      state.blankSince = 0

      // One refresh per 30 s. sessionStorage keeps the time through the reload.

      let last = 0
      try { last = Number(sessionStorage.getItem('nnfBlankRefresh')) || 0 } catch {}
      if (Date.now() - last < 30000) {
        state.gaveUp = true
        root.classList.remove('nnf-rewards')
        notice('Rewards & Power-ups closed.', reopen)
        return
      }
      try { sessionStorage.setItem('nnfBlankRefresh', String(Date.now())) } catch {}
      refresh('the popover was open but empty')
      return
    }

    // After a redeem the popover can come up blank, so reload and go back to the main menu.

    if (state.hadDialog) {
      state.missingSince = state.missingSince || Date.now()
      if (Date.now() - state.missingSince < 800) return

      // right after the user's own click this doesn't count toward the limit

      const byYou = Date.now() - state.lastInput < 10000
      refresh(byYou ? 'Twitch closed the popover after your redeem' : 'Twitch closed the popover by itself', byYou)
      return
    }
    const button = balance()
    if (!button) {

      // signed out or still loading: show the page so they can sign in

      const consent = document.querySelector('[data-a-target="consent-banner-accept"]')
      if (consent || Date.now() - state.loadedAt > 6000) { root.classList.remove('nnf-rewards'); notice(null) }
      else notice('Loading Twitch…')
      return
    }
    root.classList.remove('nnf-rewards')
    const userBusy = Date.now() - state.lastInput < 1500
    if (Date.now() < state.autoUntil && !userBusy) {
      notice('Opening Rewards & Power-ups…')
      openPopover()
    } else notice('Rewards & Power-ups closed.', reopen)
  }
  let queued = false
  const soon = () => {
    if (queued) return
    queued = true

    // at most once per frame

    requestAnimationFrame(() => { queued = false; tick() })
  }
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true })
  setInterval(tick, 400)
  tick()
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main, { once: true })
else main()
})()
