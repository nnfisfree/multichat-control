whenReady(() => {
  const { root, state, notice, mark, filter, start } = preparePage(__NNF_CSS__)
  const one = (s) => document.querySelector(s)
  Object.assign(state, { closedAt: 0, login: false, noDialogSince: 0 })
  state.open = () => { state.lastClick = 0 }
  state.report = () => {
    const value = one('[data-testid="channel-points-value"]')

    // your own channel has no number there, its points never run out

    const own = !value && one('[data-testid="channel-points-button"]')
    return { points: value ? value.textContent : own ? '∞' : null }
  }

  // this opens Kick's own login form on any of its pages

  const signIn = { label: 'Sign in to Kick', run: () => { location.href = location.pathname + '?auth=sign-in' } }
  state.login = new URLSearchParams(location.search).get('auth') === 'sign-in'

  const openPanel = () => {
    for (const id of ['rewards-panel', 'predictions-panel']) {
      const panel = document.getElementById(id)

      // on a phone layout it's a drawer, and that's only there while open

      if (panel && (panel.querySelector('[data-expanded]') || panel.getAttribute('data-state') === 'open')) return panel
    }
    return null
  }
  const tick = () => {
    if (state.signedIn === false) {
      root.classList.remove('nnf-rewards')
      if (state.login) {
        if (one('[role="dialog"]')) state.noDialogSince = 0
        else state.noDialogSince = state.noDialogSince || Date.now()
        if (!state.noDialogSince || Date.now() - state.noDialogSince < 9000) return notice(null)
        state.login = false
      }
      return notice('Sign in to Kick here once to use your channel points. You stay signed in.', signIn)
    }
    const panel = openPanel()
    if (panel) {
      if (panel.getAttribute('data-nnf') !== 'root') document.querySelectorAll('[data-nnf]').forEach((e) => e.removeAttribute('data-nnf'))
      mark(panel, 'root')
      for (let n = panel.parentElement; n && n !== document.body; n = n.parentElement) mark(n, 'flat')
      root.classList.add('nnf-rewards')
      notice(null)
      state.closedAt = 0
      filter([...panel.querySelectorAll('.grid > button')])
      return
    }
    filter([])
    const button = one('[data-testid="channel-points-button"], [data-testid="channel-points-error-button"]')
    if (!button) {
      root.classList.remove('nnf-rewards')
      if (Date.now() - state.loadedAt < 9000) return notice('Loading Kick…')

      // no chat either means a check by Cloudflare, so let them see it

      if (!one('#chatroom-footer')) return notice(null)
      return notice('Channel points are off on your Kick channel. Turn them on in your Kick dashboard, then press Reload up here.')
    }

    // Kick closes the panel after a redeem and takes half a second to go back to the list

    state.closedAt = state.closedAt || Date.now()
    if (Date.now() - state.closedAt < 700) return
    root.classList.remove('nnf-rewards')

    // something of Kick's own is open, like a new prediction

    if (one('[role="dialog"][data-state="open"]')) return notice(null)
    notice('Opening your Kick rewards…')
    if (Date.now() - state.lastClick < 2000) return
    state.lastClick = Date.now()
    button.click()
  }
  start(tick)
})
