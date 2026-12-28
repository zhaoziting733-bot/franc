// Optional corpus overlap check. Does not import or run either classifier.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const root = resolve(
  process.env.FRANC_ROOT || fileURLToPath(new URL('../franc/', import.meta.url))
)
const req = createRequire(resolve(root, 'package.json'))
const dep = (name) => pathToFileURL(req.resolve(name))
const {fromHtml} = await import(dep('hast-util-from-html'))
const {toString} = await import(dep('hast-util-to-string'))
const directory = new URL('./declaration/', dep('udhr'))
const files = readdirSync(directory)
  .filter((f) => f.endsWith('.html'))
  .sort()
assert(files.length > 0)
const daily = readFileSync(new URL('./everyday.json', import.meta.url))
assert.equal(
  createHash('sha256').update(daily).digest('hex'),
  'b640b1cc11b1a68d70195dd4dfa88f669398484d9dfc5de70bb966c68247d316'
)
const normalize = (s) =>
  s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}]+/gu, ' ')
    .trim()
const prompts = Object.values(JSON.parse(daily)).flat().map(normalize)
assert.equal(new Set(prompts).size, 100)
const overlaps = []
for (const file of files) {
  const html = readFileSync(new URL(file, directory), 'utf8')
  const body = ' ' + normalize(toString(fromHtml(html))) + ' '
  for (const prompt of prompts)
    if (body.includes(' ' + prompt + ' ')) overlaps.push([file, prompt])
}
console.log('Normalized everyday sentences:', prompts.length)
console.log('UDHR HTML files checked:', files.length)
console.log('Whole-sentence matches:', overlaps.length)
assert.deepEqual(overlaps, [])
