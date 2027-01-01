import { parseText, type PreviewTarget } from '../shared/parts'
import { PLATFORMS, type HistorySession, type ObsState, type ObsStats, type SbAction, type StreamerbotState, type UserEntry, type UserProfile, type UsersInfo } from '../shared/types'
import { cheerUrl, DEMO_EMOTES, DEMO_LINES } from './demo-emotes'
import type { SbRuns } from './streamerbot-runs'
import type {
  ActionDef, ActionResult, ChannelStats, ChatMessage, CommandOutcome, Emote, EventType, HypeTrain, LinkPreview, ModerationRequest, Platform, SevenTvLook, SharedChannel, StreamEvent
} from '../shared/types'
import type { Connector, ConnectorContext } from './platforms/connector'
import { READ_ONLY_TEXT } from './platforms/tiktok/connector'
import { store } from './store'

const demoThumb = (sky: string, hill: string, sun: string): string =>
  'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="#140c2c"/></linearGradient></defs>` +
    `<rect width="320" height="180" fill="url(#s)"/><circle cx="226" cy="74" r="30" fill="${sun}"/><path d="M0 140 Q70 92 150 132 T320 120 V180 H0z" fill="${hill}"/><path d="M0 160 Q90 128 190 158 T320 150 V180 H0z" fill="#0d0820" opacity="0.7"/></svg>`
  )

const DEMO_PREVIEWS: Record<PreviewTarget['kind'], LinkPreview> = {
  'youtube': { url: 'https://www.youtube.com/', platform: 'youtube', kind: 'video', title: 'Lo-fi beats to stream to (1 hour mix)', channel: 'Chill Corner', thumbnail: demoThumb('#ff6a88', '#5a2a7a', '#ffd36e') },
  'youtube-clip': { url: 'https://www.youtube.com/', platform: 'youtube', kind: 'clip', title: 'That speedrun skip', channel: 'DemoStreamer', thumbnail: demoThumb('#4fb3ff', '#2a4a7a', '#fff3b0') },
  'twitch-clip': { url: 'https://www.twitch.tv/', platform: 'twitch', kind: 'clip', title: 'The jump that should not have worked', channel: 'DemoStreamer', clippedBy: 'PixelNomad', seconds: 28, views: 1342, thumbnail: demoThumb('#9146ff', '#3b1f7a', '#ffb454') },
  'kick-clip': { url: 'https://kick.com/', platform: 'kick', kind: 'clip', title: 'Clutch 1v3 on stream', channel: 'DemoStreamer', clippedBy: 'kickfan99', seconds: 45, views: 213, thumbnail: demoThumb('#1fbf6a', '#145a33', '#e6ff7a') }
}

export const demoPreview = (t: PreviewTarget): LinkPreview => ({ ...DEMO_PREVIEWS[t.kind] })

const CHATTERS: Record<Platform, string[]> = {
  twitch: ['PixelNomad', 'LunaByte', 'TurboTaco', 'NovaRush_', 'CosmicKiwi', 'QuietStorm'],
  youtube: ['Pixel Pete', 'Marta G.', 'Leo the Lion', 'gamer_dad_77'],
  kick: ['kickfan99', 'snowbyte', 'zerocool_x', 'mira.gg'],
  tiktok: ['dancequeen.22', 'Tomás 🎮', 'lilmochi', 'skate_or_die', 'nadia.k']
}
const COLORS = ['#4fd1ff', '#ff7ad9', '#7dff9b', '#ffb454', '#b794ff', '#ff6b6b']

function DEMO_GIFT(bg: string, face: string): string {
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="${bg}"/><text x="16" y="21" font-size="14" text-anchor="middle" fill="#fff" font-family="sans-serif">${face}</text></svg>`)
}

const EVENTS: Record<Platform, { type: EventType; text: string; subject?: string; amount?: string; message?: string; details?: Record<string, string>; big?: boolean; months?: number; streak?: number; source?: StreamEvent['source']; preview?: LinkPreview; image?: string; products?: StreamEvent['products']; gifts?: StreamEvent[] }[]> = {
  twitch: [
    { type: 'follow', text: 'followed' },
    { type: 'redemption', text: 'redeemed', subject: 'Daily Check-in', amount: '1', details: { Reward: 'KEKW! [MP3]', Status: 'Unfulfilled' } },
    { type: 'sub', text: 'resubscribed to the channel (5 months)', amount: 'Prime', message: 'u deserve', months: 5 },
    { type: 'sub', text: 'resubscribed to the channel (14 months)', amount: 'Tier 1', message: 'Over a year already, still the comfiest stream around 💜', months: 14, streak: 9 },
    { type: 'cheer', text: 'cheered', amount: '500 bits', message: 'Take my bits, legend! That clutch was unreal' },
    { type: 'sub', text: 'subscribed to the channel', amount: 'Tier 1' },
    { type: 'gift', text: 'gifted a sub to PixelNomad', amount: 'Tier 1' },
    { type: 'gift', text: 'gifted 50 subs to the community', amount: 'Tier 1 x50', big: true },
    { type: 'powerup', text: 'used', subject: 'On-Screen Celebration', amount: '40 bits' },
    { type: 'raid', text: 'raided with 42 viewers', amount: '42', big: true },
    { type: 'moderation', text: 'timed out TurboTaco', amount: '1m' },
    { type: 'donation', text: 'donated', amount: '$10.00', message: 'For the snacks!', source: 'streamlabs' },
    { type: 'donation', text: 'donated', amount: '€25.00', message: 'Great stream today', source: 'streamelements', big: true },
    { type: 'donation', text: 'bought 3 coffees', amount: '$15.00', message: 'Fuel for the next stream ☕', source: 'buymeacoffee', details: { Coffees: '3' } },
    {
      type: 'sub', text: 'renewed their membership (7 months)', amount: 'Coffee Club', source: 'buymeacoffee',
      details: { Level: 'Coffee Club', 'Total months': '7', Plan: 'Monthly', Amount: '$5.00/month' }
    },
    {
      type: 'donation', text: 'bought', subject: 'POS ❤️ Club socks', amount: '$24.00', message: 'Repping these on stream next week!', source: 'fourthwall', details: { Order: 'D3XZFWPP' },
      products: [{ name: 'POS ❤️ Club socks', variant: 'White · M', swatch: '#f2f2f2', qty: 2, image: 'https://cdn.fourthwall.com/customizations/sh_685f1011-0d3e-4adf-a949-a6eff0d92863/d015a44d-460a-4dc6-8913-7c4ec2f607e7.webp' }]
    },
    { type: 'gift', text: 'gifted 5x', subject: 'Moonlight Mug', amount: '$80.00', source: 'fourthwall', big: true, details: { Gifts: '5' } }
  ],
  youtube: [
    { type: 'paid', text: 'sent a Super Chat', amount: '€5.00', message: 'Keep it up!' },
    { type: 'sub', text: 'became a member', details: { Level: 'Member' } },
    { type: 'gift', text: 'gifted 2 memberships', amount: '2' }
  ],
  kick: [
    { type: 'sub', text: 'resubscribed (7 months)', months: 7 },
    {
      type: 'gift', text: 'gifted 3 subs', amount: '3', details: { 'Total gifted': '12' },
      gifts: ['PixelNomad', 'TurboTaco', 'MossyMoth'].map((to, i) => ({ id: `kick-demo-gift-${i}`, platform: 'kick', ts: Date.now(), type: 'gift', text: 'gifted a sub to', subject: to, giftTo: to, details: {} }))
    },
    { type: 'follow', text: 'followed' },
    { type: 'redemption', text: 'redeemed', subject: 'Hydrate!', amount: '250' }
  ],
  tiktok: [
    { type: 'gift', text: 'sent', subject: 'Rose ×25', amount: '25 coins (~$0.13)', image: DEMO_GIFT('#ff2d55', '🌹'), details: { Gift: 'Rose', Count: '25', Coins: '25', 'Approx. value': '~$0.13 to the creator' } },
    { type: 'gift', text: 'sent', subject: 'Galaxy', amount: '1,000 coins (~$5.00)', image: DEMO_GIFT('#5b35f0', '🌌'), big: true, details: { Gift: 'Galaxy', Count: '1', Coins: '1,000', 'Approx. value': '~$5.00 to the creator' } },
    { type: 'gift', text: 'sent', subject: 'TikTok ×3', amount: '3 coins (~$0.02)', image: DEMO_GIFT('#25f4ee', '♪'), details: { Gift: 'TikTok', Count: '3', Coins: '3', 'Approx. value': '~$0.02 to the creator' } },
    { type: 'follow', text: 'followed' },
    { type: 'sub', text: 'subscribed' },
    { type: 'other', text: 'shared the LIVE' }
  ]
}

// real 7TV looks

const LOOKS: Record<string, SevenTvLook> = {
  'DemoStreamer': { paint: { name: 'Celestial', image: 'linear-gradient(150deg, #FFFFFFFF 25%, #D9E43FFF 50%, #717AFEFF 60%, #3447A8FF 80%, #3D4A8AFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #50529BFF)' }, badge: { id: '7tv-01JAT9BH1BBRB8Q45AJVVND54R', title: '7TV Subscriber (3 Years, 6 Months)', url: 'https://cdn.7tv.app/badge/01JAT9BH1BBRB8Q45AJVVND54R/2x.webp' } },
  'TurboTaco': { paint: { name: 'Sunset', image: 'linear-gradient(90deg, #FFAA64FF 0%, #A01973FF 50%, #460A8CFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #A01973FF)' } },
  'QuietStorm': { paint: { name: 'Thunder Storm K', image: 'linear-gradient(0deg, #A9D9FEFF 0%, #5D8DB1FF 20%, #2D5676FF 40%, #324757FF 60%, #343950FF 60%, #13182FFF 80%, #1A1D2EFF 100%)', size: '100% 100%' }, badge: { id: '7tv-01H85D5AM800020G66EN3RFP9A', title: '7TV Subscriber (2 Years, 3 Months)', url: 'https://cdn.7tv.app/badge/01H85D5AM800020G66EN3RFP9A/2x.webp' } },
  'snowbyte': { paint: { name: 'Ice Cold', image: 'linear-gradient(90deg, #437FF9FF 0%, #437FF9FF 20%, #4AA5F8FF 20%, #4AA5F8FF 40%, #EDF7F8FF 40%, #EDF7F8FF 60%, #A7F9F9FF 60%, #A7F9F9FF 80%, #6DCEFCFF 80%, #6DCEFCFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #437FF9FF) drop-shadow(0px 0px 4px #437FF9FF)' }, badge: { id: '7tv-01GAF9GYD8000E8VNG1S1RMTBF', title: '7TV Subscriber (1 Year)', url: 'https://cdn.7tv.app/badge/01GAF9GYD8000E8VNG1S1RMTBF/2x.webp' } },
  'zerocool_x': { paint: { name: 'Neurotoxin', image: 'url("https://cdn.7tv.app/paint/01J3NRPGXR000BGCABFSNSMJDQ/layer/01JAMR34J8BEHFWBGWNQMD7WYQ/2x.webp")', size: 'cover', shadow: 'drop-shadow(0px 0px 0.1px #EF60FFFF)' } },
  'MossyMoth': { paint: { name: 'Jungle', image: 'linear-gradient(90deg, #1A5117FF 0%, #1A5117FF 20%, #00BD79FF 20%, #00BD79FF 40%, #FFFF00FF 40%, #FFFF00FF 60%, #FFE500FF 60%, #FFE500FF 80%, #73AD23FF 80%, #73AD23FF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.5px #1A5117FF)' } },
  'EchoFox': { paint: { name: 'Fire & Ice', image: 'linear-gradient(291deg, #1D1AFFFF 19%, #2EE7FFFF 39%, #FFFFFFFF 46%, #FF0000FF 53%, #FF7B00FF 89%)', size: '100% 100%' }, badge: { id: '7tv-01GAF994D8000E8VNG1S1RMTBC', title: '7TV Subscriber (3 Months)', url: 'https://cdn.7tv.app/badge/01GAF994D8000E8VNG1S1RMTBC/2x.webp' } },
  'PrismPuffin': { paint: { name: 'Rainbow', image: 'linear-gradient(90deg, #F95C7BFF 0%, #F95C7BFF 16%, #F9B951FF 16%, #F9B951FF 33%, #F5E555FF 33%, #F5E555FF 49%, #B1DF5FFF 49%, #B1DF5FFF 65%, #63C1E2FF 65%, #63C1E2FF 82%, #A28BE9FF 82%, #A28BE9FF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #A28BE9FF)' } },
  'SleepyOtter': { paint: { name: 'Pacific Chill oA', image: 'linear-gradient(0deg, #3EDBEAFF 0%, #67EFF9FF 20%, #9EF4FFFF 35%, #6EE2BCFF 55%, #33D790FF 80%, #00BB6BFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #00FBFFFF)' }, badge: { id: '7tv-01GXP5DNHR000CV9HPMT8GM9JZ', title: '7TV Subscriber (1 Year, 9 Months)', url: 'https://cdn.7tv.app/badge/01GXP5DNHR000CV9HPMT8GM9JZ/2x.webp' } },
  'ByteBandit': { paint: { name: 'Radical', image: 'linear-gradient(0deg, #4D0585FF 0%, #E642FFFF 50%, #FFFFFFFF 50%, #3E56DAFF 75%, #4D0585FF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #9426EDFF) drop-shadow(0px 0px 3px #6200B3FF)' }, badge: { id: '7tv-01FNXRJNPG0005RKDHEQMRMQN3', title: '7TV Subscriber (6 Months)', url: 'https://cdn.7tv.app/badge/01FNXRJNPG0005RKDHEQMRMQN3/2x.webp' } },
  'PixelPanda': { paint: { name: 'Bubblegum', image: 'linear-gradient(65deg, #00000040 1%, #50505040 25%, #82828240 25%, #C8C8C840 35%, #FF34B3FF 35%, #FF34B3FF 75%, #5670F5FF 75%, #5670F5FF 99%)', size: '100% 100%' } },
  'RetroRaven': { paint: { name: '80\'s Pool', image: 'linear-gradient(360deg, #0AB6FFFF 0%, #0AB6FFFF 25%, #99E0FFFF 25%, #99E0FFFF 50%, #9900FFFF 50%, #9900FFFF 75%, #FF00C8FF 75%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 1px #FF6666FF)' }, badge: { id: '7tv-01H85BS7G000020G66EN3RFP99', title: '7TV Subscriber (2 Years)', url: 'https://cdn.7tv.app/badge/01H85BS7G000020G66EN3RFP99/2x.webp' } },
  'MochiMonkey': { paint: { name: 'Peppermint', image: 'repeating-linear-gradient(135deg, #F79196FF 0%, #F79196FF 20%, #F3F3F5FF 20%, #F3F3F5FF 40%, #B3E1CEFF 40%, #B3E1CEFF 60%)', size: '100% 100%' } },
  'PixelNomad': { paint: { name: 'Rainbow Road B', image: 'url("https://cdn.7tv.app/paint/01GD0NK7R0000DP5QEBFTV76CT/layer/01JAMR1RGXNVY6S7VA6D8YKWQF/2x.webp")', size: 'cover' }, badge: { id: '7tv-01JAT9B20KQK8DK8FT13XV83YC', title: '7TV Subscriber (3 Years)', url: 'https://cdn.7tv.app/badge/01JAT9B20KQK8DK8FT13XV83YC/2x.webp' } },
  'LunaByte': { paint: { name: 'Outer Space', image: 'url("https://cdn.7tv.app/paint/01HSVMYFRG0007F5QFAKKG3XS2/layer/01JG9AGKB8JPC823J1MQH0D3FD/2x.webp")', size: 'cover', shadow: 'drop-shadow(0px 0px 0.1px #F07AFFFF)' }, badge: { id: '7tv-01FEGX9TZR000E2A0BEAW5DD6M', title: '7TV Subscriber (Founder)', url: 'https://cdn.7tv.app/badge/01FEGX9TZR000E2A0BEAW5DD6M/2x.webp' } },
  'NovaRush_': { paint: { name: 'Inferno B', image: 'url("https://cdn.7tv.app/paint/01GE4PYJX0000DVM5C2W93N2GX/layer/01JAMR1SMP7P1SX1ZKQ3WVZWV1/2x.webp")', size: 'cover', shadow: 'drop-shadow(0px 0px 0.5px #FF8800FF) drop-shadow(0px 0px 1px #000000FF)' } },
  'CosmicKiwi': { paint: { name: 'Vaporwave', image: 'repeating-linear-gradient(135deg, #1AFFD9FF 29%, #FFFFFFFF 45%, #667FFFFF 60%, #FF38EEFF 75%, #1AFFD9FF 81%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #667FFFFF)' }, badge: { id: '7tv-01GAF9GYD8000E8VNG1S1RMTBF', title: '7TV Subscriber (1 Year)', url: 'https://cdn.7tv.app/badge/01GAF9GYD8000E8VNG1S1RMTBF/2x.webp' } },
  'kickfan99': { paint: { name: 'Magma', image: 'linear-gradient(180deg, #FFDD26FF 0%, #C43901FF 30%, #FEDD26FF 60%, #C43901FF 81%, #992304FF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #C43901FF)' }, badge: { id: '7tv-01FNXRJNPG0005RKDHEQMRMQN3', title: '7TV Subscriber (6 Months)', url: 'https://cdn.7tv.app/badge/01FNXRJNPG0005RKDHEQMRMQN3/2x.webp' } },
  'mira.gg': { paint: { name: 'Crazy Confetti', image: 'url("https://cdn.7tv.app/paint/01G5F2K1Y8000CGS5QN0V9QGZG/layer/01JAMR1F03ZWJPHDFHEAWA42T4/2x.webp")', size: 'cover' } },
  'NeonNoodle': { paint: { name: 'Peacock', image: 'linear-gradient(90deg, #3017A1FF 0%, #3017A1FF 20%, #1F727EFF 8%, #1F727EFF 40%, #359CBBFF 0%, #359CBBFF 60%, #46D1BFFF 15%, #46D1BFFF 80%, #00FF6CFF 0%, #00FF6CFF 0%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #1F727EFF)' }, badge: { id: '7tv-01H85BS7G000020G66EN3RFP99', title: '7TV Subscriber (2 Years)', url: 'https://cdn.7tv.app/badge/01H85BS7G000020G66EN3RFP99/2x.webp' } },
  'StarlitSam': { paint: { name: 'Popsicle', image: 'linear-gradient(315deg, #A03BFEFF 0%, #FE4EC4FF 25%, #F3F0F1FF 50%, #C8E6FDFF 50%, #00EAEDFF 75%, #0D59EAFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.5px #A03BFEFF)' } },
  'CosmoCrab': { paint: { name: 'Emerald Doppler', image: 'url("https://cdn.7tv.app/paint/01JHXJFACX42RV996VE9933TB8/layer/01JMMQ2PBAK6PK2XYX8NT1QYB4/2x.webp")', size: 'cover', shadow: 'drop-shadow(0px 0px 0.1px #39D21EFF) drop-shadow(1px 1px 0.1px #005557FF)' } },
  'OrbitOwl': { paint: { name: 'Mana Potion', image: 'linear-gradient(270deg, #FF00D9FF 12%, #00DDFFFF 100%)', size: '100% 100%', shadow: 'drop-shadow(0px 0px 0.1px #D70FFFFF) drop-shadow(1px 1px 0.1px #40004DFF)' }, badge: { id: '7tv-01GAF994D8000E8VNG1S1RMTBC', title: '7TV Subscriber (3 Months)', url: 'https://cdn.7tv.app/badge/01GAF994D8000E8VNG1S1RMTBC/2x.webp' } }
}

const PRONOUNS = ['He/Him', 'She/Her', 'They/Them', 'Any']

// made-up streamers, so drawn faces

const sharedChannel = (name: string, bg: string, hair: string, skin: string, top: string): SharedChannel => ({
  id: `demo-${name}`, name,
  avatar: 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><path d="M14 50V28a18 18 0 0 1 36 0v22z" fill="${hair}"/><path d="M8 64c2-12 12-17 24-17s22 5 24 17z" fill="${top}"/><rect x="27" y="38" width="10" height="12" rx="4" fill="${skin}"/><ellipse cx="32" cy="30" rx="12" ry="14" fill="${skin}"/><path d="M19 28c0-11 6-16 13-16s13 5 13 16c-5-1-9-4-11-8-3 5-9 8-15 8z" fill="${hair}"/><circle cx="27" cy="31" r="1.6" fill="#241a33"/><circle cx="37" cy="31" r="1.6" fill="#241a33"/><path d="M28 37q4 3.500 8 0" stroke="#241a33" stroke-width="1.500" fill="none" stroke-linecap="round"/></svg>`)
})
const SHARED_ME = sharedChannel('DemoStreamer', '#7d4be0', '#2b1a4a', '#ffd9b8', '#27a9e8')
const SHARED_PARTNERS = [
  sharedChannel('LunaPlays', '#2cc9c4', '#8c2f39', '#ffe3cf', '#f25f8b'),
  sharedChannel('PixelFox', '#ffb454', '#d9541e', '#f3c9a5', '#1f6f5c'),
  sharedChannel('NordicNova', '#3f6fd1', '#f2d57e', '#e8b48e', '#20283f'),
  sharedChannel('MossyOwl', '#5c9a3a', '#4a2f1b', '#c98f66', '#e6d04a'),
  sharedChannel('RetroKai', '#e23d6d', '#1d1d29', '#f1cda9', '#6a35d9')
]

const DEMO_GIF = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 135"><rect width="240" height="135" fill="#5b35f0"/><text x="120" y="78" font-size="26" text-anchor="middle" fill="#fff" font-family="sans-serif">GIF</text></svg>')

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]

// who gets the subs of a gift bomb

const GIFTEES = [
  'MossyMoth', 'ByteBandit', 'SleepyOtter', 'PixelPanda', 'RetroRaven', 'NeonNoodle', 'FrostByte_', 'LazyLlama', 'CaptainCrumb', 'VelvetVortex',
  'MapleMango', 'EchoFox', 'StarlitSam', 'TinyTitan', 'GlitchGoblin', 'SunnySprout', 'OrbitOwl', 'PepperPixel', 'CloudCobra', 'JollyJelly',
  'NovaNomad', 'RustyRocket', 'MintyMoose', 'ZenZebra', 'BlazeBunny', 'QuirkyQuail', 'HoneyHawk', 'ShadowSnail', 'LuckyLynx', 'WaffleWizard',
  'CosmoCrab', 'DizzyDingo', 'ArcticAnt', 'BubblyBear', 'TurboTurtle', 'PlasmaPug', 'GingerGecko', 'MarbleMole', 'SpicySquid', 'ChillChinchilla',
  'IvyIguana', 'ToastyToucan', 'DuskDolphin', 'KiwiKoala', 'PrismPuffin', 'MochiMonkey', 'SaltySeal', 'BreezyBadger', 'CrispyCrane', 'LemonLemur'
]

// the ones with a 7TV look, they write more often

const DRESSED = GIFTEES.filter((name) => LOOKS[name])

const DEMO_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a59"/><stop offset="1" stop-color="#9146ff"/></linearGradient></defs>' + '<rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="26" r="12" fill="#ffe3c7"/><path d="M10 64c2-14 12-20 22-20s20 6 22 20z" fill="#1b1440"/><path d="M19 24c0-10 6-15 13-15s13 5 13 15c-3-5-8-7-13-7s-10 2-13 7z" fill="#3a1f12"/></svg>')

/** Works like the real connectors, just without the network. */

export class DemoConnector implements Connector {
  private raidTimer: ReturnType<typeof setTimeout> | undefined
  private timers: ReturnType<typeof setTimeout>[] = []
  private seq = 0
  private partners: SharedChannel[] = []
  private toggles: Record<string, boolean> = { slow: false, subonly: false }
  private lookup = new Map<string, { name: string; url: string }>()

  /** `hype` adds Hype Trains and Piñatas for screenshots, they get in the way when testing. */

  constructor(readonly platform: Platform, private ctx: ConnectorContext, private ratePerMinute: number, private hype = false) {
    void this.refreshEmotes()
  }

  private enabled(): Emote[] {
    const on = store.settings.emoteProviders
    return DEMO_EMOTES[this.platform].filter((e) => !(e.provider === 'bttv' && !on.bttv) && !(e.provider === '7tv' && !on.seventv) && !(e.provider === 'ffz' && !on.ffz))
  }

  async refreshEmotes(): Promise<void> {
    this.lookup = new Map(this.enabled().filter((e) => e.url).map((e) => [e.name, { name: e.name, url: e.url }]))
  }

  private msg(name: string, text: string, over: Partial<ChatMessage> = {}): ChatMessage {
    const i = CHATTERS[this.platform].indexOf(name)
    const login = name.toLowerCase()
    if (LOOKS[name]) this.ctx.cosmetic?.(over.author?.id ?? name, LOOKS[name])
    if (this.platform === 'twitch' && i >= 0 && store.settings.showPronouns) this.ctx.pronoun(login, PRONOUNS[i % PRONOUNS.length])
    return {
      id: `${this.platform}-${++this.seq}`,
      platform: this.platform,
      ts: Date.now(),
      kind: 'chat',
      parts: parseText(text, this.lookup),
      author: { id: name, name, login, color: COLORS[Math.abs(i) % COLORS.length], badges: i === 0 ? [{ id: 'mod', title: 'Moderator' }] : [], isMod: i === 0, isMember: this.platform === 'youtube' && i === 1 },
      ...over
    }
  }

  private startShared(): void {
    const show = (n: number, startedAt?: number): void => {
      this.partners = SHARED_PARTNERS.slice(0, n)
      this.ctx.sharedChat?.(n ? { id: 'demo', channels: [SHARED_ME, ...this.partners], startedAt } : null)
    }
    const round = (): void => {
      show(1, Date.now())
      this.timers.push(setTimeout(() => show(2), 40_000), setTimeout(() => show(3), 60_000), setTimeout(() => show(4), 80_000), setTimeout(() => show(5), 100_000), setTimeout(() => show(0), 240_000))
    }
    this.timers.push(setTimeout(round, 8000), setInterval(round, 270_000))
  }

  private tickChat(): void {
    if (this.partners.length && Math.random() < 0.45) {
      const name = pick(Math.random() < 0.6 ? DRESSED : GIFTEES)
      const m = this.msg(name, pick(DEMO_LINES.twitch.filter((l) => !l.includes('https://'))), { shared: pick(this.partners) })
      return this.ctx.message({ ...m, author: { ...m.author, color: COLORS[name.length % COLORS.length] }, ...(Math.random() < 0.05 ? { kind: 'announcement' as const, label: 'Announcement' } : {}) })
    }
    const r = Math.random()
    if (this.platform === 'twitch' && r < 0.05) {
      const bits = pick([100, 500, 1000])
      this.ctx.message(this.msg(pick(CHATTERS.twitch), '', { kind: 'cheer', label: `${bits} BITS`, parts: [{ type: 'emote', name: `Cheer${bits}`, url: cheerUrl(bits) }, { type: 'text', text: `${bits} let's go!` }] }))
      return
    }
    if (this.platform === 'twitch' && r < 0.06) {
      this.ctx.message(this.msg(pick(CHATTERS.twitch), '', { parts: [{ type: 'gif', url: DEMO_GIF, alt: 'Dancing cat' }] }))
      return
    }
    if (this.platform === 'twitch' && r < 0.085) {
      const who = pick(CHATTERS.twitch)
      const kind = pick(['effect', 'giant', 'highlight'] as const)
      if (kind === 'effect') this.ctx.message(this.msg(who, pick(['this stream is too good', 'GG everyone, what a run', 'hello chat, rainbow time']), { effect: 'message-effect', effectId: 'demo' }))
      else if (kind === 'giant') this.ctx.message(this.msg(who, 'look at this', { effect: 'giant', parts: [{ type: 'text', text: 'look at this ' }, { type: 'emote', name: 'PogChamp', url: this.lookup.get('PogChamp')!.url.replace('/2.0', '/3.0'), giant: true }] }))
      else this.ctx.message(this.msg(who, pick(DEMO_LINES.twitch), { kind: 'highlight', label: 'HIGHLIGHTED MESSAGE' }))
      return
    }

    // links come with big preview cards, keep them rare

    const lines = DEMO_LINES[this.platform]
    let line = pick(lines)
    if (line.includes('https://') && Math.random() > 0.2) line = pick(lines.filter((l) => !l.includes('https://')))
    this.ctx.message(this.msg(pick(CHATTERS[this.platform]), line, {
      firstTime: r < 0.04,
      reply: r > 0.93 ? { author: pick(CHATTERS[this.platform]), text: pick(lines) } : undefined
    }))
  }

  private tickEvent(): void {
    const e = pick(EVENTS[this.platform])
    const id = `${this.platform}-ev-${++this.seq}`
    const actor = pick(CHATTERS[this.platform])
    const ev: StreamEvent = {
      id, platform: this.platform, ts: Date.now(), actor, details: {},
      ...e,
      preview: e.preview && { ...e.preview, clippedBy: actor },
      gifts: e.gifts?.map((g) => ({ ...g, id: `${id}-${g.id}`, actor })),
      actions: e.type === 'redemption'
        ? [{ actionId: 'reward.fulfill', label: 'Fulfil', args: { id }, tone: 'good' }, { actionId: 'reward.cancel', label: 'Refund', args: { id }, tone: 'bad' }]
        : undefined
    }
    this.ctx.event(ev)
    this.giftSingles(ev)
  }

  /** each platform sends these a bit differently */

  private giftSingles(bomb: StreamEvent): void {
    const n = Number(/^gifted (\d+) (subs?|memberships)\b/.exec(bomb.text)?.[1])
    if (bomb.type !== 'gift' || bomb.source || bomb.gifts || !(n > 1)) return

    // never the gifter, and nobody twice

    const names = [...new Set([...CHATTERS[this.platform], ...GIFTEES])].filter((x) => x !== bomb.actor).sort(() => Math.random() - 0.5)
    Array.from({ length: n }, (_, i) => `${names[i % names.length]}${i >= names.length ? `_${Math.floor(i / names.length) + 1}` : ''}`).forEach((name, i) => {
      const one: StreamEvent = this.platform === 'youtube'
        ? { id: `${bomb.id}-g${i}`, platform: 'youtube', ts: Date.now(), type: 'gift', actor: name, text: 'received a gift membership', giftTo: name, partOf: bomb.id, noChat: true, details: {} }
        : { id: `${bomb.id}-g${i}`, platform: bomb.platform, ts: Date.now(), type: 'gift', actor: bomb.actor, text: 'gifted a Tier 1 sub to', subject: name, giftTo: name, details: {} }
      this.timers.push(setTimeout(() => this.ctx.event(one), 300 + i * 40))
    })
  }

  async start(): Promise<void> {

    // one after the other, so the progress bar has something to show

    this.ctx.status({ status: 'connecting' })
    const order = ['twitch', 'youtube', 'kick', 'tiktok'].indexOf(this.platform)
    this.timers.push(setTimeout(() => this.ctx.status({ status: 'connected', account: 'DemoStreamer', mentions: ['DemoStreamer'] }), 2500 + order * 1800))

    // for the TEST tag and the Clear menu

    if (this.platform === 'twitch') {
      this.timers.push(setTimeout(() => this.ctx.event({
        id: `twitch-test-${Date.now()}`, platform: 'twitch', ts: Date.now(), type: 'redemption', actor: 'DemoStreamer',
        text: 'redeemed', subject: 'Hydrate!', amount: '500', details: {}, test: true
      }), 4000))
    }
    this.timers.push(setInterval(() => this.tickChat(), 60000 / this.ratePerMinute))
    this.timers.push(setInterval(() => this.tickEvent(), 5000 + Math.random() * 2000))
    if (this.platform === 'twitch' && this.hype) this.startHype()
    if (this.platform === 'twitch') this.startShared()
    for (let i = 0; i < 12; i++) this.tickChat()
    for (let i = 0; i < 4; i++) this.tickEvent()
    const soon = (ms: number, run: () => void): void => { this.timers.push(setTimeout(run, ms)) }
    if (this.platform === 'twitch') {

      // close together, to see all three at once

      soon(6000, () => this.tickModeration('held'))
      soon(6600, () => this.tickModeration('suspicious'))
      soon(7200, () => this.tickModeration('spam'))
      this.timers.push(setInterval(() => this.tickModeration(pick(['held', 'suspicious'] as const)), 75000))
    } else soon(30000 + Math.random() * 30000, () => this.tickModeration('spam'))
    this.timers.push(setInterval(() => this.tickModeration('spam'), 120000 + Math.random() * 60000))

    // for the grouped "X and 5 others followed"

    if (this.platform === 'kick') {
      const wave = (): void => { for (let i = 0; i < 6; i++) soon(i * 450, () => this.tickFollow()) }
      soon(15000, wave)
      this.timers.push(setInterval(wave, 90000))
    }
  }

  private tickFollow(): void {
    this.ctx.event({ id: `${this.platform}-ev-${++this.seq}`, platform: this.platform, ts: Date.now(), type: 'follow', actor: pick(CHATTERS[this.platform]), text: 'followed', details: {} })
  }

  private startHype(): void {
    const train: HypeTrain = {
      platform: 'twitch', level: 2, progress: 300, goal: 1800, total: 4300, expiresAt: Date.now() + 280000, type: 'regular',
      top: [{ name: 'PixelNomad', kind: 'bits', total: 1200 }, { name: 'NovaRush_', kind: 'subscription', total: 2500 }]
    }
    this.ctx.hype(train)
    let ticks = 0, round = 0
    const emote = (id: string): string => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/static/dark/3.0`
    const pinata: HypeTrain = {
      platform: 'twitch', level: 1, progress: 0, goal: 3000, total: 0, expiresAt: 0, type: 'pinata', top: [],
      rewards: { win: { name: 'SeemsGood', url: emote('64138'), custom: true }, lose: { name: 'NotLikeThis', url: emote('58765') } }
    }
    this.timers.push(setInterval(() => {

      // A 40 s train, then a Piñata. Every other one breaks right before the next train.

      ticks = (ticks + 1) % 60
      if (ticks === 20) return this.ctx.hype(null)
      if (ticks === 24) {
        round++
        Object.assign(pinata, { progress: 0, expiresAt: Date.now() + (round % 2 ? 80_000 : 40_000) })
        return this.ctx.hype({ ...pinata })
      }
      if (ticks > 24 && ticks < 56) {
        pinata.progress += round % 2 ? 110 : 60

        // Twitch adds time for a contribution

        if (ticks === 34) pinata.expiresAt += 15_000
        return this.ctx.hype({ ...pinata })
      }
      if (ticks === 56) return this.ctx.hype(null)
      if (ticks > 20) return
      if (ticks === 0) { train.level = 2; train.progress = 300 }
      train.progress += 180
      if (train.progress >= train.goal) {
        train.progress = 0
        train.level++
      }
      this.ctx.hype({ ...train })
    }, 2000))
  }

  async stop(): Promise<void> {
    this.timers.forEach(clearInterval)
    this.timers = []
  }

  async login(): Promise<void> {}
  async logout(): Promise<void> {}

  async send(text: string): Promise<void> {
    if (this.platform === 'tiktok') throw new Error(READ_ONLY_TEXT)
    this.ctx.message(this.msg('DemoStreamer', text, { author: { id: 'me', name: 'DemoStreamer', color: '#ffb454', badges: [{ id: 'broadcaster', title: 'Broadcaster' }], isBroadcaster: true } }))
  }

  async profile(user: UserEntry): Promise<UserProfile> {
    const day = 86400000
    const fresh = user.name === 'TurboTaco'
    return {
      createdAt: Date.now() - (fresh ? 2 : 900) * day,
      followedAt: fresh ? null : Date.now() - 120 * day,
      sub: this.platform === 'youtube' ? undefined : user.name === 'CosmicKiwi' ? { tier: 'Tier 1', months: 5 } : null,
      member: this.platform === 'youtube' ? user.name === 'Marta G.' : undefined,
      banned: null,
      ...(this.platform === 'twitch' ? { bits: user.name === 'CosmicKiwi' ? 15525 : 0, gifted: user.name === 'CosmicKiwi' ? { count: 64, at: Date.now() - 3 * day } : fresh ? null : { count: 25, atLeast: true } } : {}),
      roles: CHATTERS[this.platform].indexOf(user.name) === 0 ? ['Moderator'] : [],
      url: 'https://example.com/'
    }
  }

  async stats(): Promise<ChannelStats> {
    return { twitch: { followers: 4343, subscribers: 261 }, youtube: { subscribers: 12300, rounded: true }, kick: { followers: 1874, subscribers: 57, gifted: 12 }, tiktok: { followers: 12840 } }[this.platform]
  }

  /** the others only give a number */

  async users(): Promise<UsersInfo> {
    const viewers = { twitch: 142, youtube: 37, kick: 58, tiktok: 211 }[this.platform]
    if (this.platform !== 'twitch') return { live: true, viewers }
    const u = (name: string): UserEntry => ({ id: name, name, login: name.toLowerCase(), color: COLORS[Math.abs(CHATTERS.twitch.indexOf(name)) % COLORS.length] })
    const lurkers = ['QuietMoth', 'PixelPanda', 'AstroLatte', 'NightOwl_92', 'SoftReset', 'Blinky', 'CozyGamer', 'LateNightLuna'].map((name) => ({ id: name, name, login: name.toLowerCase() }))
    return {
      live: true, viewers,
      groups: {
        broadcaster: [{ id: 'demo', name: 'DemoStreamer', login: 'demostreamer' }],
        moderators: [u(CHATTERS.twitch[0]), { id: 'streamelements', name: 'StreamElements', login: 'streamelements' }],
        vips: [u(CHATTERS.twitch[1])],
        members: [],
        users: [...CHATTERS.twitch.slice(2).map(u), ...lurkers]
      }
    }
  }

  async command(text: string): Promise<CommandOutcome | null> {
    if (this.platform !== 'twitch') return null
    const [head, ...rest] = text.trim().split(/\s+/)
    const name = head.toLowerCase()
    if (name === '/pin') {
      const minutes = /^(\d+)m$/i.exec(rest[0] ?? '')
      const body = (minutes ? rest.slice(1) : rest).join(' ')
      this.ctx.pinned?.({ id: `pin-${Date.now()}`, text: body, sender: 'DemoStreamer', endsAt: minutes ? Date.now() + Number(minutes[1]) * 60000 : undefined })
      return { ok: true, message: minutes ? `Pinned for ${minutes[1]} minutes.` : 'Pinned until the stream ends.' }
    }
    if (name === '/unpin') { this.ctx.pinned?.(null); return { ok: true, message: 'Unpinned.' } }
    if (name === '/raid') {
      const who = (rest[0] ?? 'PixelPaladin').replace(/^@/, '')
      const now = Date.now()
      this.ctx.raid?.({ login: who.toLowerCase(), name: who, avatar: DEMO_AVATAR, game: 'Elden Ring', title: 'First blind run! Malenia attempts all night', viewers: 1284, live: true, startedAt: now, endsAt: now + 90_000 })
      clearTimeout(this.raidTimer)
      this.raidTimer = setTimeout(() => this.ctx.raid?.(null), 90_000)
      return { ok: true, message: `Raiding ${who} when Twitch's countdown ends.` }
    }
    if (name === '/raidnow') {
      clearTimeout(this.raidTimer)
      this.raidTimer = setTimeout(() => this.ctx.raid?.(null), 1500)
      return { ok: true, message: 'Raid sent.' }
    }
    if (name === '/unraid') { clearTimeout(this.raidTimer); this.ctx.raid?.(null); return { ok: true, message: 'Raid canceled.' } }
    if (name === '/user' && rest[0]) return { ok: true, openUser: { id: rest[0], name: rest[0], login: rest[0].toLowerCase() } }
    return { ok: true, message: `Demo: ${name} done.` }
  }

  async automod(rowId: string, allow: boolean): Promise<ActionResult> {
    let held: ChatMessage | undefined
    const found = this.ctx.patch(rowId, (m) => {
      held = m
      return { held: { ...m.held!, status: allow ? 'allowed' : 'denied', by: 'DemoStreamer' } }
    })
    if (!found) return { ok: false, message: 'That message is gone.' }
    if (allow && held) this.ctx.message({ ...held, id: `${this.platform}-${++this.seq}`, ts: Date.now(), held: undefined })
    return { ok: true }
  }

  private tickModeration(which: 'held' | 'suspicious' | 'spam'): void {
    if (which === 'held') {
      const text = pick(['this streamer is so bad lmao', 'go touch grass you absolute clown', 'check my channel twitch.tv/notabot'])
      this.ctx.message(this.msg('QuietStorm', text, {
        id: `held:demo-${++this.seq}`,
        held: { reason: pick(['AutoMod: Bullying (level 2)', 'AutoMod: Swearing (level 3)', 'Blocked term', 'Blocked link']), status: 'pending' }
      }))
    } else if (which === 'suspicious') {
      this.ctx.message(this.msg('n0t_a_banned_guy', 'hey guys im new here', {
        author: { id: 'n0t_a_banned_guy', name: 'n0t_a_banned_guy', login: 'n0t_a_banned_guy', color: '#ff6b6b', badges: [] },
        flag: { kind: 'suspicious', label: 'Suspicious user', notes: ['Likely ban evader', 'Banned in 2 channels that share ban info with you'] }
      }))
    } else {

      // no flag here, the hub's spam check should catch it

      const bot = this.platform === 'kick' ? 'promo_kick_42' : this.platform === 'youtube' ? 'Grow Your Stream' : 'streampromo_88'
      this.ctx.message(this.msg(bot, 'Wanna become famous? Buy followers, primes and viewers on streamb00st . com', {
        author: { id: bot, name: bot, login: bot.toLowerCase(), color: '#9aa0a6', badges: [] }
      }))
    }
  }

  async moderate(req: ModerationRequest): Promise<ActionResult> {
    if (req.kind === 'delete') this.ctx.deleted(req.messageId)
    if (req.kind === 'timeout' || req.kind === 'ban') this.ctx.purged(req.userId)
    return { ok: true, message: `Demo: ${req.kind} done.` }
  }

  async emotes(): Promise<Emote[]> {
    return this.enabled()
  }

  async actions(): Promise<ActionDef[]> {
    const p = this.platform
    if (p !== 'twitch') return [{ id: 'title', platform: p, group: 'Stream', label: 'Set title', fields: [{ key: 'title', label: 'Title', type: 'text', required: true }] }]
    return [
      { id: 'announce', platform: p, group: 'Chat', label: 'Announcement', fields: [{ key: 'message', label: 'Message', type: 'text', required: true }] },
      { id: 'slow', platform: p, group: 'Chat modes', label: 'Slow mode', active: this.toggles.slow },
      { id: 'subonly', platform: p, group: 'Chat modes', label: 'Sub-only', active: this.toggles.subonly },
      { id: 'ad', platform: p, group: 'Stream', label: 'Run ad', confirm: 'Start a 60 second ad break now?' },
      { id: 'raid', platform: p, group: 'Stream', label: 'Raid', fields: [{ key: 'to', label: 'Channel', type: 'text', required: true }], confirm: 'Raid this channel?' }
    ]
  }

  async runAction(actionId: string): Promise<ActionResult> {
    if (actionId in this.toggles) this.toggles[actionId] = !this.toggles[actionId]
    return { ok: true, message: `Demo: ${actionId} done.` }
  }
}

export const demoHistory = (() => {
  let cleared = false
  const day = 24 * 60 * 60 * 1000
  const make = (id: string, start: number, count: number): ChatMessage[] => Array.from({ length: count }, (_, i) => {
    const platform = PLATFORMS[i % 3]
    const name = CHATTERS[platform][(i * 7) % CHATTERS[platform].length]
    return {
      id: `${id}-${i}`, platform, ts: start + i * 45000, kind: 'chat' as const, history: true,
      author: { id: name, name, login: name.toLowerCase(), color: COLORS[(i * 5) % COLORS.length], badges: [] },
      parts: parseText(DEMO_LINES[platform][(i * 7) % DEMO_LINES[platform].length], new Map(DEMO_EMOTES[platform].filter((e) => e.url).map((e) => [e.name, { name: e.name, url: e.url }])))
    }
  })
  const sessions = (): HistorySession[] => (cleared ? [] : [
    { id: 'stream-demo-1', start: Date.now() - 3 * day, end: Date.now() - 3 * day + 30 * 45000, count: 30 },
    { id: 'stream-demo-2', start: Date.now() - day, end: Date.now() - day + 30 * 45000, count: 30 }
  ])
  return {
    sessions,
    load: (id: string): ChatMessage[] => {
      const s = sessions().find((x) => x.id === id)
      return s ? make(id, s.start, s.count) : []
    },
    clear: () => { cleared = true }
  }
})()

/** ready first, live a few seconds later */

export function startDemoObs(send: (s: ObsState) => void): void {
  let started = Date.now()
  let bytes = 0
  let dropped = 3
  let kbps = 6000
  let shown = store.settings.streamApp
  setTimeout(() => send({ status: 'connecting' }), 300)
  setInterval(() => {
    const app = store.settings.streamApp

    // start over when another app is picked

    if (app !== shown) { shown = app; started = Date.now(); bytes = 0; dropped = 3 }
    const t = Date.now() - started
    const live = t > 9000

    // around 6 Mb/s with a dip now and then

    kbps = Math.max(3500, Math.min(7500, kbps + (6000 - kbps) * 0.2 + (Math.random() - 0.5) * 900 - (Math.random() < 0.05 ? 1500 : 0)))
    const fps = Math.random() < 0.06 ? 52 + Math.random() * 6 : 59.6 + Math.random() * 0.4
    if (live && Math.random() < 0.04) dropped += 1 + Math.floor(Math.random() * 12)
    if (live) bytes += (kbps * 1000) / 8
    const total = live ? Math.round((t - 9000) / 16.7) + 368000 : 0

    // made up

    const version = app === 'meld' ? '1.4.1' : app === 'streamlabs' ? '1.19.4' : '33.0.3'
    const stats: ObsStats = app === 'meld'
      ? {
          app, version, at: Date.now(), cpu: 0, memoryMb: 0, diskMb: 0, fps: 0, renderMs: 0, renderMissed: 0, renderTotal: 0, encodeSkipped: 0, encodeTotal: 0,
          stream: { active: live, reconnecting: false, durationMs: live ? t - 9000 : 0, durationKnown: true, dropped: 0, total: 0, bytes: 0 },
          record: { active: false, paused: false, durationMs: 0, bytes: 0 }
        }
      : app === 'streamlabs'
        ? {
            app, version, at: Date.now(), cpu: 3 + Math.random() * 4 + (live ? 3 : 0), memoryMb: 0, diskMb: 0, fps, renderMs: 0, renderMissed: 0, renderTotal: 0, encodeSkipped: 0, encodeTotal: 0,
            stream: { active: live, reconnecting: false, durationMs: live ? t - 9000 + 6130000 : 0, dropped: live ? dropped : 0, total: 0, droppedPct: live ? Math.round((dropped / total) * 1000) / 10 : 0, bytes: 0, kbps: live ? Math.round(kbps) : undefined },
            record: { active: false, paused: false, durationMs: 0, bytes: 0 }
          }
        : {
            app, version, at: Date.now(), cpu: 1 + Math.random() * 2 + (live ? 2 : 0), memoryMb: 2562.9, diskMb: 386.6 * 1024, fps, renderMs: 1.2,
            encoder: 'NVIDIA NVENC H.264', output: { width: 1920, height: 1080, fps: 60, canvas: { width: 2560, height: 1440 } },
            renderMissed: 0, renderTotal: Math.round(t / 16.7), encodeSkipped: 0, encodeTotal: live ? Math.round((t - 9000) / 16.7) : 0,
            stream: { active: live, reconnecting: false, durationMs: live ? t - 9000 + 6130000 : 0, dropped: live ? dropped : 0, total, bytes, kbps: live ? Math.round(kbps) : undefined },
            record: { active: false, paused: false, durationMs: 0, bytes: 0 }
          }
    send({ status: 'connected', stats })
  }, 1000)
}

export const DEMO_STREAMERBOT: StreamerbotState = {
  status: 'connected',
  version: '1.0.7',
  actions: [
    { id: 'demo-1', name: 'Hydrate Reminder', group: 'Alerts', enabled: true },
    { id: 'demo-2', name: 'Scene: Be Right Back', group: 'Scenes', enabled: true },
    { id: 'demo-3', name: 'Scene: Just Chatting', group: 'Scenes', enabled: true },
    { id: 'demo-4', name: 'Shoutout Last Raider', group: 'Shoutouts', enabled: true },
    { id: 'demo-5', name: 'Sound: Airhorn', group: 'Sounds', enabled: true }
  ],
  commands: [
    { id: 'demo-c1', name: 'Discord', group: '', enabled: true, commands: ['!discord'] },
    { id: 'demo-c2', name: 'Lurk', group: '', enabled: true, commands: ['!lurk'] },
    { id: 'demo-c3', name: 'Socials', group: '', enabled: true, commands: ['!socials', '!twitter'] }
  ]
}

const DEMO_QUEUES: Record<string, string> = { Alerts: 'Alerts', Scenes: 'Default', Shoutouts: 'Chat', Sounds: 'Sounds' }
const DEMO_STEPS: Record<string, string[]> = {
  Alerts: ["Set argument %message% to 'Time for some water!'", 'OBS Set Source Visibility State (Hydrate, Visible)', 'Delay (2500 ms)', 'OBS Set Source Visibility State (Hydrate, Hidden)'],
  Scenes: ['OBS Set Current Scene', 'Twitch Message (%message%)'],
  Shoutouts: ['Add Target Info (%user%)', 'Twitch Send Shoutout', 'Execute Code (Clip Player)'],
  Sounds: ['Play Sound (airhorn.mp3)', 'Delay (1200 ms)']
}
const DEMO_VIEWERS = ['LunaByte', 'mira.gg', 'Pixel Pete', 'snowbyte']
let demoRunSeq = 0
let demoRunTimer: ReturnType<typeof setInterval> | null = null

/** `ago` puts a finished run in the past */

export function demoSbRun(runs: SbRuns, action: SbAction, input?: string, ago = 0): void {
  const n = ++demoRunSeq
  const id = `demo-run-${n}`
  const start = Date.now() - ago
  const ms = action.group === 'Alerts' ? 3100 : action.group === 'Sounds' ? 1900 : 420 + (n % 5) * 160
  const waited = n % 4 === 1 ? 1600 : 4
  const user = DEMO_VIEWERS[n % DEMO_VIEWERS.length]
  const fromChat = action.group === 'Shoutouts' || action.group === 'Sounds'
  const iso = (t: number): string => new Date(t).toISOString()
  const args: Record<string, unknown> = {
    ...(input ? { rawInput: input, triggeredBy: 'Multichat Control' }
      : fromChat ? { user, userName: user.toLowerCase(), userId: String(48210000 + n), isSubscribed: n % 2 === 0, command: action.group === 'Sounds' ? '!airhorn' : '!so', triggerName: 'Command Triggered' }
      : { triggerName: 'Timed Actions' }),
    eventSource: fromChat ? 'twitch' : 'misc', actionId: action.id, actionName: action.name,
    queueName: DEMO_QUEUES[action.group] ?? 'Default', runningActionId: id, actionQueuedAt: iso(start - waited)
  }
  const steps = DEMO_STEPS[action.group] ?? ['Execute Code']
  const step = (i: number): void => runs.event('SubAction', { id, parentId: action.id, parentName: action.name, name: steps[i], arguments: args })
  const end = (): void => runs.event('ActionCompleted', {
    id, actionId: action.id, name: action.name, duration: ms, startedAt: iso(start), completedAt: iso(start + ms),
    success: true, excludeFromHistory: false, arguments: action.group === 'Alerts' ? { ...args, message: 'Time for some water!' } : args
  })
  runs.event('Action', { id, actionId: action.id, name: action.name, arguments: args })
  if (ago) {
    steps.forEach((_, i) => step(i))
    return end()
  }
  steps.forEach((_, i) => setTimeout(() => step(i), (ms / steps.length) * i))
  setTimeout(end, ms)
}

export function startDemoSbRuns(runs: SbRuns, on: boolean): void {
  if (demoRunTimer) clearInterval(demoRunTimer)
  demoRunTimer = null
  runs.clear()
  if (!on) return
  const list = DEMO_STREAMERBOT.actions
  for (let i = 12; i > 0; i--) demoSbRun(runs, list[(i * 3) % list.length], undefined, i * 47000)
  demoRunTimer = setInterval(() => demoSbRun(runs, list[(demoRunSeq * 2) % list.length]), 9000)
}
