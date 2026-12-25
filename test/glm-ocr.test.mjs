import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

import { callGlmOcr, configureGlmOcr, resolveGlmOcrConfig } from '../lib/glm-ocr.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

test('DSH plugin config keeps the selected model and defaults to GLM-4.6V-Flash', () => {
  configureGlmOcr({ apiKey: 'dsh-key', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-ocr' })
  assert.deepEqual(resolveGlmOcrConfig(), {
    apiKey: 'dsh-key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-ocr',
  })
  configureGlmOcr({ apiKey: 'dsh-key', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' })
  assert.equal(resolveGlmOcrConfig().model, 'glm-4.6v-flash')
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

test('resolveVisionTarget uses the DSH plugin API key', async () => {
  configureGlmOcr({ apiKey: 'dsh-key-1234567890' })
  const target = await resolveVisionTarget()
  assert.equal(target.provider, 'zhipu')
  assert.equal(target.model, 'glm-4.6v-flash')
  assert.equal(target.glmOcr.apiKey, 'dsh-key-1234567890')
})

test('resolveVisionTarget refuses to fall back without a DSH API key', async () => {
  configureGlmOcr({})
  await assert.rejects(() => resolveVisionTarget(), /GLM-OCR 还没有配置 API Key/)
})
