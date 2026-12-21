/**
 * Each skin swaps the colour variables but never the window edge gradient (--edge). Palettes come from popular
 * open-source themes, credited in `by`.
 */
export interface Skin {
  id: string
  name: string
  by: string
  /** Preview card colours: background, panel, accent, second accent. */
  swatch: [string, string, string, string]
  vars: Record<string, string>
  /** Light skin (dark text on a pale window). theme.css swaps the dark translucent fills for light ones. */
  light?: boolean
  /** Extra decorations drawn by SkinEffects.tsx (snow, lights...), styled in theme.css under [data-fx]. */
  effects?: 'xmas' | 'night'
}

/** What "Animate Skin" moves, for each kind of skin effects (Settings > Appearance). */
export const EFFECT_MOTION: Record<NonNullable<Skin['effects']>, string> = {
  xmas: 'Snow falls, the lights twinkle, the pom-pom on the Santa hat bounces, and now and then Santa\'s sleigh flies across the title bar. Sub and gift pop-ups burst into red and gold stars.',
  night: 'Clouds drift slowly across the sky and past the moon, and the stars twinkle.'
}

// "#rrggbb" -> "r, g, b" for use inside rgba()
const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`
}

interface Palette {
  bg: string; bgDeep: string; window: string; solid: string; solid2: string
  accent: string; accent2: string; second: string; second2: string
  text: string; muted: string; onAccent: string
  warn: string; good: string; bad: string; line?: string; hype?: string
  /** Window buttons: minimize, maximize, close, and the glyph colour. */
  win?: [string, string, string, string]
}

const make = (p: Palette): Record<string, string> => ({
  '--bg': p.bgDeep,
  '--window': p.window,
  '--solid': p.solid,
  '--solid-2': p.solid2,
  '--purple': p.accent,
  '--purple-2': p.accent2,
  '--blue': p.second,
  '--blue-2': p.second2,
  '--purple-rgb': rgb(p.accent),
  '--blue-rgb': rgb(p.second),
  '--text': p.text,
  '--muted': p.muted,
  '--on-accent': p.onAccent,
  '--orange': p.warn,
  '--good': p.good,
  '--bad': p.bad,
  '--line': p.line ?? 'rgba(255, 255, 255, 0.16)',
  '--win-min': (p.win ?? [p.second])[0],
  '--win-max': (p.win ?? [p.second, p.second])[1],
  '--win-close': (p.win ?? [p.second, p.second, p.accent])[2],
  '--win-glyph': (p.win ?? [0, 0, 0, p.onAccent])[3] as string,
  // pastel accents need a lighter banner so the text stays readable
  '--hype-bg': p.hype ?? `linear-gradient(90deg, rgba(${rgb(p.accent)}, 0.42), rgba(${rgb(p.second)}, 0.3))`
})

// The first skin is the default for new installs and the fallback for unknown ids.
export const SKINS: Skin[] = [
  {
    // Tokyo Night Day's purple and blue at night: black sky fading into Twitch purple, a moon and drifting clouds.
    // The Day palette's dark text and deep accents are swapped for its pale and brighter tones so they read on black.
    id: 'tokyo-moonlight', name: 'Tokyo Moonlight', by: 'Tokyo Night Day colours by enkia, after dark', effects: 'night',
    swatch: ['#05020c', '#1c1233', '#9854f1', '#2e7de9'],
    vars: make({
      bg: '#0b0518', bgDeep: '#000000',
      window: 'radial-gradient(ellipse at 50% 125%, rgba(145, 70, 255, 0.5), transparent 62%), linear-gradient(180deg, #000000 0%, #07030f 30%, #1b0b38 70%, #35166b)',
      solid: '#0d0719', solid2: '#1c1233', accent: '#9854f1', accent2: '#b48af6', second: '#2e7de9', second2: '#6ea4f2',
      text: '#e1e2e7', muted: '#a8aecb', onAccent: '#ffffff', warn: '#f0a04b', good: '#8fb35b', bad: '#f52a65',
      line: 'rgba(168, 174, 203, 0.16)',
      win: ['#f0a04b', '#8fb35b', '#f52a65', '#ffffff']
    })
  },
  {
    id: 'catppuccin', name: 'Catppuccin Mocha', by: 'catppuccin.com',
    swatch: ['#1e1e2e', '#313244', '#cba6f7', '#89b4fa'],
    vars: make({
      bg: '#1e1e2e', bgDeep: '#11111b', window: 'linear-gradient(135deg, #181825, #1e1e2e 55%, #24243a)',
      solid: '#181825', solid2: '#252537', accent: '#cba6f7', accent2: '#ddc4fb', second: '#89b4fa', second2: '#89dceb',
      text: '#cdd6f4', muted: '#a6adc8', onAccent: '#11111b', warn: '#fab387', good: '#a6e3a1', bad: '#f38ba8',
      line: 'rgba(205, 214, 244, 0.14)',
      win: ['#f9e2af', '#a6e3a1', '#f38ba8', '#11111b']
    })
  },
  {
    id: 'sweet', name: 'Sweet', by: 'Sweet by EliverLara',
    swatch: ['#161925', '#1f2233', '#c74ded', '#00c1e4'],
    vars: make({
      bg: '#161925', bgDeep: '#10121b', window: 'linear-gradient(135deg, #10121b, #161925 45%, #221a3d 80%, #2c1640)',
      solid: '#13151f', solid2: '#1f2233', accent: '#c74ded', accent2: '#dc7ef5', second: '#00c1e4', second2: '#5fe0f5',
      text: '#ebedf5', muted: '#a9adc4', onAccent: '#10121b', warn: '#f9a03f', good: '#00e8c6', bad: '#ff3d71',
      line: 'rgba(199, 77, 237, 0.2)',
      hype: 'linear-gradient(90deg, rgba(199, 77, 237, 0.6), rgba(255, 61, 113, 0.4))',
      win: ['#f9dc5c', '#00e8c6', '#ff3d71', '#10121b']
    })
  },
  {
    id: 'pos', name: 'POS Club', by: 'The official POS Club',
    swatch: ['#090b3f', '#1e1180', '#8d1fc8', '#27a9e8'],
    vars: make({
      bg: '#090b3f', bgDeep: '#090b3f', window: 'linear-gradient(135deg, #090b3f, #120d5c 45%, #1e1180 75%, #163a9c)',
      solid: '#100c50', solid2: '#171268', accent: '#8d1fc8', accent2: '#a838e0', second: '#27a9e8', second2: '#52bff2',
      text: '#ffffff', muted: '#b7b9d8', onAccent: '#ffffff', warn: '#ffb347', good: '#34e39f', bad: '#ff6b81',
      hype: 'linear-gradient(90deg, rgba(141, 31, 200, 0.75), rgba(39, 100, 232, 0.6))'
    })
  },
  {
    id: 'dracula', name: 'Dracula', by: 'draculatheme.com',
    swatch: ['#282a36', '#44475a', '#bd93f9', '#ff79c6'],
    vars: make({
      bg: '#282a36', bgDeep: '#1e1f29', window: 'linear-gradient(135deg, #1e1f29, #282a36 50%, #2f3142)',
      solid: '#21222c', solid2: '#2c2e3d', accent: '#bd93f9', accent2: '#d0b0ff', second: '#ff79c6', second2: '#8be9fd',
      text: '#f8f8f2', muted: '#a4abd0', onAccent: '#1e1f29', warn: '#ffb86c', good: '#50fa7b', bad: '#ff5555',
      line: 'rgba(189, 147, 249, 0.2)',
      win: ['#f1fa8c', '#50fa7b', '#ff5555', '#21222c']
    })
  },
  {
    id: 'tokyo-night', name: 'Tokyo Night', by: 'Tokyo Night by enkia',
    swatch: ['#1a1b26', '#292e42', '#bb9af7', '#7aa2f7'],
    vars: make({
      bg: '#1a1b26', bgDeep: '#16161e', window: 'linear-gradient(135deg, #16161e, #1a1b26 50%, #1f2335)',
      solid: '#16161e', solid2: '#222436', accent: '#bb9af7', accent2: '#cdb4ff', second: '#7aa2f7', second2: '#7dcfff',
      text: '#c0caf5', muted: '#a9b1d6', onAccent: '#16161e', warn: '#ff9e64', good: '#9ece6a', bad: '#f7768e',
      line: 'rgba(122, 162, 247, 0.18)',
      win: ['#e0af68', '#9ece6a', '#f7768e', '#16161e']
    })
  },
  {
    id: 'kanagawa', name: 'Kanagawa', by: 'Kanagawa by rebelot',
    swatch: ['#1f1f28', '#2a2a37', '#957fb8', '#7e9cd8'],
    vars: make({
      bg: '#1f1f28', bgDeep: '#16161d', window: 'linear-gradient(135deg, #16161d, #1f1f28 50%, #2a2a37)',
      solid: '#1a1a22', solid2: '#2a2a37', accent: '#957fb8', accent2: '#b39ddb', second: '#7e9cd8', second2: '#7fb4ca',
      text: '#dcd7ba', muted: '#b4b0a0', onAccent: '#16161d', warn: '#ffa066', good: '#98bb6c', bad: '#ff5d62',
      line: 'rgba(220, 215, 186, 0.14)',
      win: ['#e6c384', '#98bb6c', '#e46876', '#16161d']
    })
  },
  {
    id: 'rose-pine', name: 'Rosé Pine', by: 'rosepinetheme.com',
    swatch: ['#191724', '#26233a', '#c4a7e7', '#ebbcba'],
    vars: make({
      bg: '#191724', bgDeep: '#13111c', window: 'linear-gradient(135deg, #13111c, #191724 50%, #1f1d2e)',
      solid: '#1f1d2e', solid2: '#26233a', accent: '#c4a7e7', accent2: '#d6c0f0', second: '#ebbcba', second2: '#9ccfd8',
      text: '#e0def4', muted: '#a9a5c4', onAccent: '#191724', warn: '#f6c177', good: '#8fd6a6', bad: '#eb6f92',
      line: 'rgba(224, 222, 244, 0.14)',
      win: ['#f6c177', '#9ccfd8', '#eb6f92', '#191724']
    })
  },
  {
    id: 'solarized-dark', name: 'Solarized Dark', by: 'Solarized by Ethan Schoonover',
    swatch: ['#002b36', '#073642', '#268bd2', '#2aa198'],
    vars: make({
      bg: '#002b36', bgDeep: '#00212b', window: 'linear-gradient(135deg, #00212b, #002b36 50%, #073642)',
      solid: '#00252f', solid2: '#073642', accent: '#268bd2', accent2: '#4ba3e3', second: '#2aa198', second2: '#35c4b9',
      // base1, a touch brighter so long chat stays easy to read
      text: '#a3b1b1', muted: '#7f9399', onAccent: '#fdf6e3', warn: '#cb4b16', good: '#859900', bad: '#dc322f',
      line: 'rgba(147, 161, 161, 0.16)',
      win: ['#b58900', '#859900', '#dc322f', '#002b36']
    })
  },
  {
    // Nightfox's graphite variant, after IBM Carbon. It has no orange, so its pink marks warnings
    id: 'carbonfox', name: 'Carbonfox', by: 'Nightfox by EdenEast',
    swatch: ['#161616', '#252525', '#be95ff', '#78a9ff'],
    vars: make({
      bg: '#161616', bgDeep: '#0c0c0c', window: 'linear-gradient(135deg, #0c0c0c, #161616 50%, #1c1c1c)',
      solid: '#121212', solid2: '#252525', accent: '#be95ff', accent2: '#c8a5ff', second: '#78a9ff', second2: '#33b1ff',
      text: '#f2f4f8', muted: '#b6b8bb', onAccent: '#0c0c0c', warn: '#ff7eb6', good: '#25be6a', bad: '#ee5396',
      line: 'rgba(120, 169, 255, 0.16)',
      win: ['#08bdba', '#25be6a', '#ee5396', '#0c0c0c']
    })
  },
  {
    id: 'everforest-dark', name: 'Everforest Dark', by: 'Everforest by sainnhe',
    swatch: ['#2d353b', '#343f44', '#a7c080', '#7fbbb3'],
    vars: make({
      bg: '#2d353b', bgDeep: '#232a2e', window: 'linear-gradient(135deg, #232a2e, #2d353b 50%, #343f44)',
      solid: '#272e33', solid2: '#343f44', accent: '#a7c080', accent2: '#bcd39a', second: '#7fbbb3', second2: '#83c092',
      text: '#d3c6aa', muted: '#9da9a0', onAccent: '#232a2e', warn: '#e69875', good: '#a7c080', bad: '#e67e80',
      line: 'rgba(211, 198, 170, 0.14)',
      win: ['#dbbc7f', '#a7c080', '#e67e80', '#232a2e']
    })
  },
  {
    // sainnhe's softer take on gruvbox by morhetz, a Linux ricing classic: muted orange, teal and parchment text
    id: 'gruvbox-material', name: 'Gruvbox Material', by: 'Gruvbox Material by sainnhe',
    swatch: ['#282828', '#32302f', '#e78a4e', '#7daea3'],
    vars: make({
      bg: '#282828', bgDeep: '#1d2021', window: 'linear-gradient(135deg, #1d2021, #282828 50%, #32302f)',
      solid: '#1d2021', solid2: '#32302f', accent: '#e78a4e', accent2: '#d8a657', second: '#7daea3', second2: '#89b482',
      text: '#d4be98', muted: '#a89984', onAccent: '#1d2021', warn: '#d8a657', good: '#a9b665', bad: '#ea6962',
      line: 'rgba(212, 190, 152, 0.14)',
      win: ['#d8a657', '#a9b665', '#ea6962', '#1d2021']
    })
  },
  {
    id: 'catppuccin-latte', name: 'Catppuccin Latte', by: 'catppuccin.com', light: true,
    swatch: ['#eff1f5', '#ccd0da', '#8839ef', '#1e66f5'],
    vars: {
      ...make({
        bg: '#eff1f5', bgDeep: '#e6e9ef', window: 'linear-gradient(135deg, #e6e9ef, #eff1f5 50%, #e8e6f4 80%, #e3e8f6)',
        solid: '#f8f9fb', solid2: '#e6e9ef', accent: '#8839ef', accent2: '#9d5cf2', second: '#1e66f5', second2: '#209fb5',
        text: '#4c4f69', muted: '#6c6f85', onAccent: '#ffffff', warn: '#fe640b', good: '#40a02b', bad: '#d20f39',
        line: 'rgba(76, 79, 105, 0.18)',
        hype: 'linear-gradient(90deg, rgba(203, 166, 247, 0.9), rgba(137, 180, 250, 0.85))',
        win: ['#df8e1d', '#40a02b', '#d20f39', '#ffffff']
      }),
      '--surface': 'rgba(255, 255, 255, 0.5)',
      '--surface-2': 'rgba(255, 255, 255, 0.75)'
    }
  },
  {
    id: 'everforest-light', name: 'Everforest Light', by: 'Everforest by sainnhe', light: true,
    swatch: ['#fdf6e3', '#e6e2cc', '#8da101', '#3a94c5'],
    vars: {
      ...make({
        bg: '#fdf6e3', bgDeep: '#efebd4', window: 'linear-gradient(135deg, #efebd4, #fdf6e3 50%, #f4f0d9 80%, #e9eccf)',
        solid: '#fffbef', solid2: '#f4f0d9', accent: '#8da101', accent2: '#93b259', second: '#3a94c5', second2: '#35a77c',
        text: '#5c6a72', muted: '#829181', onAccent: '#ffffff', warn: '#f57d26', good: '#35a77c', bad: '#f85552',
        line: 'rgba(92, 106, 114, 0.2)',
        hype: 'linear-gradient(90deg, rgba(167, 192, 128, 0.85), rgba(127, 187, 179, 0.75))',
        win: ['#dfa000', '#8da101', '#f85552', '#fdf6e3']
      }),
      '--surface': 'rgba(255, 255, 255, 0.45)',
      '--surface-2': 'rgba(255, 255, 255, 0.7)'
    }
  },
  {
    id: 'tokyo-night-day', name: 'Tokyo Night Day', by: 'Tokyo Night by enkia', light: true,
    swatch: ['#e1e2e7', '#c4c8da', '#9854f1', '#2e7de9'],
    vars: {
      ...make({
        bg: '#e1e2e7', bgDeep: '#d0d5e3', window: 'linear-gradient(135deg, #d0d5e3, #e1e2e7 50%, #e4e0f0 80%, #dbe3f2)',
        solid: '#eef0f4', solid2: '#d9dce6', accent: '#9854f1', accent2: '#a774f3', second: '#2e7de9', second2: '#007197',
        text: '#3760bf', muted: '#6172b0', onAccent: '#ffffff', warn: '#b15c00', good: '#587539', bad: '#f52a65',
        line: 'rgba(55, 96, 191, 0.18)',
        hype: 'linear-gradient(90deg, rgba(187, 154, 247, 0.9), rgba(122, 162, 247, 0.85))',
        win: ['#8c6c3e', '#587539', '#f52a65', '#ffffff']
      }),
      '--surface': 'rgba(255, 255, 255, 0.45)',
      '--surface-2': 'rgba(255, 255, 255, 0.7)'
    }
  },
  {
    id: 'nord-light', name: 'Nord Light', by: 'Nord by Arctic Ice Studio', light: true,
    swatch: ['#eceff4', '#d8dee9', '#5e81ac', '#88c0d0'],
    vars: {
      ...make({
        // Snow Storm window, Polar Night text; the frost and aurora colours darkened a little so they read on white
        bg: '#eceff4', bgDeep: '#e5e9f0', window: 'linear-gradient(135deg, #e5e9f0, #eceff4 50%, #e8edf3 80%, #dfe8ef)',
        solid: '#f6f8fb', solid2: '#e5e9f0', accent: '#5e81ac', accent2: '#81a1c1', second: '#4e8f9d', second2: '#88c0d0',
        text: '#2e3440', muted: '#4c566a', onAccent: '#ffffff', warn: '#c5714a', good: '#6a9a52', bad: '#bf616a',
        line: 'rgba(46, 52, 64, 0.16)',
        hype: 'linear-gradient(90deg, rgba(129, 161, 193, 0.85), rgba(136, 192, 208, 0.8))',
        win: ['#ebcb8b', '#a3be8c', '#bf616a', '#ffffff']
      }),
      '--surface': 'rgba(255, 255, 255, 0.5)',
      '--surface-2': 'rgba(255, 255, 255, 0.75)'
    }
  },
  {
    id: 'rose-pine-dawn', name: 'Rosé Pine Dawn', by: 'rosepinetheme.com', light: true,
    swatch: ['#faf4ed', '#f2e9e1', '#907aa9', '#286983'],
    vars: {
      ...make({
        // Dawn's iris leads like on the dark Rosé Pine, with pine second
        bg: '#faf4ed', bgDeep: '#f2e9e1', window: 'linear-gradient(135deg, #f2e9e1, #faf4ed 50%, #f4ede8 80%, #efe6e4)',
        solid: '#fffaf3', solid2: '#f2e9e1', accent: '#907aa9', accent2: '#a28fb8', second: '#286983', second2: '#56949f',
        text: '#575279', muted: '#797593', onAccent: '#fffaf3', warn: '#ea9d34', good: '#56949f', bad: '#b4637a',
        line: 'rgba(87, 82, 121, 0.16)',
        hype: 'linear-gradient(90deg, rgba(144, 122, 169, 0.45), rgba(40, 105, 131, 0.35))',
        win: ['#ea9d34', '#56949f', '#b4637a', '#fffaf3']
      }),
      '--surface': 'rgba(255, 255, 255, 0.5)',
      '--surface-2': 'rgba(255, 255, 255, 0.75)'
    }
  },
  {
    id: 'frosty-christmas', name: 'Frosty Christmas', by: 'Snow, lights and a Santa hat', light: true, effects: 'xmas',
    swatch: ['#d5e5f1', '#ffffff', '#c8102e', '#1b7f4b'],
    vars: {
      ...make({
        // winter sky at the top, a pine-green glow at the bottom and a warm red one in the corner,
        // light enough for dark text but deep enough for white snow to show
        bg: '#dbe8f3', bgDeep: '#cddff0',
        window: 'radial-gradient(ellipse at 100% 0%, rgba(200, 16, 46, 0.12), transparent 45%), radial-gradient(ellipse at 0% 100%, rgba(27, 127, 75, 0.2), transparent 55%), linear-gradient(180deg, #c9dcee, #d9e6f2 45%, #d3e6da)',
        solid: '#ffffff', solid2: '#e8f1f8', accent: '#c8102e', accent2: '#e03a50', second: '#1b7f4b', second2: '#23995c',
        text: '#1a2a33', muted: '#56697a', onAccent: '#ffffff', warn: '#c05f00', good: '#1b7f4b', bad: '#c8102e',
        line: 'rgba(26, 42, 51, 0.14)',
        hype: 'linear-gradient(90deg, rgba(230, 57, 70, 0.75), rgba(43, 182, 115, 0.6))',
        win: ['#e0a91b', '#1b7f4b', '#c8102e', '#ffffff']
      }),
      '--surface': 'rgba(255, 255, 255, 0.6)',
      '--surface-2': 'rgba(255, 255, 255, 0.8)'
    }
  },
  {
    // the same skin after dark: a midnight sky, the same red and green glows, brighter so they show on navy
    id: 'frosty-christmas-night', name: 'Frosty Christmas Night', by: 'Snow, lights and a Santa hat, after dark', effects: 'xmas',
    swatch: ['#0d1726', '#172538', '#e63946', '#2bb673'],
    vars: make({
      bg: '#0d1726', bgDeep: '#08111d',
      window: 'radial-gradient(ellipse at 100% 0%, rgba(230, 57, 70, 0.16), transparent 45%), radial-gradient(ellipse at 0% 100%, rgba(43, 182, 115, 0.2), transparent 55%), linear-gradient(180deg, #0a1424, #0f1d33 45%, #0c2220)',
      solid: '#0f1a2a', solid2: '#172538', accent: '#e63946', accent2: '#ff5c6c', second: '#2bb673', second2: '#4cd38a',
      text: '#e8f1f8', muted: '#9fb3c5', onAccent: '#ffffff', warn: '#f4a14a', good: '#3ccf7f', bad: '#ff5c6c',
      line: 'rgba(200, 225, 255, 0.14)',
      hype: 'linear-gradient(90deg, rgba(230, 57, 70, 0.7), rgba(43, 182, 115, 0.55))',
      win: ['#f4c95d', '#2bb673', '#e63946', '#08111d']
    })
  },
  {
    id: 'oled', name: 'OLED Black', by: 'Pure black, made for this app',
    swatch: ['#000000', '#141414', '#8d1fc8', '#27a9e8'],
    vars: make({
      bg: '#000000', bgDeep: '#000000', window: '#000000',
      solid: '#0a0a0a', solid2: '#161616', accent: '#9a2ad6', accent2: '#b04ae6', second: '#27a9e8', second2: '#5cc4f5',
      text: '#ffffff', muted: '#a8a8b3', onAccent: '#ffffff', warn: '#ffb347', good: '#34e39f', bad: '#ff6b81',
      line: 'rgba(255, 255, 255, 0.14)'
    })
  }
]

export const skinById = (id: string | undefined): Skin => SKINS.find((s) => s.id === id) ?? SKINS[0]

/** Applies a skin's colours to the page. Leaves the edge gradient alone. */
export function applySkin(id: string | undefined): void {
  const root = document.documentElement
  const vars = skinById(id).vars
  // drop extras a previous skin set (light skins add --surface etc.) so the stylesheet defaults come back
  for (const s of SKINS) for (const k of Object.keys(s.vars)) if (!(k in vars)) root.style.removeProperty(k)
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  root.dataset.skin = skinById(id).id
  root.dataset.tone = skinById(id).light ? 'light' : 'dark'
}
