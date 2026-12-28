// Optional throughput diagnostic. Timings depend on the host and other workloads.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'

const root = resolve(
  process.env.FRANC_ROOT || fileURLToPath(new URL('../franc/', import.meta.url))
)
const base = '398af8b77088974aff4f6c9e4bfd548ea4fb261e'
const hash = (x) => createHash('sha256').update(x).digest('hex')
const here = (name) => new URL(name, import.meta.url)
const read = (name) => readFileSync(resolve(root, name), 'utf8')
const original = (path) =>
  execFileSync('git', ['-C', root, 'show', base + ':' + path], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: {...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'file'}
  })
const asUrl = (src) =>
  'data:text/javascript;base64,' + Buffer.from(src).toString('base64')
const req = createRequire(resolve(root, 'packages/franc/index.js'))
const {fixtures} = await import(asUrl(original('test/fixtures.js')))
const lines = JSON.parse(readFileSync(here('everyday.json'), 'utf8'))
const input = {
  'Everyday English': lines.eng,
  'Everyday German with non-ASCII characters': lines.deu.filter((text) =>
    /[^\x00-\x7F]/.test(text)
  ),
  'Everyday Russian': lines.rus,
  'Full German, French and Spanish fixtures': [
    fixtures.deu_1996.fixture,
    fixtures.fra.fixture,
    fixtures.spa.fixture
  ]
}
const shared = 'packages/franc/index.js'
const files = [
  shared,
  'packages/franc/data.js',
  'packages/franc/expressions.js'
]
const snapshot = new Map(files.map((path) => [path, read(path)]))
const use = async (source) => {
  const urls = new Map([
    ['trigram-utils', pathToFileURL(req.resolve('trigram-utils')).href],
    ['./data.js', asUrl(source(files[1]))],
    ['./expressions.js', asUrl(source(files[2]))]
  ])
  const code = source(shared).replace(
    /(from\s+)(['"])([^'"]+)\2/g,
    (match, prefix, q, spec) =>
      urls.has(spec) ? prefix + JSON.stringify(urls.get(spec)) : match
  )
  return (await import(asUrl(code))).franc
}
const classifiers = [
  await use(original),
  await use((path) => snapshot.get(path))
]
const rows = []
for (const [label, texts] of Object.entries(input)) {
  const calls = texts.length === 3 ? 99 : 600
  const trial = (fn) => {
    const start = performance.now()
    let guard = 0
    for (let i = 0; i < calls; i++) guard += fn(texts[i % texts.length]).length
    const us = (1000 * (performance.now() - start)) / calls
    assert.equal(guard, 3 * calls)
    return us
  }
  classifiers.forEach(trial)
  const times = [[], []]
  for (let round = 0; round < 6; round++) {
    for (const i of round % 2 ? [1, 0] : [0, 1])
      times[i].push(trial(classifiers[i]))
  }
  const [a, b] = times.map((xs) => {
    xs.sort((x, y) => x - y)
    return (xs[2] + xs[3]) / 2
  })
  rows.push([
    label,
    texts.length,
    calls,
    a.toFixed(1),
    b.toFixed(1),
    (b / a).toFixed(2)
  ])
}
for (const path of files)
  assert.equal(
    hash(snapshot.get(path)),
    hash(read(path)),
    'Source changed during timing'
  )
console.log(
  [
    'group',
    'inputs',
    'calls per batch',
    'base us/call',
    'new us/call',
    'new/base'
  ].join('\t')
)
for (const row of rows) console.log(row.join('\t'))
