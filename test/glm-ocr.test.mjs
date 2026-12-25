import test from 'node:test'
import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'

import { callGlmOcr, resolveGlmOcrConfig } from '../lib/glm-ocr.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

const ENV_KEYS = ['ZHIPUAI_API_KEY', 'ZHIPU_API_KEY', 'GLM_OCR_API_KEY', 'GLM_OCR_CONFIG', 'GLM_OCR_BASE_URL']

function clearGlmEnv() {
  for (const key of ENV_KEYS) delete process.env[key]
}

async function withEnv(values, fn) {
  const previous = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]))
  clearGlmEnv()
  Object.assign(process.env, values)
  try {
    return await fn()
  } finally {
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  }
}

test('GLM-OCR config accepts a BOM JSON file and always uses glm-ocr', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'glm-ocr-config-'))
  t.after(() => fsp.rm(root, { recursive: true, force: true }))
  const configPath = path.join(root, 'glm-ocr.json')
  await fsp.writeFile(configPath, '\uFEFF{"apiKey":"file-key","model":"custom-ocr"}', 'utf8')
  const config = await withEnv({ GLM_OCR_CONFIG: configPath }, () => resolveGlmOcrConfig())
  assert.deepEqual(config, {
    apiKey: 'file-key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-ocr',
  })
})

test('GLM-OCR environment key takes precedence over the config file', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'glm-ocr-config-'))
  t.after(() => fsp.rm(root, { recursive: true, force: true }))
  const configPath = path.join(root, 'glm-ocr.json')
  await fsp.writeFile(configPath, JSON.stringify({ apiKey: 'file-key', baseUrl: 'https://example.test/api' }), 'utf8')
  const config = await withEnv({ GLM_OCR_CONFIG: configPath, ZHIPUAI_API_KEY: 'env-key' }, () => resolveGlmOcrConfig())
  assert.equal(config.apiKey, 'env-key')
  assert.equal(config.baseUrl, 'https://example.test/api')
  assert.equal(config.model, 'glm-ocr')
})

test('GLM-OCR config returns null without a key and rejects malformed JSON', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'glm-ocr-config-'))
  t.after(() => fsp.rm(root, { recursive: true, force: true }))
  const emptyPath = path.join(root, 'empty.json')
  await fsp.writeFile(emptyPath, JSON.stringify({ apiKey: '' }), 'utf8')
  assert.equal(await withEnv({ GLM_OCR_CONFIG: emptyPath }, () => resolveGlmOcrConfig()), null)
  const badPath = path.join(root, 'bad.json')
  await fsp.writeFile(badPath, '{', 'utf8')
  await assert.rejects(() => withEnv({ GLM_OCR_CONFIG: badPath }, () => resolveGlmOcrConfig()), /不是有效 JSON/)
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

test('resolveVisionTarget uses GLM-OCR without asking for a DSH model', async () => {
  await withEnv({ ZHIPUAI_API_KEY: 'test-key', GLM_OCR_CONFIG: path.join(os.tmpdir(), 'does-not-exist-glm-ocr.json') }, async () => {
    const target = await resolveVisionTarget(undefined, undefined, undefined)
    assert.equal(target.provider, 'zhipu')
    assert.equal(target.model, 'glm-ocr')
    assert.ok(target.glmOcr)
  })
})

test('resolveVisionTarget refuses to fall back to a DSH model without a GLM key', async () => {
  await withEnv({ GLM_OCR_CONFIG: path.join(os.tmpdir(), 'does-not-exist-glm-ocr.json') }, async () => {
    await assert.rejects(() => resolveVisionTarget(undefined, undefined, undefined), /GLM-OCR 还没有配置 API Key/)
  })
})
