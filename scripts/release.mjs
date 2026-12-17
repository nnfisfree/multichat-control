// Builds, checks and publishes a release to GitHub.
//   npm run release -- --notes notes.md          normal release
//   npm run release -- --notes notes.md --pre    pre-release (test version)
//   npm run release -- --dry                     build and check only, publish nothing
//   npm run release -- --notes notes.md --from-run <id>
//                                                take the SignPath-signed exe from a finished
//                                                "Release build" run (.github/workflows) of this
//                                                exact commit instead of building here
// Version comes from package.json. Everything gets checked before anything is uploaded.
//
// Three assets get published: Multichat-Control-<v>-portable.exe, the whole app in one file, its
// .sig, the release-key signature the in-app updater insists on (see scripts/update-key.mjs), and
// SHA256SUMS.txt, the exe's SHA-256 for people who want to check their download by hand. The same
// checksum and how to check it are added to the end of the release notes. New users are sent to
// the Microsoft Store version, because Windows warns about the unsigned exe.
// The exe has to stay in every release: the in-app updater of portable copies installs it.
import { execFileSync, execSync, spawnSync } from 'node:child_process'
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { keyPath, publicKeyOf } from './update-key.mjs'

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const dry = args.includes('--dry')
const pre = args.includes('--pre')
const notesFile = args.includes('--notes') ? args[args.indexOf('--notes') + 1] : null
const fromRun = args.includes('--from-run') ? args[args.indexOf('--from-run') + 1] : null
if (args.includes('--from-run') && !/^\d+$/.test(fromRun ?? '')) {
  console.error('--from-run needs the run id, the number at the end of the run\'s address on GitHub.')
  process.exit(1)
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const repo = /github\.com\/([^/]+\/[^/.]+)/.exec(pkg.repository?.url ?? '')?.[1]
const version = pkg.version
const tag = `v${version}`
const out = join(root, 'release')
const EXE = 'Multichat-Control.exe'
// Opens the app's page in the Microsoft Store (the page is in the nnf-website project)
const GET_PAGE = 'https://multichat.nonamefound.lol/get'
const files = { exe: `Multichat-Control-${version}-portable.exe`, sig: `Multichat-Control-${version}-portable.exe.sig`, sums: 'SHA256SUMS.txt' }

// Shown on the release page instead of the file names. The updater goes by the real names.
const labels = {
  exe: 'Portable exe, for updates and portable copies (new here? use the download link above)',
  sig: 'Signature of the portable exe, for the in-app updater',
  sums: 'Checksum of the portable exe'
}

const step = (text) => console.log(`\n▸ ${text}`)
const stop = (text) => {
  console.error(`\n✖ ${text}\nNothing was published.`)
  process.exit(1)
}
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()

// 1. Release has to match what's on GitHub, and all version numbers have to agree.
step(`Preparing ${tag} for ${repo}${dry ? ' (dry run: nothing is published)' : ''}`)
if (!repo) stop('package.json has no GitHub repository URL.')
const cargo = /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, 'core', 'Cargo.toml'), 'utf8'))?.[1]
const conf = JSON.parse(readFileSync(join(root, 'core', 'tauri.conf.json'), 'utf8')).version
if (cargo !== version || conf !== version) stop(`Versions disagree: package.json ${version}, core/Cargo.toml ${cargo}, core/tauri.conf.json ${conf}.`)
// Without the release key the updaters would refuse the release, so check it before the long build.
if (!existsSync(keyPath)) stop(`No update signing key at ${keyPath}. Restore it from your backup (see scripts/update-key.mjs).`)
const signingKey = createPrivateKey(readFileSync(keyPath))
const builtInKeys = /UPDATE_KEYS: &\[&str\] = &\[([^\]]*)\]/.exec(readFileSync(join(root, 'core', 'src', 'updater.rs'), 'utf8'))?.[1] ?? ''
if (!builtInKeys.includes(`"${publicKeyOf(readFileSync(keyPath))}"`)) stop(`The update key at ${keyPath} isn't one of the UPDATE_KEYS in core/src/updater.rs, so the app would refuse this release.`)
if (!existsSync(join(root, '.env.local'))) console.warn('  Note: no .env.local, so YouTube, Kick and alert logins will not be built in.')

let api, send, headers
if (!dry) {
  if (!notesFile || !existsSync(notesFile)) stop('Add release notes: npm run release -- --notes notes.md')
  if (git('status', '--porcelain')) stop('There are uncommitted changes. Commit them first.')
  git('fetch', 'origin')
  if (git('rev-parse', 'HEAD') !== git('rev-parse', '@{u}')) stop('Your commits are not all pushed. Push first, so the release matches GitHub.')
}
if (!dry || fromRun) {
  const token = /^password=(.*)$/m.exec(execSync('git credential fill', { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }))?.[1]
  if (!token) stop('No GitHub login found. Push once with git to sign in.')
  headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'multichat-release' }
  // The build takes minutes and GitHub drops idle connections in the meantime, so retry on a
  // dropped connection. A request that never got an answer is safe to resend.
  send = async (url, init) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetch(url, init)
      } catch (err) {
        if (attempt >= 4) throw err
        console.log(`  connection dropped (${err.cause?.code ?? err.message}), retrying…`)
        await new Promise((r) => setTimeout(r, 2000 * attempt))
      }
    }
  }
  api = async (method, path, body) => {
    const r = await send(`https://api.github.com/repos/${repo}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  if (!dry && (await api('GET', `/releases/tags/${tag}`)).status === 200) stop(`${tag} already exists. Raise the version first (package.json, core/Cargo.toml, core/tauri.conf.json).`)
}

// 2. Clean build, so nothing left over from tests or earlier builds can ship.
if (fromRun) {
  // The exe GitHub built and SignPath signed. It must come from this very commit, from our workflow.
  step(`Taking the signed exe from run ${fromRun}`)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const run = (await api('GET', `/actions/runs/${fromRun}`)).json
  if (!run?.id) stop(`Run ${fromRun} wasn't found on GitHub.`)
  if (run.path !== '.github/workflows/release-build.yml') stop(`Run ${fromRun} isn't a "Release build" run.`)
  if (run.head_sha !== git('rev-parse', 'HEAD')) stop(`Run ${fromRun} built ${run.head_sha.slice(0, 7)}, not this commit (${git('rev-parse', '--short', 'HEAD')}). Start a new build.`)
  if (run.status !== 'completed' || run.conclusion !== 'success') stop(`Run ${fromRun} isn't finished successfully (${run.status}${run.conclusion ? `, ${run.conclusion}` : ''}).`)
  const artifact = ((await api('GET', `/actions/runs/${fromRun}/artifacts`)).json?.artifacts ?? []).find((a) => a.name === 'signed' && !a.expired)
  if (!artifact) stop(`Run ${fromRun} has no signed exe. Is SignPath set up (repository variable SIGNPATH_ORGANIZATION_ID)?`)
  const zip = await send(artifact.archive_download_url, { headers, redirect: 'follow' })
  if (!zip.ok) stop(`Couldn't download the signed exe (${zip.status}).`)
  writeFileSync(join(out, 'signed.zip'), Buffer.from(await zip.arrayBuffer()))
  execFileSync('tar', ['-xf', 'signed.zip'], { cwd: out })
  rmSync(join(out, 'signed.zip'))
  if (!existsSync(join(out, EXE))) stop('The signed download has no exe in it.')
  const sig = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command',
    `$s = Get-AuthenticodeSignature -LiteralPath '${join(out, EXE)}'; @{ status = "$($s.Status)"; signer = "$($s.SignerCertificate.Subject)" } | ConvertTo-Json`], { encoding: 'utf8' }))
  if (sig.status !== 'Valid' || !/SignPath Foundation/i.test(sig.signer)) stop(`The exe isn't validly signed by SignPath Foundation (${sig.status}, ${sig.signer || 'no signer'}).`)
  console.log(`  Windows signature OK: ${sig.signer}`)
  renameSync(join(out, EXE), join(out, files.exe))
} else {
  step('Building from clean')
  const built = join(root, 'core', 'target', 'release', EXE)
  for (const p of [out, join(root, 'dist'), built]) rmSync(p, { recursive: true, force: true })
  const typecheck = spawnSync('npx tsc --noEmit', { cwd: root, shell: true, stdio: 'inherit' })
  if (typecheck.status !== 0) stop('The code has type errors.')
  // scripts/build.mjs keeps this machine's paths out of the exe
  const build = spawnSync('node scripts/build.mjs', { cwd: root, shell: true, stdio: 'inherit' })
  if (build.status !== 0 || !existsSync(built)) stop('Build failed.')

  mkdirSync(out, { recursive: true })
  copyFileSync(built, join(out, files.exe))
}

// Sign last, once the exe won't change again. Same message as signed_message() in updater.rs.
step('Signing the update')
const exeSha = createHash('sha256').update(readFileSync(join(out, files.exe))).digest('hex')
writeFileSync(join(out, files.sig), sign(null, Buffer.from(`MultichatControl update\n${version}\n${exeSha}`), signingKey).toString('base64'))
// The usual sha256sum format (two spaces, then the name), so `sha256sum -c SHA256SUMS.txt` works too.
writeFileSync(join(out, files.sums), `${exeSha}  ${files.exe}\n`)
console.log(`  sha256 ${exeSha}`)

// 3. Privacy audit of exactly what gets uploaded, plus the UI bundled into the exe.
step('Checking the release for personal data')
{
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
  const all = [join(out, files.exe), ...(existsSync(join(root, 'dist')) && !fromRun ? walk(join(root, 'dist')) : [])]
  const name = userInfo().username
  const needles = [homedir(), homedir().replace(/\\/g, '/'), root, root.replace(/\\/g, '/'), `\\Users\\${name}\\`, `/Users/${name}/`].map((s) => s.toLowerCase())
  for (const f of all) {
    if (statSync(f).size > 200 * 1024 * 1024) continue
    const text = readFileSync(f).toString('latin1').toLowerCase()
    const hit = needles.find((n) => text.includes(n))
    if (hit) stop(`A file contains a local path from this PC: ${relative(root, f)}`)
  }
  const sizes = [files.exe, files.sig].map((f) => `${f} (${(statSync(join(out, f)).size / 1048576).toFixed(1)} MB)`)
  console.log(`  ${all.length} files checked: no local paths, logins or test files.\n  ${sizes.join('\n  ')}`)
}

if (dry) {
  console.log(`\n✔ Dry run finished. The files are in ${relative(process.cwd(), out) || out}. Nothing was published.`)
  process.exit(0)
}

// 4. Publish. The updaters only install assets that have GitHub's SHA-256 checksum.
step(`Publishing ${tag}${pre ? ' as a test version' : ''}`)
const downloadNotes = [
  `## [⬇ Download for Windows](${GET_PAGE})`,
  '',
  'Opens MultichatControl in the Microsoft Store, signed by Microsoft. Click **Get** or **Install**, and the Store keeps it up to date. A new version can reach the Store a little later than this page.',
  '', ''
].join('\n')
const verifyNotes = [
  '### Portable exe',
  '',
  "Only for people who want a copy that runs without installing. It isn't code-signed, so Windows may warn the first time you open it.",
  '',
  `SHA-256 of \`${files.exe}\`:`,
  '',
  '```',
  exeSha,
  '```',
  '',
  'In PowerShell, in the folder you downloaded it to:',
  '',
  '```powershell',
  `(Get-FileHash .\\${files.exe} -Algorithm SHA256).Hash`,
  '```',
  '',
  'The result must match the line above (capital letters don\'t matter). The same checksum is in `SHA256SUMS.txt` below and next to the exe in the asset list.'
].join('\n')
const made = await api('POST', '/releases', {
  tag_name: tag, target_commitish: git('rev-parse', 'HEAD'), name: `MultichatControl ${version}`,
  body: `${downloadNotes}${readFileSync(notesFile, 'utf8').trimEnd()}\n\n${verifyNotes}`, prerelease: pre, draft: false
})
if (made.status !== 201) stop(`GitHub refused the release: ${made.json?.message}`)
for (const [kind, f] of Object.entries(files)) {
  const data = readFileSync(join(out, f))
  const r = await send(`https://uploads.github.com/repos/${repo}/releases/${made.json.id}/assets?name=${encodeURIComponent(f)}&label=${encodeURIComponent(labels[kind])}`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': String(data.length) }, body: data
  })
  const asset = await r.json()
  if (r.status !== 201 || asset.size !== data.length) stop(`Upload failed for ${f}. The release exists but is incomplete; delete it on GitHub and try again.`)
  console.log(`  uploaded ${f} (${data.length < 1048576 ? `${data.length} bytes` : `${(data.length / 1048576).toFixed(1)} MB`})`)
}
// GitHub computes each asset's checksum shortly after upload
await new Promise((r) => setTimeout(r, 3000))
const assets = (await api('GET', `/releases/${made.json.id}/assets`)).json ?? []
const missing = assets.filter((a) => !/^sha256:[0-9a-f]{64}$/i.test(a.digest ?? '')).map((a) => a.name)
if (missing.length) console.warn(`  Warning: GitHub shows no checksum yet for ${missing.join(', ')}. Updates need it; check the release page in a minute.`)
const ghExe = assets.find((a) => a.name === files.exe)?.digest
if (ghExe && ghExe.toLowerCase() !== `sha256:${exeSha}`) stop(`GitHub's checksum for ${files.exe} doesn't match what was signed. Delete the release on GitHub and try again.`)
console.log(`\n✔ Published: ${made.json.html_url}`)
