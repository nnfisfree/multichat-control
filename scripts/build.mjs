// Release build without any trace of the build machine.
//
// Rust embeds source paths in panic messages, and those include whoever built it
// (C:\Users\<name>\.cargo\...). This remaps them to neutral names at build time. The paths are
// worked out here and never written to a committed file.
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo')
const rustupHome = process.env.RUSTUP_HOME || join(homedir(), '.rustup')
const remap = [[cargoHome, 'cargo'], [rustupHome, 'rustup'], [root, 'src'], [homedir(), 'home']]
const flags = remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join(' ')

// C code built by crates (aws-lc's error messages use __FILE__) needs the same treatment: MSVC
// trims these prefixes from __FILE__ with /d1trimfile. Some files arrive by the short 8.3 form
// (C:\Users\NAME~1\...), so trim that spelling too.
const shortPath = (p) => {
  const r = spawnSync('cmd', ['/d', '/c', `for %I in ("${p}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true })
  return (r.stdout || '').trim()
}
const cdirs = [...new Set(remap.flatMap(([from]) => [from, shortPath(from)]).filter(Boolean))]
const cflags = cdirs.map((d) => `/d1trimfile:${d}\\`).join(' ')

const extra = process.argv.slice(2)
const result = spawnSync('npx', ['tauri', 'build', '--no-bundle', ...extra], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    RUSTFLAGS: [process.env.RUSTFLAGS, flags].filter(Boolean).join(' '),
    CFLAGS_x86_64_pc_windows_msvc: [process.env.CFLAGS_x86_64_pc_windows_msvc, cflags].filter(Boolean).join(' ')
  }
})
process.exit(result.status ?? 1)
