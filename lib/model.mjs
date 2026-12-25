/**
 * Call the vision model already configured in the DSH profile. No API key,
 * provider SDK, or model installation is shipped by this plugin.
 *
 * An optional Zhipu GLM-OCR configuration takes precedence. It is a direct
 * HTTP call, so the plugin can use GLM-OCR without changing DSH's global model.
 */
import { callGlmOcr, resolveGlmOcrConfig } from './glm-ocr.mjs'

export async function resolveVisionTarget(ctx, agent, signal) {
  const glmOcr = await resolveGlmOcrConfig()
  if (glmOcr) {
    return {
      provider: 'zhipu',
      model: glmOcr.model,
      reasoningEffort: undefined,
      inputModalities: ['image'],
      glmOcr,
    }
  }

  // `agent.model.current()` respects a pending model switch that has not yet
  // produced a request header. fall back to the profile default only when the
  // agent has no live route.
  const selection = agent?.model?.current?.()
    ?? ctx.agentDefaultModel?.currentSelection?.()
    ?? agent?.session?.requestContext?.()
  if (!selection) throw new Error('当前会话没有可用的模型路由，请先在 DSH 中选择一个模型')
  const provider = selection.provider
  const model = selection.model
  const info = await ctx.llm.resolveModelInfo(provider, model, signal)
  if (Array.isArray(info?.inputModalities) && !info.inputModalities.includes('image')) {
    throw new Error(`当前模型 ${provider}/${model} 不支持图片输入。请在 DSH 中切换到支持视觉的 DeepSeek 模型后重试。`)
  }
  // Batch OCR needs a compact JSON answer. A session's high reasoning effort can
  // consume the whole output budget before the JSON and turn every row into a
  // failed parse, so use the least effort the route offers. The provider/model
  // (including a pending switch) still comes from the current agent selection.
  const reasoningEffort = info?.reasoning?.efforts?.[0]?.id
  return {
    provider,
    model,
    reasoningEffort,
    inputModalities: info?.inputModalities,
  }
}

export async function callVisionModel(ctx, target, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  if (target?.glmOcr) {
    return callGlmOcr(target.glmOcr, images, prompt, { maxTokens, signal })
  }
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
