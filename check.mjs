import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const root = resolve(
  process.env.FRANC_ROOT || fileURLToPath(new URL('../franc/', import.meta.url))
)
const base = '398af8b77088974aff4f6c9e4bfd548ea4fb261e'
const mode = process.argv[2] || 'compare'
assert(['baseline', 'compare'].includes(mode), 'Use baseline or compare')
const pkgs = ['franc-min', 'franc', 'franc-all']
const groups = ['20', '40', '80', 'short', 'full', 'everyday']
const here = (name) => new URL(name, import.meta.url)
const digest = (text) => createHash('sha256').update(text).digest('hex')
const old = (path) =>
  execFileSync('git', ['-C', root, 'show', base + ':' + path], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: {...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'file'}
  })
const now = (path) => readFileSync(resolve(root, path), 'utf8')
const asUrl = (source) =>
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
const requireFromRepo = createRequire(resolve(root, 'packages/franc/index.js'))
const trigramUtils = pathToFileURL(
  requireFromRepo.resolve('trigram-utils')
).href
const sourceFile = 'packages/franc/index.js'
const original = old(sourceFile)
const candidate = mode === 'compare' ? now(sourceFile) : undefined
const everydayText = readFileSync(here('everyday.json'), 'utf8')
const everydayHash =
  'b640b1cc11b1a68d70195dd4dfa88f669398484d9dfc5de70bb966c68247d316'
assert.equal(digest(everydayText), everydayHash)
const everyday = JSON.parse(everydayText)
const {fixtures} = await import(asUrl(old('test/fixtures.js')))
assert.equal(Object.keys(fixtures).length, 186)
const direct = {
  cmn: 'Han',
  ben: 'Bengali',
  jpn: 'Japanese',
  jav: 'Javanese',
  kor: 'Hangul',
  tel: 'Telugu',
  tam: 'Tamil',
  guj: 'Gujarati',
  kan: 'Kannada',
  mal: 'Malayalam',
  pan: 'Gurmukhi',
  tha: 'Thai',
  sin: 'Sinhala',
  ell: 'Greek',
  khm: 'Khmer',
  hye: 'Armenian',
  sat: 'Ol Chiki',
  kat: 'Georgian',
  lao: 'Lao',
  zgh: 'Tifinagh',
  iii: 'Yi',
  aii: 'Syriac',
  amh: 'Ethiopic',
  mya: 'Myanmar',
  bod: 'Tibetan'
}
const bands = [
  [20, 40, 80],
  [40, 80, 20],
  [80, 20, 40]
]
const samples = []
for (const [key, {iso6393: lang, fixture: text}] of Object.entries(fixtures)) {
  const chars = Array.from(text)
  samples.push({key, lang, text, set: 'full', slot: 'full', offset: 0})
  if (chars.length < 420) continue
  let end = 0
  for (const [i, offset] of [
    0,
    Math.floor((chars.length - 140) / 2),
    chars.length - 140
  ].entries()) {
    assert(end <= offset)
    end = offset
    for (const width of bands[i]) {
      const chunk = chars.slice(end, end + width)
      assert.equal(chunk.length, width)
      samples.push({
        key,
        lang,
        set: String(width),
        slot: ['start', 'middle', 'end'][i],
        offset: end,
        text: chunk.join('')
      })
      end += width
    }
  }
  assert.equal(end, chars.length)
}
const distinct = new Set()
for (const [key, lines] of Object.entries(everyday)) {
  assert.equal(lines.length, 10)
  for (const [i, text] of lines.entries()) {
    assert(text.length >= 10)
    assert(!Object.values(fixtures).some((f) => f.fixture.includes(text)))
    distinct.add(text)
    samples.push({
      key,
      lang: key.split('_')[0],
      text,
      set: 'everyday',
      slot: String(i + 1),
      offset: 0
    })
  }
}
assert.equal(distinct.size, 100)
function scriptFor(text, expressions) {
  let best = 0,
    script
  for (const [key, re] of Object.entries(expressions)) {
    const hits = text.match(re)?.length || 0
    if (hits > best) {
      best = hits
      script = key
    }
  }
  assert(script)
  return script
}
async function classifier(code, dataUrl, expressionsUrl) {
  // The build copies the same entry point to each package. Bind its imports
  // in memory, to avoid generating or changing files in the checkout.
  const refs = new Map([
    ['./data.js', dataUrl],
    ['./expressions.js', expressionsUrl],
    ['trigram-utils', trigramUtils]
  ])
  const linked = code.replace(
    /(from\s+)(['"])([^'"]+)\2/g,
    (match, prefix, q, spec) => {
      if (!refs.has(spec)) return match
      const location = refs.get(spec)
      refs.delete(spec)
      return prefix + JSON.stringify(location)
    }
  )
  assert.equal(refs.size, 0, 'Entry-point imports changed')
  return (await import(asUrl(linked))).franc
}
const results = []
const snapshots = new Map()
for (const pkg of pkgs) {
  const urls = [],
    revised = []
  for (const path of ['data.js', 'expressions.js']) {
    const name = 'packages/' + pkg + '/' + path
    const contents = old(name)
    urls.push(asUrl(contents))
    if (candidate) {
      const next = now(name)
      revised.push(asUrl(next))
      snapshots.set(name, digest(next))
    }
  }
  const {data} = await import(urls[0])
  const {expressions} = await import(urls[1])
  if (candidate) {
    const next = await import(revised[0])
    // Generators may use two equivalent spellings for a Latin-1 escape.
    const patterns = (list) =>
      Object.entries(list).map(([key, re]) => [
        key,
        re.source.replace(/\\x([0-9a-f]{2})/gi, '\\u00$1'),
        re.flags
      ])
    assert.deepEqual(
      patterns((await import(revised[1])).expressions),
      patterns(expressions),
      pkg + ' script routing changed'
    )
    // JSON serialization also checks key order, which affects tie breaking.
    assert.equal(
      digest(JSON.stringify(next.data)),
      digest(JSON.stringify(data)),
      pkg + ' existing ordered trigrams changed'
    )
  }
  const supported = new Set([
    ...Object.values(data).flatMap(Object.keys),
    ...Object.keys(expressions).filter((k) => !(k in data))
  ])
  const baseline = await classifier(original, ...urls)
  const patched = candidate ? await classifier(candidate, ...revised) : null
  const labels = new Map()
  for (const sample of samples) {
    const {key, lang, set, slot, offset, text} = sample
    if (!supported.has(lang)) continue
    const labelKey = (set === 'everyday' ? 'everyday:' : 'fixture:') + key
    if (!labels.has(labelKey)) {
      const route = scriptFor(text, expressions)
      assert(
        route === lang || Object.hasOwn(data[route] || {}, lang),
        'No model for ' + pkg + ' ' + key + ' ' + route
      )
      const script = direct[route] ?? route
      if (set === 'everyday') assert(['Cyrillic', 'Latin'].includes(script))
      labels.set(labelKey, script)
    }
    const script = labels.get(labelKey)
    const before = baseline(text)
    const after = patched?.(text)
    results.push({
      pkg,
      set,
      key,
      lang,
      script,
      slot,
      offset,
      length: Array.from(text).length,
      before,
      after
    })
  }
}
function tabulate(rows, columns) {
  return (
    [columns, ...rows.map((r) => columns.map((c) => r[c]))]
      .map((r) => r.join('\t'))
      .join('\n') + '\n'
  )
}
const fields = [
  'pkg',
  'set',
  'key',
  'lang',
  'script',
  'slot',
  'offset',
  'length',
  'before'
]
assert.equal(results.length, 4741)
const baselineTsv = tabulate(results, fields)
assert.equal(
  digest(baselineTsv),
  'b59d7c948fd01998341dfcf94577b3447606936fb107582b2d6fc75ee437b807',
  'Unexpected predictions on original sources'
)
if (candidate) {
  snapshots.set(sourceFile, digest(candidate))
  for (const [name, hash] of snapshots)
    assert.equal(digest(now(name)), hash, 'File changed while scoring ' + name)
}
if (mode === 'baseline') writeFileSync(here('baseline.tsv'), baselineTsv)
else {
  assert.equal(
    digest(readFileSync(here('baseline.tsv'))),
    digest(baselineTsv),
    'Baseline predictions or sample selection changed'
  )
  writeFileSync(
    here('predictions.tsv'),
    tabulate(results, [...fields, 'after'])
  )
}
function metric(rows) {
  const before = rows.filter((r) => r.before === r.lang).length
  const after = rows.filter((r) => r.after === r.lang).length
  const gained = rows.filter(
    (r) => r.before !== r.lang && r.after === r.lang
  ).length
  const lost = rows.filter(
    (r) => r.before === r.lang && r.after !== r.lang
  ).length
  assert.equal(after - before, gained - lost)
  const rate = (n) => ((100 * n) / rows.length).toFixed(2) + '%'
  return [
    rows.length,
    before,
    rate(before),
    ...(candidate ? [after, rate(after), gained, lost, after - before] : [])
  ]
}
const bucket = (r, set) =>
  set === 'short' ? ['20', '40', '80'].includes(r.set) : r.set === set
for (const pkg of pkgs) {
  const rows = results.filter((r) => r.pkg === pkg)
  for (const set of groups) {
    const selection = rows.filter((r) => bucket(r, set))
    console.log([pkg, set, ...metric(selection)].join('\t'))
  }
}
console.log(
  'Entry source hashes',
  digest(original),
  candidate ? digest(candidate) : ''
)
console.log('Baseline predictions', digest(baselineTsv))

if (candidate) {
  const lines = [
    '# Top-1 results for franc #83',
    '',
    'Each count is an exact ISO 639-3 match with the expected language. Gains are errors corrected. Losses are correct predictions turned into errors. Cases where both versions give different wrong answers affect neither count.',
    '',
    '## All samples by package',
    '',
    'The short row combines all three window lengths. Full fixtures and everyday sentences are separate.',
    ''
  ]
  const tsv = []
  function table(title, dimension, entries) {
    if (title) lines.push('## ' + title, '')
    lines.push(
      '| Package | ' +
        dimension +
        ' | Cases | Base hits | Base | New hits | New | Gains | Losses | Net |',
      '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|'
    )
    for (const [label, rows] of entries) {
      for (const pkg of pkgs) {
        const selection = rows.filter((r) => r.pkg === pkg)
        if (!selection.length) continue
        const m = metric(selection)
        lines.push('| ' + [pkg, label, ...m].join(' | ') + ' |')
        tsv.push([title || 'All samples', pkg, label, ...m])
      }
    }
    lines.push('')
  }
  const select = (set) => results.filter((r) => bucket(r, set))
  const groupBy = (rows, field) =>
    [...new Set(rows.map((r) => r[field]))]
      .sort()
      .map((key) => [key, rows.filter((r) => r[field] === key)])
  table(
    '',
    'Sample',
    groups.map((g) => [g, select(g)])
  )
  table(
    'Everyday sentences by language and script',
    'Key',
    groupBy(select('everyday'), 'key')
  )
  table(
    'Everyday sentences by writing system',
    'Writing system',
    groupBy(select('everyday'), 'script')
  )
  table(
    'Nonoverlapping fixture windows by writing system',
    'Writing system',
    groupBy(select('short'), 'script')
  )
  table(
    'Full fixtures by writing system',
    'Writing system',
    groupBy(select('full'), 'script')
  )
  const changed = results.filter((r) => r.before !== r.after)
  const gains = changed.filter((r) => r.after === r.lang)
  const losses = changed.filter((r) => r.before === r.lang)
  const format = (r) =>
    [r.pkg, r.set, r.key, r.slot].join('/') +
    ' (expected ' +
    r.lang +
    ', ' +
    r.before +
    ' → ' +
    r.after +
    ')'
  lines.push(
    '## Individual predictions',
    '',
    'See [the paired predictions](predictions.tsv) for every case and [the changed predictions](changes.tsv) for gains, losses and changed misses. [The raw summary](summary.tsv) includes each window size by writing system.',
    '',
    '### Full-fixture changes',
    ''
  )
  const full = changed.filter((r) => r.set === 'full')
  if (!full.length) lines.push('No full-fixture prediction changed.')
  for (const row of full) lines.push('- ' + format(row))
  lines.push('', '### Everyday losses', '')
  const dailyLoss = losses.filter((r) => r.set === 'everyday')
  if (!dailyLoss.length)
    lines.push('No previously correct everyday sentence became incorrect.')
  for (const row of dailyLoss) lines.push('- ' + format(row))
  lines.push(
    '',
    '## Reproduction metadata',
    '',
    '- Baseline commit ' + base,
    '- Original entry SHA-256 ' + digest(original),
    '- Candidate entry SHA-256 ' + digest(candidate),
    '- Everyday file SHA-256 ' + everydayHash,
    '- Baseline TSV SHA-256 ' + digest(baselineTsv),
    ''
  )
  for (const pkg of pkgs)
    lines.push(
      '- ' +
        pkg +
        ' candidate data.js SHA-256 ' +
        snapshots.get('packages/' + pkg + '/data.js')
    )
  lines.push(
    '',
    'Read [the method and limitations](README.md) before interpreting the scores. The built-in fixtures and the trigram models share source material. The everyday sentences are a small synthetic check.',
    ''
  )
  writeFileSync(here('results.md'), lines.join('\n'))
  const deltas = changed.map((r) => ({
    ...r,
    outcome:
      r.after === r.lang
        ? 'gain'
        : r.before === r.lang
          ? 'loss'
          : 'changed miss'
  }))
  assert.equal(deltas.filter((r) => r.outcome === 'gain').length, gains.length)
  writeFileSync(
    here('changes.tsv'),
    tabulate(deltas, [...fields, 'after', 'outcome'])
  )
  for (const width of ['20', '40', '80']) {
    for (const [script, rows] of groupBy(select(width), 'script')) {
      for (const pkg of pkgs) {
        const selection = rows.filter((r) => r.pkg === pkg)
        if (selection.length)
          tsv.push([width + ' code points', pkg, script, ...metric(selection)])
      }
    }
  }
  const header = [
    'scope',
    'package',
    'group',
    'count',
    'base hits',
    'base rate',
    'candidate hits',
    'candidate rate',
    'gains',
    'losses',
    'net hits'
  ]
  writeFileSync(
    here('summary.tsv'),
    [header, ...tsv].map((row) => row.join('\t')).join('\n') + '\n'
  )
}
