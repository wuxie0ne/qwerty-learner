import { originalOffset, splitDocument } from './split.ts'
import assert from 'node:assert/strict'
import test from 'node:test'

test('preserves exact headings, blank lines, punctuation and paragraph boundaries', () => {
  const source = '# First\r\n\r\nOne — two.\r\nNext line.\r\n \r\nThree.\n## Second\n\nFour.\n\n'
  const fragments = splitDocument(source)
  assert.deepEqual(fragments.map((f) => f.title), ['First', 'Three.', 'Second'])
  assert.equal(fragments.map(({ start, end }) => source.slice(start, end)).join(''), source)
})

test('no phantom paragraphs at the edges', () => {
  assert.deepEqual(splitDocument('\r\n  \n'), [])
  assert.deepEqual(splitDocument('\n\nHi.\n\n'), [{ start: 0, end: 7, title: 'Hi.' }])
})

test('textarea positions refer to normalized newlines, file offsets do not', () => {
  const source = 'One.\r\nTwo.\nThree.\r\nFour.'
  const offset = source.replaceAll('\r\n', '\n').indexOf('Four')
  assert.equal(source.slice(originalOffset(source, offset)), 'Four.')
})
