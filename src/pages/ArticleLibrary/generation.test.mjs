import { defaults, endpoint, generate, parseArticle, parseSettings } from './generation.ts'
import assert from 'node:assert/strict'
import test from 'node:test'

const article = { title: '练习', lines: [{ en: 'Hello!', zh: '你好！' }] }

test('only HTTPS or HTTP localhost, no embedded credentials', () => {
  assert.equal(endpoint('http://localhost:8000/v1/'), 'http://localhost:8000/v1/chat/completions')
  for (const url of [
    'http://example.org',
    'http://localhost.example.org',
    'ftp://localhost',
    'https://user:pass@example.org',
    'https://example.org/?token=a',
    '',
  ]) {
    assert.throws(() => endpoint(url))
  }
})

test('local settings discard unknown fields and keep preset edits', () => {
  const preset = { ...defaults.presets[0], prompt: 'short' }
  const parsed = parseSettings(JSON.stringify({ ...defaults, apiKey: 'fake', presets: [{ ...preset, key: 'fake' }] }))
  assert.deepEqual(parsed, { ...defaults, presets: [preset] })
  assert.throws(() => parseSettings('{}'))
})

test('accept fenced JSON and reject incomplete bilingual lines', () => {
  assert.deepEqual(parseArticle('```json\n' + JSON.stringify(article) + '\n```'), article)
  for (const lines of [[], [null], [{ en: 'hello', zh: ' ' }], [{ en: 2, zh: '二' }]]) {
    assert.throws(() => parseArticle(JSON.stringify({ title: 'test', lines })))
  }
})

test('direct request includes mode and background, key only in header', async (t) => {
  const signal = new AbortController().signal
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(article) } }] }),
  )
  for (const preset of defaults.presets) {
    const result = await generate({ ...defaults, background: 'A2' }, preset, 'example', 'fake-secret', signal)
    assert.deepEqual(result, article)
    const [url, options] = mock.mock.calls.at(-1).arguments
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.deepEqual(JSON.parse(options.body).response_format, { type: 'json_object' })
    assert.equal(options.headers.Authorization, 'Bearer fake-secret')
    assert.equal(options.redirect, 'error')
    assert.equal(options.signal, signal)
    assert.ok(!options.body.includes('fake-secret'))
    const { messages } = JSON.parse(options.body)
    assert.ok(messages[0].content.includes(preset.mode))
    assert.deepEqual(JSON.parse(messages[1].content), { background: 'A2', task: preset.prompt, source: 'example' })
  }
})

test('other compatible endpoints do not require JSON mode', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(article) } }] }),
  )
  await generate({ ...defaults, baseUrl: 'http://localhost:8000/v1' }, defaults.presets[0], 'example', '', new AbortController().signal)
  const [url, options] = mock.mock.calls[0].arguments
  assert.equal(url, 'http://localhost:8000/v1/chat/completions')
  assert.equal('response_format' in JSON.parse(options.body), false)
})

test('HTTP errors do not echo response body; abort stops generation', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('sensitive', { status: 401 }))
  const controller = new AbortController()
  const run = () => generate(defaults, defaults.presets[0], 'source', '', controller.signal)
  await assert.rejects(run, (e) => e.message.includes('401') && !e.message.includes('sensitive'))
  mock.mock.mockImplementation(async (_, options) => options.signal.throwIfAborted())
  controller.abort()
  await assert.rejects(run, /已取消/)
})
