import type { JSX, ReactNode } from 'react'
import { PLATFORM_LABEL, type Platform } from '../../shared/types'
import obsLogo from '../../assets/obs.webp'
import sbLogo from '../../assets/streamerbot.webp'
import spLogo from '../../assets/speakerbot.webp'
import appLogo from '../../assets/icon.svg'
import bmcLogo from '../../assets/buymeacoffee.png'
import fourthwallLogo from '../../assets/fourthwall.png'
import seLogo from '../../assets/streamelements.png'
import slLogo from '../../assets/streamlabs.png'
import meldLogo from '../../assets/meld.png'
import ytRed12 from '../../assets/youtube/red-12.svg'
import ytRed14 from '../../assets/youtube/red-14.svg'
import ytRed20 from '../../assets/youtube/red-20.svg'
import ytWhite12 from '../../assets/youtube/white-12.svg'
import ytWhite14 from '../../assets/youtube/white-14.svg'
import ytGrey12 from '../../assets/youtube/grey-12.svg'
import type { StreamApp } from '../../shared/types'

function Svg({ children, size = 18 }: { children: ReactNode; size?: number }): JSX.Element {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{children}</svg>
}

/**
 * - `off`: a toggle that's switched off (YouTube's official grey)
 * - `badge`: on a solid red badge (white)
 * - `card`: on a red-tinted event card (white on dark skins, red on light ones)
 */
type IconLook = 'off' | 'badge' | 'card'

/**
 * YouTube's own small icons for API apps, used exactly as they come (assets/youtube, from
 * developers.google.com/youtube/terms/branding-guidelines). Never recolour, stretch, fade or put
 * effects on them, and never show them under 12px tall: YouTube's branding rules.
 */
function YoutubeIcon({ size = 18, look }: { size?: number; look?: IconLook }): JSX.Element {
  // `size` is the square the other logos fill; this one is wider than tall
  const h = size >= 20 ? 20 : size >= 18 ? 14 : 12
  const img = (src: string, cls = ''): JSX.Element => <img className={`yt-icon${cls}`} src={src} height={h} alt="" draggable={false} />
  const red = h === 20 ? ytRed20 : h === 14 ? ytRed14 : ytRed12
  const white = h === 14 ? ytWhite14 : ytWhite12
  if (look === 'off') return img(ytGrey12)
  if (look === 'badge') return img(white)
  if (look === 'card') return <>{img(white, ' on-dark')}{img(red, ' on-light')}</>
  return img(red)
}

export const PlatformIcon = ({ platform, size, look }: { platform: Platform; size?: number; look?: IconLook }): JSX.Element => {
  if (platform === 'twitch') return <Svg size={size}><path d="M5 2 3 6v14h5v3h3l3-3h4l4-4V2H5zm15 13-3 3h-5l-3 3v-3H5V4h15v11zM16 7h-2v6h2V7zm-5 0H9v6h2V7z" /></Svg>
  if (platform === 'youtube') return <YoutubeIcon size={size} look={look} />
  // TikTok's note (Simple Icons, CC0)
  if (platform === 'tiktok') return <Svg size={size}><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" /></Svg>
  return <Svg size={size}><path d="M3 3h7v5h2V6h2V3h7v7h-3v2h-2v0h2v2h3v7h-7v-3h-2v-2h-2v5H3V3z" /></Svg>
}

/** A platform's icon in chat. Clicking it opens that platform's own tab. */
export const PlatformLink = ({ platform, size, look }: { platform: Platform; size?: number; look?: IconLook }): JSX.Element => (
  <button className={`pf pf-link ${platform}`} tabIndex={-1} title={`Open the ${PLATFORM_LABEL[platform]} tab`} aria-label={`${PLATFORM_LABEL[platform]}: open its tab`}
    onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('nnf:open-tab', { detail: platform })) }}>
    <PlatformIcon platform={platform} size={size} look={look} />
  </button>
)

export const ObsLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img" src={obsLogo} width={size} height={size} alt="" draggable={false} />
)

/** Official icon of the streaming app the stats come from. */
export const StreamAppLogo = ({ app, size = 18 }: { app: StreamApp; size?: number }): JSX.Element => (
  <img className={`logo-img app-${app}-logo`} src={app === 'meld' ? meldLogo : app === 'streamlabs' ? slLogo : obsLogo} width={size} height={size} alt="" draggable={false} />
)

/** Streamer.bot's logo in one colour, for the message bar, where every icon is grey. */
export const StreamerbotMark = ({ size = 19 }: { size?: number }): JSX.Element => (
  <svg height={size} viewBox="127.3 47.5 366 525" fill="currentColor" aria-hidden="true">
    <path d="M290.7,55.6C290.6,55.7 290.4,55.8 290.3,55.9L135.3,210.9C124.7,221.6 124.7,238.9 135.3,249.6L135.4,249.6L135.5,249.7L290.7,404.9C296,410.2 303,412.9 309.9,412.9C317,412.9 324,410.2 329.3,404.9L329.4,404.8L329.4,404.8C329.4,404.8 359.2,375 369.6,364.6C371.6,362.7 371.6,359.5 369.6,357.5C362.3,350.2 345.4,333.3 338,325.9C336.1,324 332.9,324 330.9,325.9C327.3,329.5 321.6,335.3 317.1,339.8C315.2,341.7 312.7,342.7 310,342.7C307.3,342.7 304.8,341.7 302.9,339.8C283.2,320.1 227.4,264.3 203.9,240.8C198.1,235 198.1,225.5 203.9,219.6C224,199.5 267.7,155.8 292.3,131.2C302,121.5 317.9,121.5 327.6,131.2C352.2,155.8 396.1,199.6 416.2,219.7C419,222.6 420.6,226.4 420.6,230.3C420.6,234.3 419,238.1 416.2,241C411,246.1 405.1,252 401.5,255.7C399.5,257.6 399.5,260.8 401.5,262.7C408.8,270.1 425.7,287 433.1,294.3C435,296.3 438.2,296.3 440.2,294.3C451.3,283.2 484.8,249.7 484.8,249.7C495.5,239 495.5,221.7 484.8,211L465.5,191.7L465.5,191.7L329.3,55.5C324,50.2 317,47.5 310,47.5C303,47.5 296,50.2 290.7,55.5L290.7,55.6Z" />
    <path d="M302.9,280.2C306.8,276.3 313.2,276.3 317.1,280.2C336.8,299.9 392.3,355.4 415.7,378.9C421.6,384.7 421.6,394.2 415.7,400.1C395.6,420.1 351.9,463.9 327.3,488.5C317.5,498.3 301.7,498.3 291.9,488.5C267.5,464 224,420.6 204,400.6C198.2,394.7 198.2,385.2 204,379.4C209.2,374.2 215.1,368.3 218.8,364.6C220.8,362.7 220.8,359.5 218.8,357.5C211.5,350.2 194.6,333.3 187.2,325.9C185.3,324 182.1,324 180.1,325.9C169,337.1 135.5,370.6 135.5,370.6C135.4,370.6 135.3,370.7 135.2,370.8C124.7,381.5 124.8,398.7 135.4,409.3L290.3,564.2C300.9,574.9 318.3,574.9 328.9,564.2L348.3,544.9L348.3,544.9L465,428.1L465.1,428.3L484.5,408.9C495.2,398.3 495.2,380.9 484.5,370.3L348.7,234.4L348.7,234.4L329.3,215.1C318.7,204.4 301.3,204.4 290.7,215.1C290.7,215.1 260.8,245 250.4,255.4C248.4,257.3 248.4,260.5 250.4,262.5C257.7,269.8 274.6,286.7 282,294.1C283.9,296 287.1,296 289.1,294.1C292.7,290.5 298.4,284.7 302.9,280.2Z" />
  </svg>
)

export const StreamerbotLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img" src={sbLogo} width={size} height={size} alt="" draggable={false} />
)

/** Official Speaker.bot icon, from speaker.bot. */
export const SpeakerbotLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img" src={spLogo} width={size} height={size} alt="" draggable={false} />
)

/** Official BMC logo from their brand kit, on its own yellow. */
export const BmcLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img bmc-logo" src={bmcLogo} width={size} height={size} alt="" draggable={false} />
)

/** Fourthwall's own app icon: the white "fw" on black. */
export const FourthwallLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img fw-logo" src={fourthwallLogo} width={size} height={size} alt="" draggable={false} />
)

/** Official SE and SL app icons, for tips that came through them. */
export const StreamElementsLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img se-logo" src={seLogo} width={size} height={size} alt="" draggable={false} />
)
export const StreamlabsLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img sl-logo" src={slLogo} width={size} height={size} alt="" draggable={false} />
)

export const AppLogo = ({ size = 18 }: { size?: number }): JSX.Element => (
  <img className="logo-img" src={appLogo} width={size} height={size} alt="" draggable={false} />
)

export const DollarIcon = ({ size = 14 }: { size?: number }): JSX.Element => (
  <Svg size={size}><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" /></Svg>
)

const path = (d: string) => (): JSX.Element => <Svg><path d={d} /></Svg>

export const Icon = {
  all: path('M4 4h16v12H7l-3 3V4zm3 4v2h10V8H7zm0 3v2h7v-2H7z'),
  events: path('M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2zM19 16l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z'),
  gear: path('M19.4 13c.1-.3.1-.7.1-1s0-.7-.1-1l2.1-1.6-2-3.5-2.5 1a7 7 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11c-.1.3-.1.7-.1 1s0 .7.1 1l-2.1 1.6 2 3.5 2.5-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.5 1 2-3.5-2.1-1.6zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z'),
  send: path('M3 20l18-8L3 4v6l12 2-12 2v6z'),
  smile: path('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8.5 8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 18a6 6 0 0 1-5.2-3h10.4a6 6 0 0 1-5.2 3z'),
  bolt: path('M13 2 4 14h6l-1 8 9-12h-6l1-8z'),
  gem: path('M6 3h12l4 6-10 12L2 9l4-6zm1.2 2L5 8.5h14L16.800 5H7.200z'),
  pause: path('M7 5h4v14H7V5zm6 0h4v14h-4V5z'),
  close: path('M6.400 5 12 10.600 17.600 5 19 6.400 13.400 12 19 17.600 17.600 19 12 13.400 6.400 19 5 17.600 10.600 12 5 6.400 6.400 5z'),
  chevron: path('M7 10l5 5 5-5H7z'),
  train: path('M12 2C7.500 2 4 2.500 4 6v10a3 3 0 0 0 3 3l-1.500 2h13L17 19a3 3 0 0 0 3-3V6c0-3.500-3.500-4-8-4zM6 6h12v5H6V6zm2 11a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm8 0a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z'),
  grip: path('M8 4h3v3H8zm5 0h3v3h-3zM8 10.5h3v3H8zm5 0h3v3h-3zM8 17h3v3H8zm5 0h3v3h-3z'),
  saved: path('M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 5v2h10V8H7zm0 4v2h7v-2H7z'),
  edit: path('M3 17.2V21h3.8L17.8 10l-3.8-3.8L3 17.2zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8L20.7 7z'),
  slash: path('M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm9.400 3L8 18h2.200l6.400-12h-2.200z'),
  users: path('M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c3.900 0 7 1.800 7 4v2H2v-2c0-2.200 3.100-4 7-4zm7.500-9.500a3.500 3.500 0 0 1 0 7 4.800 4.800 0 0 0 0-7zM18 14.300c2.300.5 4 1.800 4 3.700v2h-4v-2c0-1.400-.6-2.700-1.600-3.700z'),
  search: path('M10 3a7 7 0 0 1 5.600 11.200l5 5-1.400 1.400-5-5A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'),
  pin: path('M14.5 2 22 9.5l-2.100 1-1.900-1.900-3.700 3.700.4 4.700-1.800 1.800-3.700-3.700L4 20.300 3.700 20 9.100 14.900 5.400 11.200 7.200 9.400l4.700.4 3.700-3.700L13.700 4.200z'),
  trash: path('M9 3h6l1 2h4v2H4V5h4l1-2zM6 9h12l-1 12H7L6 9zm4 2v8h1.5v-8H10zm2.500 0v8H14v-8h-1.500z'),
  plug: path('M8 2h2v5h4V2h2v5h2v4a6 6 0 0 1-5 5.900V22h-2v-6.100A6 6 0 0 1 6 11V7h2V2z'),
  palette: path('M12 2a10 10 0 0 0 0 20c1.100 0 2-.9 2-2 0-.5-.2-1-.5-1.300-.3-.4-.5-.8-.5-1.300 0-1.100.9-2 2-2h2.400A4.600 4.600 0 0 0 22 10.800C22 5.900 17.500 2 12 2zM6.500 12a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm3-4a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm5 0a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm3 4a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z'),
  info: path('M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 8v7h2v-7h-2zm0-3v2h2V7h-2z'),
  check: path('M9 16.200 4.800 12l-1.400 1.400L9 19 21 7l-1.400-1.400z'),
  shield: path('M12 2 4 5v6c0 5 3.400 9.700 8 11 4.600-1.300 8-6 8-11V5l-8-3zm-1 13-3.500-3.500 1.400-1.400 2.100 2.100 4.600-4.600 1.400 1.400L11 15z'),
  warn: path('M12 2 1 21h22L12 2zm-1 7h2v6h-2V9zm0 8h2v2h-2v-2z'),
  reply: path('M10 8V4l-7 7 7 7v-4c5 0 8 1.500 11 5-1-6-5-11-11-11z'),
  speak: path('M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z'),
  copy: path('M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z'),
  more: path('M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'),
  person: path('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.700 0-8 1.300-8 4v2h16v-2c0-2.700-5.300-4-8-4z'),
  external: path('M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7zM14 3v2h3.600l-9.800 9.800 1.400 1.400L19 6.400V10h2V3h-7z'),
  timer: path('M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8-6.600 1.400-1.400a11 11 0 0 0-1.400-1.400L17.600 6A9 9 0 0 0 12 4a9 9 0 1 0 9 9c0-2.100-.7-4.100-2-5.600zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z'),
  ban: path('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM4 12a8 8 0 0 1 12.900-6.300L5.700 16.900A7.900 7.900 0 0 1 4 12zm8 8a7.900 7.900 0 0 1-4.900-1.700L18.300 7.100A8 8 0 0 1 12 20z'),
  eyeOff: path('M12 7a5 5 0 0 1 4.600 6.800l2.900 2.900A11.800 11.800 0 0 0 23 12c-1.700-4.400-6-7.500-11-7.500-1.400 0-2.700.3-4 .7l2.200 2.200C10.700 7.100 11.400 7 12 7zM2 4.300l2.700 2.700A11.800 11.800 0 0 0 1 12c1.700 4.400 6 7.500 11 7.500 1.600 0 3-.3 4.400-.8l3.300 3.300 1.300-1.300L3.300 3 2 4.300zm5.500 5.500 1.600 1.600-.1.600a3 3 0 0 0 3 3l.6-.1 1.600 1.600A5 5 0 0 1 7 12c0-.8.2-1.500.5-2.200z'),
  reconnect: path('M17.650 6.350A7.950 7.950 0 0 0 12 4a8 8 0 1 0 7.750 10h-2.080A6 6 0 1 1 12 6c1.660 0 3.140.7 4.220 1.780L13 11h7V4l-2.350 2.350z'),
  logout: path('M17 7l-1.400 1.400L18.200 11H8v2h10.200l-2.600 2.600L17 17l5-5-5-5zM4 5h8V3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8v-2H4V5z'),
  reset: path('M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z'),
  star: path('M12 17.300 18.200 21l-1.600-7 5.400-4.800-7.200-.6L12 2 9.200 8.600 2 9.200l5.500 4.800L5.800 21z')
}
