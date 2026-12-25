import test from 'node:test'
import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'

const source = await fsp.readFile(new URL('../client.js', import.meta.url), 'utf8')
const start = source.indexOf('    function cleanInputPath')
const end = source.indexOf('    const zh = {', start)
const helpers = new Function(`${source.slice(start, end)}; return { cleanInputPath, isZipPath, parentDirectory }`)()

test('quoted Windows ZIP paths keep their parent directory', () => {
  assert.equal(helpers.isZipPath('C:\\Users\\me\\OneDrive\\Desktop\\样本.zip'), true)
  assert.equal(helpers.parentDirectory('C:\\Users\\me\\OneDrive\\Desktop\\样本.zip'), 'C:\\Users\\me\\OneDrive\\Desktop')
  assert.equal(helpers.parentDirectory('"C:\\Users\\me\\Desktop\\a.zip"'), 'C:\\Users\\me\\Desktop')
  assert.equal(helpers.parentDirectory('C:\\a.zip'), 'C:\\')
})

test('ZIP path detection is case-insensitive and leaves folders alone', () => {
  assert.equal(helpers.isZipPath('C:/Users/me/Desktop/a.ZIP'), true)
  assert.equal(helpers.parentDirectory('C:/Users/me/Desktop/a.ZIP'), 'C:/Users/me/Desktop')
  assert.equal(helpers.isZipPath('C:\\Users\\me\\Desktop'), false)
  assert.equal(helpers.parentDirectory('/Users/me/Desktop/a.zip'), '/Users/me/Desktop')
})

test('the DSH client module parses', async () => {
  const client = await fsp.readFile(new URL('../client.js', import.meta.url), 'utf8')
  assert.doesNotThrow(() => new Function(client))
})
