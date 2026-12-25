/**
 * This plugin always uses Zhipu GLM-OCR. It never falls back to the model
 * selected in DSH. A missing API key stops the recognition run with an
 * actionable error instead of silently using a different engine.
 */
import { callGlmOcr, resolveGlmOcrConfig, validateGlmOcrKey } from './glm-ocr.mjs'

export async function resolveVisionTarget() {
  const glmOcr = await resolveGlmOcrConfig()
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

export async function callVisionModel(ctx, target, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  if (!target?.glmOcr) throw new Error('GLM-OCR 还没有配置 API Key，不能识别。')
  return callGlmOcr(target.glmOcr, images, prompt, { maxTokens, signal })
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
