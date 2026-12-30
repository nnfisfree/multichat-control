// Rust puts file paths, with your user name, in its error messages. This build takes them out.

import { spawnSync } from 'node:child_process'
import { availableParallelism, homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo')
const rustupHome = process.env.RUSTUP_HOME || join(homedir(), '.rustup')
const remap = [[cargoHome, 'cargo'], [rustupHome, 'rustup'], [root, 'src'], [homedir(), 'home']]
const flags = remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join(' ')

// the same for C code, and some files come by their short 8.3 path

const shortPath = (p) => {
  const r = spawnSync('cmd', ['/d', '/c', `for %I in ("${p}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true })
  return (r.stdout || '').trim()
}
const cdirs = [...new Set(remap.flatMap(([from]) => [from, shortPath(from)]).filter(Boolean))]
const cflags = cdirs.map((d) => `/d1trimfile:${d}\\`).join(' ')

// use every core

const cores = String(availableParallelism())

const extra = process.argv.slice(2)
const result = spawnSync('npx', ['tauri', 'build', '--no-bundle', ...extra], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    CARGO_BUILD_JOBS: process.env.CARGO_BUILD_JOBS || cores,
    CMAKE_BUILD_PARALLEL_LEVEL: process.env.CMAKE_BUILD_PARALLEL_LEVEL || cores,
    RUSTFLAGS: [process.env.RUSTFLAGS, flags].filter(Boolean).join(' '),
    CFLAGS_x86_64_pc_windows_msvc: [process.env.CFLAGS_x86_64_pc_windows_msvc, cflags].filter(Boolean).join(' ')
  }
})
process.exit(result.status ?? 1)
