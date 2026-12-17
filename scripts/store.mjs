// Packs the app for the Microsoft Store as an MSIX package. The Store signs it with Microsoft's own
// certificate, so people who install from there never see "Windows protected your PC".
//   npm run store                 pack release/Multichat-Control-<v>-portable.exe (make it first
//                                 with npm run release, or npm run release -- --dry)
//   npm run store -- --build      build the exe here first (clean build, same as a release) and
//                                 pack that one instead
//   npm run store -- --test       pack with a stand-in identity and install it on this PC to try it
//                                 (needs Windows "Developer Mode"); --remove takes it off again
//
// The package holds the very same exe as the portable release. At start the exe sees that it runs
// from a package (paths::store_package) and then keeps its data in the package's own folder and
// leaves updates to the Store.
//
// The identity (store/identity.json) comes from Partner Center: Apps and games → the app →
// Product identity. It's public (anyone can read it from the Store), so it's committed.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const test = args.includes('--test')
const build = args.includes('--build')
const remove = args.includes('--remove')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = pkg.version
const out = join(root, 'release')
const stage = join(out, 'store')
const layout = join(stage, test ? 'test-package' : 'package')
const EXE = 'Multichat-Control.exe'
const TEST_NAME = 'MultichatControl.LocalTest'

const step = (text) => console.log(`\n▸ ${text}`)
const stop = (text) => {
  console.error(`\n✖ ${text}`)
  process.exit(1)
}
const ps = (command) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' }).trim()

if (remove) {
  step('Removing the test install')
  ps(`Get-AppxPackage -Name '${TEST_NAME}' | Remove-AppxPackage`)
  console.log('  Removed (its data folder goes with it).')
  process.exit(0)
}

// 1. Identity. The Store refuses a package whose identity doesn't match the reserved app exactly.
const idFile = join(root, 'store', 'identity.json')
let id
if (test) {
  id = { name: TEST_NAME, publisher: 'CN=MultichatControl Local Test', publisherDisplayName: 'Local test', displayName: 'MultichatControl (test)' }
} else {
  if (!existsSync(idFile)) stop(`No ${idFile}. Reserve the app name in Partner Center, then copy Package/Identity/Name, Package/Identity/Publisher and Package/Properties/PublisherDisplayName from "Product identity" into it (see store/README.md).`)
  id = JSON.parse(readFileSync(idFile, 'utf8'))
  for (const k of ['name', 'publisher', 'publisherDisplayName', 'displayName']) {
    if (!id[k] || String(id[k]).includes('FILL')) stop(`store/identity.json: "${k}" isn't filled in yet.`)
  }
}
// The Store wants four numbers and the last one 0.
const [major, minor, patch] = version.split(/[.-]/).map(Number)
if ([major, minor, patch].some((n) => !Number.isInteger(n))) stop(`Can't turn version ${version} into a package version.`)
const pkgVersion = `${major}.${minor}.${patch}.0`

// 2. The exe: the portable release, so the Store gets exactly what GitHub has.
// --build packs a fresh exe straight from the build, leaving the released one in release/ alone.
let portable = join(out, `Multichat-Control-${version}-portable.exe`)
if (build) {
  step('Building from clean')
  const built = join(root, 'core', 'target', 'release', EXE)
  for (const p of [join(root, 'dist'), built]) rmSync(p, { recursive: true, force: true })
  if (spawnSync('node scripts/build.mjs', { cwd: root, shell: true, stdio: 'inherit' }).status !== 0 || !existsSync(built)) stop('Build failed.')
  portable = built
}
if (!existsSync(portable)) stop(`No ${portable}. Run npm run release -- --dry first, or add --build.`)
if (!existsSync(join(root, '.env.local'))) console.warn('  Note: no .env.local, so if this exe was built here, YouTube, Kick and alert logins are not built in.')

// 3. Windows SDK tools.
const sdk = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin'
const tool = (name) => {
  const versions = existsSync(sdk) ? readdirSync(sdk).filter((v) => /^10\./.test(v)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : []
  for (const v of versions) {
    const p = join(sdk, v, 'x64', name)
    if (existsSync(p)) return p
  }
  stop(`${name} wasn't found. Install the Windows SDK (winget install Microsoft.WindowsSDK.10.0.26100).`)
}
const makeappx = tool('makeappx.exe')
const makepri = tool('makepri.exe')

step(`Packing ${id.displayName} ${pkgVersion}${test ? ' (local test)' : ''}`)
rmSync(layout, { recursive: true, force: true })
mkdirSync(join(layout, 'Assets'), { recursive: true })
copyFileSync(portable, join(layout, EXE))

// 4. Tile and taskbar images, each drawn at its own size from assets/icon.svg (same idea as the
// app's own icons: one big PNG shrunk down comes out blurry). One headless Edge run draws them all
// on canvases and hands them back as PNG data.
const edge = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(existsSync)
if (!edge) stop('Microsoft Edge wasn\'t found; it draws the tile images.')
// [file, width, height, icon size]. Tiles leave a margin like Windows' own apps; small icons fill.
const images = []
for (const scale of [100, 125, 150, 200, 400]) {
  const s = (n) => Math.round((n * scale) / 100)
  images.push([`Square44x44Logo.scale-${scale}.png`, s(44), s(44), s(40)])
  images.push([`Square150x150Logo.scale-${scale}.png`, s(150), s(150), s(96)])
  images.push([`StoreLogo.scale-${scale}.png`, s(50), s(50), s(50)])
}
// taskbar, Start list and search: unplated (no coloured tile behind the round icon)
for (const size of [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]) {
  images.push([`Square44x44Logo.targetsize-${size}.png`, size, size, size])
  images.push([`Square44x44Logo.targetsize-${size}_altform-unplated.png`, size, size, size])
  images.push([`Square44x44Logo.targetsize-${size}_altform-lightunplated.png`, size, size, size])
}
{
  const svg = `data:image/svg+xml;base64,${readFileSync(join(root, 'assets', 'icon.svg')).toString('base64')}`
  const html = join(stage, 'draw.html')
  writeFileSync(html, `<!doctype html><html><body><pre id="out"></pre><script>
const list = ${JSON.stringify(images)}
const img = new Image()
img.onload = () => {
  const done = {}
  for (const [file, w, h, size] of list) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, (w - size) / 2, (h - size) / 2, size, size)
    done[file] = c.toDataURL('image/png').split(',')[1]
  }
  document.getElementById('out').textContent = JSON.stringify(done)
}
img.src = ${JSON.stringify(svg)}
</script></body></html>`)
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(stage, 'edge-profile')}`, '--virtual-time-budget=10000',
    '--dump-dom', pathToFileURL(html).href], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  rmSync(join(stage, 'edge-profile'), { recursive: true, force: true })
  rmSync(html, { force: true })
  const json = /<pre id="out">([^<]*)<\/pre>/.exec(r.stdout ?? '')?.[1]
  if (!json) stop(`Edge didn't draw the tile images.${r.stderr ? `\n${r.stderr}` : ''}`)
  const drawn = JSON.parse(json.replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
  for (const [file] of images) {
    if (!drawn[file]) stop(`Edge didn't draw ${file}.`)
    writeFileSync(join(layout, 'Assets', file), Buffer.from(drawn[file], 'base64'))
  }
  console.log(`  ${images.length} images drawn`)
}

// 5. The manifest. A normal desktop app: full trust, nothing else asked for.
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
writeFileSync(join(layout, 'AppxManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${xml(id.name)}" Publisher="${xml(id.publisher)}" Version="${pkgVersion}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>${xml(id.displayName)}</DisplayName>
    <PublisherDisplayName>${xml(id.publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
    <Description>${xml(pkg.description)}</Description>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="MultichatControl" Executable="${EXE}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${xml(id.displayName)}" Description="${xml(pkg.description)}"
        BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png">
        <uap:DefaultTile ShortName="MultichatControl" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`)

// 6. resources.pri tells Windows which image to use at which size, then pack.
const run = (exe, a) => {
  const r = spawnSync(exe, a, { encoding: 'utf8' })
  if (r.status !== 0) stop(`${exe.split('\\').pop()} failed:\n${r.stdout}${r.stderr}`)
}
const priConfig = join(stage, 'priconfig.xml')
run(makepri, ['createconfig', '/cf', priConfig, '/dq', 'en-US', '/pv', '10.0.0', '/o'])
// one resources.pri: the default config splits it per scale, which only suits bundles
writeFileSync(priConfig, readFileSync(priConfig, 'utf8').replace(/<packaging>[\s\S]*?<\/packaging>/, ''))
run(makepri, ['new', '/pr', layout, '/cf', priConfig, '/mn', join(layout, 'AppxManifest.xml'), '/of', join(layout, 'resources.pri'), '/o'])
rmSync(priConfig, { force: true })

if (test) {
  // Installed straight from the folder: no signing, but Windows needs Developer Mode for it.
  step('Installing the test copy on this PC')
  ps(`Get-AppxPackage -Name '${TEST_NAME}' | Remove-AppxPackage`)
  try {
    ps(`Add-AppxPackage -Register '${join(layout, 'AppxManifest.xml')}'`)
  } catch (e) {
    stop(`Windows refused the test install. Is Developer Mode on (Settings → System → For developers)?\n${e.stderr || e.message}`)
  }
  console.log(`\n✔ Installed "${id.displayName}". Start it from the Start menu.\n  Its data: %LOCALAPPDATA%\\Packages\\${ps(`(Get-AppxPackage -Name '${TEST_NAME}').PackageFamilyName`)}\\LocalState\n  Take it off again: npm run store -- --remove`)
  process.exit(0)
}

const msix = join(out, `Multichat-Control-${version}.msix`)
run(makeappx, ['pack', '/d', layout, '/p', msix, '/o'])
console.log(`\n✔ ${msix}\n  Upload it in Partner Center (Packages). The Store signs it; don't sign it yourself.`)
