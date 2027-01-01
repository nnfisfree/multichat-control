import type { Emote, Platform } from '../shared/types'

// Real emotes at their real addresses, a * means it moves.

const FROM: Record<string, (id: string) => string> = {
  twitch: (id) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`,
  '7tv': (id) => `https://cdn.7tv.app/emote/${id}/2x.webp`,
  bttv: (id) => `https://cdn.betterttv.net/emote/${id}/2x`,
  ffz: (id) => `https://cdn.frankerfacez.com/emote/${id}/2`,
  kick: (id) => `https://files.kick.com/emotes/${id}/fullsize`
}

const set = (platform: Platform, provider: Emote['provider'], group: string, list: string): Emote[] =>
  list.trim().split(/\s+/).map((entry) => {
    const at = entry.lastIndexOf('=')
    const animated = entry.startsWith('*')
    const id = entry.slice(at + 1)
    return { id, name: entry.slice(animated ? 1 : 0, at), provider, platform, group, url: FROM[provider](id), animated }
  })

const emoji = (list: string): Emote[] => list.split(' ').map((name) => ({ id: name, name, provider: 'emoji', platform: 'youtube', group: 'Emoji', url: '' }))

export const DEMO_EMOTES: Record<Platform, Emote[]> = {
  twitch: [
    ...set('twitch', 'twitch', 'Twitch Global', `
      Kappa=25 PogChamp=305954156 LUL=425618 NotLikeThis=58765 HeyGuys=30259 SeemsGood=64138 ResidentSleeper=245
      CoolStoryBob=123171 4Head=354 Kreygasm=41 TriHard=120232 VoHiYo=81274 TwitchUnity=196892 GlitchCat=304486301
      *DinoDance=emotesv2_dcd06b30a5c24f6eb871e8f5edbd44f7`),
    ...set('twitch', '7tv', '7TV Channel', `
      *catJAM=01F6MQ33FG000FFJ97ZB8MWV52 *GIGACHAD=01F6MZGCNG000255K4X1K7NTHR *LETSGO=01F6RD7B88000B4N55W5NS55R7
      *AINTNOWAY=01GDDQVMH000038Q48APH8VE3Q *COPIUM=01F6ME7ADR0000WDA7ERT9H30R *NODDERS=01F6MDFCSR0000WDA7ERT623YT
      *modCheck=01F6FTE8B80008E39HFFQJ7MWS *peepoClap=01F6NET6G00009JYTB75QDKV1S *peepoHey=01F6NMMEER00015NVG2J8ZH77N
      *HUH=01FKKW7C1G0008TM5NY9QEFEDW *ratJAM=01F6QV6G8R0000TEKRM6BFG0Z3 *Aware=01FFWH9WV80000JT8GHDKHJNZC
      ICANT=01FA0PBXM8000AD7Y8T9ZMTFZ5 Clueless=01F6T8NM9R0007M5BTFWSP1YSJ LETHIMCOOK=01GN5QQ1X8000C0QTR0C8JV0GR o7=01FS5ZCFG0000500DPPCXJWCP8
      *peepoDJ=01FBS4X63R000AAZQB4F0E7SEB *catKISS=01F5VW2TKR0003RCV2Z6JBHCST Prayge=01F6NACCD80006SZ7ZW5FMWKWK`),
    ...set('twitch', 'bttv', 'BetterTTV Channel', 'EZ=5590b223b344e2c42a9e28e3 *COGGERS=5ab6f0ece1d6391b63498774 *pepeD=5b1740221c5a6065a7bad4b5 *RainbowPls=5b35cae2f3a33e2b6f0058ef *Clap=55b6f480e66682f576dd94f5'),
    ...set('twitch', 'bttv', 'BetterTTV Global', 'monkaS=56e9f494fff3cc5c35e5287e FeelsGoodMan=566c9fde65dbbdab32ec053e FeelsBadMan=566c9fc265dbbdab32ec053b *SourPls=566ca38765dbbdab32ec0560'),
    ...set('twitch', 'ffz', 'FrankerFaceZ Channel', `
      OMEGALUL=128054 KEKW=381875 LULW=139407 Pog=210748 POGGERS=214129 widepeepoHappy=270930 Sadge=425196
      peepoHappy=228449 FeelsStrongMan=64210 PepeLaugh=64785 PepeHands=231552 monkaW=214681 5Head=239504 YEP=418189 HYPERS=236895`),
    ...set('twitch', 'ffz', 'FrankerFaceZ Global', 'BibleThump=757384 CatBag=25927')
  ],
  kick: [
    ...set('kick', 'kick', 'Kick Global', `
      KEKW=37226 LULW=37227 EZ=5756668 *GIGACHAD=5756671 *Clap=37218 *HYPERCLAP=4148074 *catKISS=4147900
      *catblobDance=4148144 *NODDERS=5756504 *PeepoClap=37232 *EDMusiC=39265`),
    ...set('kick', '7tv', '7TV Kick', '*catJAM=01F6MQ33FG000FFJ97ZB8MWV52 *LETSGO=01F6RD7B88000B4N55W5NS55R7 *AINTNOWAY=01GDDQVMH000038Q48APH8VE3Q o7=01FS5ZCFG0000500DPPCXJWCP8')
  ],
  youtube: emoji('😀 😂 😭 🔥 🎉 💯 👀 💜'),

  // TikTok is read-only, nothing to pick

  tiktok: []
}

/** Twitch's own pictures, they change at 100 and 1000 Bits */

export const cheerUrl = (bits: number): string => `https://d3aqoihi2n8ty8.cloudfront.net/actions/cheer/dark/animated/${bits >= 1000 ? 1000 : 100}/2.gif`

const ANYONE = [
  'dude haha', 'that was insane', 'gg', 'what game is next?', 'lol', 'first time here, love the stream', 'https://example.com/clip check this out',
  'how long have you been streaming today? this run has been really fun to watch and I hope you keep going for a while',
  'hello from the demo!', '@DemoStreamer can you read this? 👀', '@demostreamer what are your settings?', 'https://youtu.be/dEmOVid3o01 this song slaps'
]
const EMOJI_LINES = ['🔥🔥🔥', 'no way 😂😂', 'that ending 😭', 'greetings from Lisbon 💜', 'W stream 💯', 'let’s gooo 🎉']

/** what people write on each platform */

export const DEMO_LINES: Record<Platform, string[]> = {
  twitch: [
    ...ANYONE, 'KEKW', 'OMEGALUL he actually did it', 'catJAM catJAM catJAM', 'PogChamp that play', 'LUL', 'monkaS', 'LETSGO LETSGO', 'AINTNOWAY that worked',
    'GIGACHAD no heal run', 'widepeepoHappy finally live', 'Clap Clap well played', 'EZ', 'COPIUM next try for sure', 'NotLikeThis so close', 'HeyGuys hello everyone',
    'modCheck where is the strategy', 'Sadge I have to go to work', 'ICANT this chat', 'LETHIMCOOK', 'o7', 'Kappa sure, totally planned', 'DinoDance DinoDance',
    'peepoHey hi chat', 'RainbowPls this song', 'POGGERS new PB?', '5Head big brain move', 'https://clips.twitch.tv/DemoJumpThatWorked-n1ce KEKW look at this'
  ],
  kick: [
    ...ANYONE, 'KEKW KEKW', 'LETSGO', 'catJAM catJAM', 'EZ clutch', 'GIGACHAD', 'HYPERCLAP HYPERCLAP', 'AINTNOWAY', 'NODDERS true', 'catblobDance', 'LULW what was that',
    'o7', 'PeepoClap well deserved', 'https://kick.com/demostreamer/clips/clip_01DEMOCLIP000000000000 replay this'
  ],
  youtube: [...ANYONE, ...EMOJI_LINES],
  tiktok: [...ANYONE, ...EMOJI_LINES]
}
