/**
 * Recognition can use either the model already selected in DSH or Zhipu GLM.
 * The DSH route is the default because these cluttered handheld-label photos
 * need instruction following, not only document OCR. GLM stays available for
 * document-style labels and for side-by-side comparisons.
 */
import { callGlmOcr, resolveGlmOcrConfig, resolveRecognitionProvider, validateGlmOcrKey } from './glm-ocr.mjs'
import { callQwenOcr, resolveQwenOcrConfig, validateQwenOcrKey } from './qwen-ocr.mjs'

async function resolveDshTarget(ctx, agent, signal) {
  // `agent.model.current()` respects a pending model switch that has not yet
  // produced a request header. Fall back to the profile default only when the
  // agent has no live route.
  const selection = agent?.model?.current?.()
    ?? ctx?.agentDefaultModel?.currentSelection?.()
    ?? agent?.session?.requestContext?.()
  if (!selection) throw new Error('当前会话没有可用的模型路由，请先在 DSH 中选择一个模型')
  const provider = selection.provider
  const model = selection.model
  const info = await ctx.llm.resolveModelInfo(provider, model, signal)
  if (Array.isArray(info?.inputModalities) && !info.inputModalities.includes('image')) {
    throw new Error(`当前模型 ${provider}/${model} 不支持图片输入。请在 DSH 中切换到支持视觉的 DeepSeek 模型后重试。`)
  }
  // Batch OCR needs a compact JSON answer. A session's high reasoning effort can
  // consume the whole output budget before the JSON, so use the least effort.
  const reasoningEffort = info?.reasoning?.efforts?.[0]?.id
  return {
    provider,
    model,
    reasoningEffort,
    inputModalities: info?.inputModalities,
  }
}

async function resolveGlmTarget() {
  const glmOcr = resolveGlmOcrConfig()
  if (!glmOcr) {
    throw new Error('GLM-OCR 还没有配置 API Key。请打开 DSH 插件页，为“样本编码识别”填写智谱 API Key，然后刷新后重试。')
  }
  const keyProblem = validateGlmOcrKey(glmOcr.apiKey)
  if (keyProblem) throw new Error(keyProblem)
  return {
    provider: 'zhipu',
    model: glmOcr.model,
    reasoningEffort: undefined,
    inputModalities: ['image'],
    glmOcr,
  }
}

async function resolveQwenTarget() {
  const qwenOcr = resolveQwenOcrConfig()
  if (!qwenOcr) {
    throw new Error('Qwen OCR 还没有配置 API Key。请在 DSH 插件页“样本编码识别”里选择 Qwen OCR 并填写阿里云百炼 API Key。')
  }
  const keyProblem = validateQwenOcrKey(qwenOcr.apiKey)
  if (keyProblem) throw new Error(keyProblem)
  return {
    provider: 'qwen',
    model: qwenOcr.model,
    reasoningEffort: undefined,
    inputModalities: ['image'],
    qwenOcr,
  }
}

export async function resolveVisionTarget(ctx, agent, signal) {
  const provider = resolveRecognitionProvider()
  if (provider === 'dsh') return resolveDshTarget(ctx, agent, signal)
  if (provider === 'qwen') return resolveQwenTarget()
  return resolveGlmTarget()
}

async function callDshVisionModel(ctx, target, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  const attachments = []
  for (const image of images) {
    const data = image.data instanceof Uint8Array
      ? new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength)
      : new Uint8Array(image.data)
    attachments.push(await ctx.attachments.saveImage({
      data,
      mediaType: image.mediaType,
      name: image.name,
    }))
  }
  const stream = ctx.llm.stream({
    provider: target.provider,
    model: target.model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        ...attachments.map(attachment => ({ type: 'image', attachment })),
      ],
    }],
    ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: target.reasoningEffort }),
    maxTokens,
    signal,
  })
  let text = ''
  let usage
  let finish
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') text += chunk.text
    else if (chunk.type === 'usage') usage = chunk.usage
    else if (chunk.type === 'finish') finish = chunk.reason
  }
  if (!finish) throw new Error('模型调用没有返回结束状态，可能被中断')
  if (finish.kind === 'error') {
    throw new Error(`模型识别失败：${finish.failure?.code ?? 'UNKNOWN'} ${finish.failure?.message ?? ''}`.trim())
  }
  if (finish.kind === 'aborted') throw new Error('模型识别已取消')
  return { text, usage: usage ?? null, finish: finish.kind }
}

export async function callVisionModel(ctx, target, images, prompt, options = {}) {
  if (target?.glmOcr) {
    const { maxTokens = 1200, signal } = options
    return callGlmOcr(target.glmOcr, images, prompt, { maxTokens, signal })
  }
  if (target?.qwenOcr) {
    const { maxTokens = 1200, signal } = options
    return callQwenOcr(target.qwenOcr, images, prompt, { maxTokens, signal })
  }
  if (!ctx) throw new Error('识别目标不是智谱 GLM 时，需要 DSH 上下文来调用当前模型')
  return callDshVisionModel(ctx, target, images, prompt, options)
}

export function addUsage(total, usage) {
  if (!usage) return total
  for (const key of ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']) {
    if (Number.isFinite(usage[key])) total[key] += usage[key]
  }
  return total
}

export function emptyUsage() {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }
}
