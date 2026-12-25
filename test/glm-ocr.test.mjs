import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

import { callGlmOcr, configureGlmOcr, resolveGlmOcrConfig } from '../lib/glm-ocr.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

test('DSH plugin config sets the API key and always uses glm-ocr', () => {
  configureGlmOcr({ apiKey: 'dsh-key', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'ignored-model' })
  assert.deepEqual(resolveGlmOcrConfig(), {
    apiKey: 'dsh-key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-ocr',
  })
  configureGlmOcr({ apiKey: '  trimmed-key  ', baseUrl: 'https://example.test/api/' })
  assert.equal(resolveGlmOcrConfig().apiKey, 'trimmed-key')
  assert.equal(resolveGlmOcrConfig().baseUrl, 'https://example.test/api')
  configureGlmOcr({})
  assert.equal(resolveGlmOcrConfig(), null)
})

test('GLM-OCR sends image data, model, prompt, and maps the chat usage', async (t) => {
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
      choices: [{ message: { content: '{"rotation":0,"code":"LQ123456","alternatives":[],"confidence":"high"}' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1200, completion_tokens: 20, total_tokens: 1220, prompt_tokens_details: { cached_tokens: 100 } },
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const result = await callGlmOcr(
    { apiKey: 'test-key', baseUrl: `http://127.0.0.1:${port}`, model: 'glm-ocr' },
    [{ data: Buffer.from('image-bytes'), mediaType: 'image/jpeg', name: 'label.jpg' }],
    '识别标签并只返回 JSON',
    { maxTokens: 321 },
  )
  assert.equal(captured.method, 'POST')
  assert.equal(captured.url, '/chat/completions')
  assert.equal(captured.authorization, 'Bearer test-key')
  assert.equal(captured.body.model, 'glm-ocr')
  assert.equal(captured.body.temperature, 0)
  assert.equal(captured.body.max_tokens, 321)
  assert.equal(captured.body.stream, false)
  assert.equal(captured.body.messages[0].content[0].type, 'image_url')
  assert.equal(captured.body.messages[0].content[0].image_url.url, `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`)
  assert.equal(captured.body.messages[0].content[1].text, '识别标签并只返回 JSON')
  assert.match(result.text, /LQ123456/)
  assert.equal(result.usage.inputTokens, 1200)
  assert.equal(result.usage.outputTokens, 20)
  assert.equal(result.usage.cacheReadTokens, 100)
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
    () => callGlmOcr({ apiKey: 'secret-key', baseUrl: `http://127.0.0.1:${port}`, model: 'glm-ocr' }, [{ data: Buffer.from('x'), mediaType: 'image/png' }], 'prompt'),
    /GLM-OCR 调用失败（HTTP 401）：invalid api key/,
  )
})

test('resolveVisionTarget uses the DSH plugin API key', async () => {
  configureGlmOcr({ apiKey: 'dsh-key' })
  const target = await resolveVisionTarget()
  assert.equal(target.provider, 'zhipu')
  assert.equal(target.model, 'glm-ocr')
  assert.equal(target.glmOcr.apiKey, 'dsh-key')
})

test('resolveVisionTarget refuses to fall back without a DSH API key', async () => {
  configureGlmOcr({})
  await assert.rejects(() => resolveVisionTarget(), /GLM-OCR 还没有配置 API Key/)
})
