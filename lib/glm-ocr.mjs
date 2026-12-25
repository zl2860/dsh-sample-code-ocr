/**
 * Direct Zhipu GLM-OCR engine.
 *
 * Label crops are sent to Zhipu's OpenAI-compatible Chat Completions endpoint
 * with the plugin's JSON answer contract. GLM-OCR is the only recognition
 * engine; the API key is never written to the CSV or plugin logs.
 */

export const GLM_OCR_DEFAULT_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4'
export const GLM_OCR_DEFAULT_MODEL = 'glm-ocr'

function nonEmpty(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

let runtimeConfig = null

/**
 * Read the GLM-OCR configuration from the DSH plugin settings. The API key is
 * entered in DSH's plugin configuration page, not in a separate JSON file.
 */
export function configureGlmOcr(config) {
  const apiKey = nonEmpty(config?.apiKey)
  if (!apiKey) {
    runtimeConfig = null
    return
  }
  const baseUrl = nonEmpty(config?.baseUrl) || GLM_OCR_DEFAULT_BASE_URL
  runtimeConfig = {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    model: GLM_OCR_DEFAULT_MODEL,
  }
}

export function resolveGlmOcrConfig() {
  return runtimeConfig
}

function numberOrUndefined(value) {
  return Number.isFinite(value) ? value : undefined
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const inputTokens = numberOrUndefined(usage.prompt_tokens)
  const outputTokens = numberOrUndefined(usage.completion_tokens)
  const totalTokens = numberOrUndefined(usage.total_tokens)
  const cachedTokens = numberOrUndefined(usage.prompt_tokens_details?.cached_tokens)
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) return null
  return {
    inputTokens: inputTokens ?? 0,
    outputTokens: outputTokens ?? 0,
    totalTokens: totalTokens ?? (inputTokens ?? 0) + (outputTokens ?? 0),
    cacheReadTokens: cachedTokens ?? 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
  }
}

function imageContentUrl(image) {
  const data = Buffer.isBuffer(image.data)
    ? image.data
    : Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)
  return `data:${image.mediaType || 'image/jpeg'};base64,${data.toString('base64')}`
}

/**
 * Call GLM-OCR's OpenAI-compatible Chat Completions endpoint. Images are sent
 * before the text prompt, matching Zhipu's vision example. The response is
 * the same JSON answer contract the plugin expects from the model.
 */
export async function callGlmOcr(config, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  if (!config?.apiKey) throw new Error('GLM-OCR 还没有配置 API Key')
  const content = images.map(image => ({
    type: 'image_url',
    image_url: { url: imageContentUrl(image) },
  }))
  content.push({ type: 'text', text: prompt })

  let response
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content }],
        temperature: 0,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(`智谱 GLM-OCR 请求失败：${error.message || '网络错误'}`)
  }

  const raw = await response.text()
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    payload = undefined
  }
  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || raw.slice(0, 500) || '未知错误'
    throw new Error(`智谱 GLM-OCR 调用失败（HTTP ${response.status}）：${message}`)
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('智谱 GLM-OCR 返回的不是有效 JSON')
  }
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined
  const messageContent = choice?.message?.content
  const text = Array.isArray(messageContent)
    ? messageContent.map(part => typeof part === 'string' ? part : (part?.text ?? '')).join('')
    : (typeof messageContent === 'string' ? messageContent : '')
  if (text.trim() === '') {
    const reason = choice?.finish_reason || 'empty'
    throw new Error(`智谱 GLM-OCR 没有返回文字（${reason}）`)
  }
  return {
    text,
    usage: normalizeUsage(payload.usage),
    finish: 'stop',
  }
}
