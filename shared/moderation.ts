/** A light filter for public names and messages. No imports, so Node can run it too. */

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l' }

/** only lowercase letters, the rest becomes a space */

function normalize(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[0-9@$!|+€£]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]+/g, ' ')
    .trim()
}

// "fuuuck" becomes "fuck"

const squeeze = (s: string): string => s.replace(/([a-z])\1+/g, '$1')

/** Also found inside other words, so only ones that no innocent word contains. */

const ANYWHERE = [
  'fuck', 'fck', 'bullshit', 'shithead', 'bitch', 'bastard', 'asshole', 'arsehole', 'dickhead', 'cocksuck', 'motherf', 'wanker', 'whore',
  'slut', 'pussy', 'nigger', 'nigga', 'faggot', 'fagot', 'retard', 'tranny', 'rapist', 'hitler', 'porn', 'hentai', 'blowjob', 'handjob',
  'dildo', 'cumshot', 'jerkoff', 'spastic', 'killyourself',
  'cazzo', 'stronz', 'vaffancul', 'fancul', 'minchia', 'coglion', 'puttan', 'mignott', 'zoccol', 'merda', 'frocio', 'ricchion',
  'culattone', 'porcodio', 'diocane', 'dioporco', 'porcamadonna', 'diomerda', 'pompino', 'sborr', 'segaiol', 'leccaculo', 'handicappat',
  'mongoloid'
].map(squeeze)

/** Whole words only, or Scunthorpe and Dickens get blocked. */

const WORDS = new Set([
  'ass', 'arse', 'cunt', 'dick', 'cock', 'fag', 'fags', 'twat', 'tits', 'tit', 'cum', 'jizz', 'nazi', 'nazis', 'kkk', 'sex', 'sexy', 'anal',
  'piss', 'crap', 'damn', 'wtf', 'stfu', 'gtfo', 'milf', 'nsfw', 'xxx', 'figa', 'fica', 'culo', 'troia', 'troie', 'pene', 'tette', 'zoccola',
  'porco', 'porca', 'cesso', 'sega', 'seghe', 'vacca', 'idiota', 'scemo', 'deficiente', 'ritardato', 'shit', 'shits', 'shitty', 'rape',
  'raped', 'kys', 'heil', 'chink', 'negro', 'negra', 'frocia', 'terrone', 'terroni', 'cazzi', 'penis', 'vagina', 'boobs'
].map(squeeze))

// fine, even with a blocked word inside

const ALLOWED = ['nigeria', 'nigerian', 'niger']

const SPAM = /(https?:\/\/|www\.|\.(com|net|org|io|gg|xyz|ru|tv|link|ly)\b|discord\.gg|t\.me\/|@[a-z0-9_]{3,})/i

export function isOffensive(text: string): boolean {
  if (SPAM.test(text)) return true
  const norm = normalize(text)
  if (!norm) return false
  const raw = norm.split(' ')
  if (raw.some((w) => WORDS.has(squeeze(w)))) return true

  // once more without spaces, for "f u c k"

  const joined = squeeze(raw.filter((w) => !ALLOWED.includes(w)).join(''))
  return ANYWHERE.some((bad) => joined.includes(bad))
}

export const ANONYMOUS = 'Anonymous supporter'

export function safeName(name: string | undefined): string {
  const n = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
  return n && !isOffensive(n) ? n : ANONYMOUS
}

export function safeMessage(message: string | undefined): string | undefined {
  const m = (message ?? '').replace(/\s+/g, ' ').trim().slice(0, 140)
  return m && !isOffensive(m) ? m : undefined
}
