import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

import { callQwenOcr, configureQwenOcr, resolveQwenOcrConfig, validateQwenOcrKey } from '../lib/qwen-ocr.mjs'
import { configureRecognitionProvider } from '../lib/provider.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

test('Qwen OCR config defaults to qwen3.5-ocr and keeps a custom model', () => {
  configureQwenOcr({ qwenApiKey: 'sk-test-1234567890' })
  assert.equal(resolveQwenOcrConfig().baseUrl, 'https://dashscope.aliyuncs.com/compatible-mode/v1')
  assert.equal(resolveQwenOcrConfig().model, 'qwen3.5-ocr')
  configureQwenOcr({ qwenApiKey: '  sk-test-1234567890  ', qwenModel: 'qwen-vl-ocr', qwenBaseUrl: 'https://example.test/api/' })
  assert.equal(resolveQwenOcrConfig().apiKey, 'sk-test-1234567890')
  assert.equal(resolveQwenOcrConfig().model, 'qwen-vl-ocr')
  assert.equal(resolveQwenOcrConfig().baseUrl, 'https://example.test/api')
  configureQwenOcr({})
  assert.equal(resolveQwenOcrConfig(), null)
})

test('Qwen OCR sends the sample prompt and images to the compatible endpoint', async (t) => {
  let captured
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    captured = { method: req.method, url: req.url, authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({
      choices: [{ message: { content: '```json\n{"rotation":0,"code":"LQ123456","alternatives":[],"confidence":"high"}\n```' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  const result = await callQwenOcr(
    { apiKey: 'sk-test-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'qwen3.5-ocr' },
    [{ data: Buffer.from('image-bytes'), mediaType: 'image/jpeg' }],
    '只读管子上的手写编号',
    { maxTokens: 500 },
  )
  assert.equal(captured.method, 'POST')
  assert.equal(captured.url, '/chat/completions')
  assert.equal(captured.authorization, 'Bearer sk-test-1234567890')
  assert.equal(captured.body.model, 'qwen3.5-ocr')
  assert.equal(captured.body.thinking, undefined)
  assert.equal(captured.body.messages[0].content[0].image_url.url, `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`)
  assert.equal(captured.body.messages[0].content[1].text, '只读管子上的手写编号')
  assert.match(result.text, /LQ123456/)
  assert.equal(result.usage.inputTokens, 100)
})

test('Qwen OCR reports API errors without exposing the key', async (t) => {
  const server = http.createServer((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'Invalid API-key provided.' } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { port } = server.address()
  await assert.rejects(
    () => callQwenOcr({ apiKey: 'sk-secret-1234567890', baseUrl: `http://127.0.0.1:${port}`, model: 'qwen3.5-ocr' }, [{ data: Buffer.from('x'), mediaType: 'image/jpeg' }], 'prompt'),
    /Qwen OCR 调用失败（HTTP 401）：Invalid API-key provided/,
  )
})

test('a Qwen key with Chinese text is rejected before fetch', async () => {
  assert.match(validateQwenOcrKey(`${'s'.repeat(20)}让强制输入`), /只能包含英文字符/)
})

test('qwen provider uses the Qwen OCR target without a DSH model', async () => {
  configureRecognitionProvider({ provider: 'qwen' })
  configureQwenOcr({ qwenApiKey: 'sk-test-1234567890' })
  const target = await resolveVisionTarget()
  assert.equal(target.provider, 'qwen')
  assert.equal(target.model, 'qwen3.5-ocr')
  assert.equal(target.qwenOcr.apiKey, 'sk-test-1234567890')
})
