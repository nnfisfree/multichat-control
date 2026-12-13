// The key that signs updates. The app only installs an update whose signature checks out against
// the public key built into core/src/updater.rs, so someone who gets into the GitHub account still
// can't push a fake update to people's PCs.
//
//   node scripts/update-key.mjs           show where the key is and its public half
//   node scripts/update-key.mjs --new     make the key (only once; refuses to overwrite)
//
// The private key lives outside the repo, in your user folder, and never goes to GitHub. Back it up
// (a USB stick, a password manager). If it's lost, installed apps can't auto-update any more and
// everyone has to download the next version by hand once.
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const keyPath = process.env.MULTICHAT_UPDATE_KEY || join(homedir(), '.multichat-control', 'update-signing-key.pem')

/** The 32 raw bytes of an Ed25519 public key, base64, as updater.rs expects them. */
export const publicKeyOf = (privatePem) =>
  createPublicKey(createPrivateKey(privatePem)).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  if (process.argv.includes('--new')) {
    if (existsSync(keyPath)) {
      console.error(`A key already exists at ${keyPath}. Not overwriting it.`)
      process.exit(1)
    }
    const { privateKey } = generateKeyPairSync('ed25519')
    mkdirSync(dirname(keyPath), { recursive: true })
    writeFileSync(keyPath, privateKey.export({ format: 'pem', type: 'pkcs8' }), { flag: 'wx' })
    console.log(`Made a new update key: ${keyPath}\nBack this file up now.`)
  }
  if (!existsSync(keyPath)) {
    console.error(`No update key at ${keyPath}. Make one with: node scripts/update-key.mjs --new`)
    process.exit(1)
  }
  console.log(`Public key (goes in core/src/updater.rs UPDATE_KEYS): ${publicKeyOf(readFileSync(keyPath))}`)
}
