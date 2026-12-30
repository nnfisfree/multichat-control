/** It has to offer followers and point somewhere, so jokes about buying followers are fine. */

// a link, a hidden address, or "message me"

const POINTER = new RegExp([
  String.raw`https?:\/\/`,
  String.raw`\bwww\s*\.`,

  // site.com, site . com, site(.)com, site dot com

  String.raw`\b[a-z0-9-]+\s*(?:\.|\(\s*\.\s*\)|\[\s*\.\s*\]|\s+dot\s+)\s*(?:com|net|org|ru|xyz|shop|store|io|gg|pro|top|online|site|club|live|cc|me|biz|info|fun|space)\b`,
  String.raw`\b(?:dm|message|write|text)\s+me\b`,
  String.raw`\b(?:telegram|discord|whatsapp)\b`
].join('|'), 'i')

// "buy followers", "cheap viewers", "best primes"

const OFFER = /\b(?:buy|cheap|best|get|boost|grow|promot\w*|increase|real|free|more)\b[^.!?\n]{0,40}?\b(?:follow(?:er)?s|viewers?|views|subs|subscribers|primes?|chatters?|viewbots?)\b/i

// how these bots usually start

const PITCH = /\b(?:become famous|famous streamer|grow your (?:channel|stream)|boost your (?:channel|stream)|promote your (?:channel|stream)|view ?bots?|upgrade your stream)\b/i

/** Turns 𝐛𝐮𝐲 and ｂｕｙ into "buy". Letters with spaces stay, joining them would flag normal chat. */

const normalise = (text: string): string => text.normalize('NFKC').replace(/[​-‏⁠﻿­]/g, '')

/** null if it's fine */

export function spamReasons(text: string): string[] | null {
  const t = normalise(text)
  const offer = OFFER.test(t)
  const pitch = PITCH.test(t)
  if (!offer && !pitch) return null
  if (!POINTER.test(t)) return null
  return [offer ? 'Offers to sell followers or viewers' : 'Offers to promote the channel', 'Points to a site or asks to be messaged']
}
