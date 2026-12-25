import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

import jpeg from '../lib/vendor/jpeg-js/index.js'

import { callGlmOcr, configureGlmOcr, resolveGlmOcrConfig } from '../lib/glm-ocr.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

test('DSH plugin config keeps the selected model and defaults to the hybrid flow', () => {
  configureGlmOcr({ apiKey: 'dsh-key', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-ocr' })
  assert.deepEqual(resolveGlmOcrConfig(), {
    apiKey: 'dsh-key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-ocr',
  })
  configureGlmOcr({ apiKey: 'dsh-key', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' })
  assert.equal(resolveGlmOcrConfig().model, 'hybrid')
  configureGlmOcr({ apiKey: '  trimmed-key  ', baseUrl: 'https://example.test/api/' })
  assert.equal(resolveGlmOcrConfig().apiKey, 'trimmed-key')
  assert.equal(resolveGlmOcrConfig().baseUrl, 'https://example.test/api')
  configureGlmOcr({})
  assert.equal(resolveGlmOcrConfig(), null)
})

test('GLM-OCR calls layout parsing and turns its Markdown into the answer contract', async (t) => {
  let captured
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    captured = {
      method: req.method,
      url: req.url,
      authorization: req.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({
      md_results: '# LQ123456\n\n标签文字',
      usage: { prompt_tokens: 1200, completion_tokens: 20, total_tokens: 1220, prompt_tokens_details: { cached_tokens: 100 } },
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const result = await callGlmOcr(
    { apiKey: 'test-key-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'glm-ocr' },
    [{ data: Buffer.from('image-bytes'), mediaType: 'image/jpeg', name: 'label.jpg' }],
    '识别标签并只返回 JSON',
    { maxTokens: 321 },
  )
  assert.equal(captured.method, 'POST')
  assert.equal(captured.url, '/layout_parsing')
  assert.equal(captured.authorization, 'Bearer test-key-1234567890')
  assert.equal(captured.body.model, 'glm-ocr')
  assert.equal(captured.body.file, `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`)
  assert.equal(captured.body.messages, undefined)
  const answer = JSON.parse(result.text)
  assert.equal(answer.code, 'LQ123456')
  assert.equal(answer.rotation, 0)
  assert.equal(answer.raw, '# LQ123456\n\n标签文字')
  assert.equal(result.usage.inputTokens, 1200)
  assert.equal(result.usage.outputTokens, 20)
  assert.equal(result.usage.cacheReadTokens, 100)
})

test('GLM-4.6V chat mode sends the targeted prompt and disables thinking', async (t) => {
  let captured
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    captured = { url: req.url, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({
      choices: [{ message: { content: '```json\n{"rotation":0,"code":"01201004466","alternatives":[],"confidence":"high"}\n```' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const result = await callGlmOcr(
    { apiKey: 'test-key-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'glm-4.6v-flash' },
    [{ data: Buffer.from('image-bytes'), mediaType: 'image/jpeg' }],
    '只读管子上的手写编号',
    { maxTokens: 500 },
  )
  assert.equal(captured.url, '/chat/completions')
  assert.equal(captured.body.model, 'glm-4.6v-flash')
  assert.deepEqual(captured.body.thinking, { type: 'disabled' })
  assert.equal(captured.body.messages[0].content[0].image_url.url, `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`)
  assert.equal(captured.body.messages[0].content[1].text, '只读管子上的手写编号')
  assert.match(result.text, /01201004466/)
  assert.equal(result.usage.inputTokens, 100)
})

test('hybrid mode locates the label with 4.6V then reads the crop with GLM-OCR', async (t) => {
  const requests = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    requests.push({ url: req.url, body })
    res.writeHead(200, { 'content-type': 'application/json' })
    if (req.url === '/chat/completions') {
      res.end(JSON.stringify({
        choices: [{ message: { content: '```json\n{"rotation":0,"bbox":[100,100,500,300],"code":"01201004466","alternatives":[],"confidence":"high"}\n```' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
      }))
      return
    }
    res.end(JSON.stringify({ md_results: '01201004466', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const images = [0, 90, 180, 270].map(rotation => {
    const pixels = { width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(100 + rotation / 10) }
    return { rotation, data: jpeg.encode(pixels, 92).data, mediaType: 'image/jpeg' }
  })
  const result = await callGlmOcr(
    { apiKey: 'test-key-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'hybrid' },
    images,
    '只读管子手写编号',
    { maxTokens: 500, retryDelayMs: 0 },
  )
  assert.equal(requests.length, 6)
  assert.equal(requests[0].url, '/chat/completions')
  assert.equal(requests[0].body.model, 'glm-4.6v-flash')
  assert.deepEqual(requests[0].body.thinking, { type: 'disabled' })
  for (const index of [1, 2, 3, 4, 5]) {
    assert.equal(requests[index].url, '/layout_parsing')
    assert.equal(requests[index].body.model, 'glm-ocr')
    assert.match(requests[index].body.file, /^data:image\/jpeg;base64,/)
  }
  const answer = JSON.parse(result.text)
  assert.equal(answer.code, '01201004466')
  assert.equal(answer.rotation, 0)
  assert.equal(answer.confidence, 'high')
  assert.equal(result.usage.totalTokens, 195)
})

test('hybrid mode falls back to four-view GLM-OCR when the free flash is rate-limited', async (t) => {
  const urls = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    urls.push(req.url)
    res.writeHead(req.url === '/chat/completions' ? 429 : 200, { 'content-type': 'application/json' })
    if (req.url === '/chat/completions') {
      res.end(JSON.stringify({ error: { message: '该模型当前访问量过大，请您稍后再试' } }))
      return
    }
    res.end(JSON.stringify({ md_results: 'LQ1989126', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const images = [0, 90, 180, 270].map(rotation => {
    const pixels = { width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(210 + rotation / 10) }
    return { rotation, data: jpeg.encode(pixels, 92).data, mediaType: 'image/jpeg' }
  })
  const result = await callGlmOcr(
    { apiKey: 'test-key-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'hybrid' },
    images,
    '只读管子手写编号',
    { retryDelayMs: 0 },
  )
  assert.deepEqual(urls, [
    '/chat/completions', '/chat/completions', '/chat/completions',
    '/layout_parsing', '/layout_parsing', '/layout_parsing', '/layout_parsing',
  ])
  assert.equal(JSON.parse(result.text).code, 'LQ1989126')
})

test('GLM-OCR reports API errors without exposing the key', async (t) => {
  const server = http.createServer((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'invalid api key' } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  await assert.rejects(
    () => callGlmOcr({ apiKey: 'secret-key-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'glm-ocr' }, [{ data: Buffer.from('x'), mediaType: 'image/png' }], 'prompt'),
    /GLM-OCR 调用失败（HTTP 401）：invalid api key/,
  )
})

test('a pasted API key with Chinese text is rejected before fetch', async () => {
  const apiKey = `${'a'.repeat(51)}让强制输入这个模型的`
  await assert.rejects(
    () => callGlmOcr({ apiKey, baseUrl: 'http://127.0.0.1:1', model: 'glm-ocr' }, [{ data: Buffer.from('x'), mediaType: 'image/jpeg' }], 'prompt'),
    /只能包含英文字符/,
  )
})

test('resolveVisionTarget uses the DSH plugin API key in zhipu mode', async () => {
  configureGlmOcr({ provider: 'zhipu', apiKey: 'dsh-key-1234567890' })
  const target = await resolveVisionTarget()
  assert.equal(target.provider, 'zhipu')
  assert.equal(target.model, 'hybrid')
  assert.equal(target.glmOcr.apiKey, 'dsh-key-1234567890')
})

test('resolveVisionTarget refuses zhipu mode without an API key', async () => {
  configureGlmOcr({ provider: 'zhipu' })
  await assert.rejects(() => resolveVisionTarget(), /GLM-OCR 还没有配置 API Key/)
})

test('default dsh mode uses the current session multimodal model', async () => {
  configureGlmOcr({ provider: 'dsh' })
  const ctx = {
    llm: {
      resolveModelInfo: async () => ({
        inputModalities: ['text', 'image'],
        reasoning: { efforts: [{ id: 'low' }] },
      }),
    },
  }
  const agent = { model: { current: () => ({ provider: 'deepseek', model: 'deepseek-vl' }) } }
  const target = await resolveVisionTarget(ctx, agent)
  assert.deepEqual(target, {
    provider: 'deepseek',
    model: 'deepseek-vl',
    reasoningEffort: 'low',
    inputModalities: ['text', 'image'],
  })
})
