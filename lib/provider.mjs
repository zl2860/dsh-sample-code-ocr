/**
 * The plugin supports two recognition providers: the model selected in the
 * current DSH session (DeepSeek) and Alibaba Cloud Qwen OCR. The choice is a
 * normal plugin configuration field.
 */
let runtimeProvider = 'dsh'

export function configureRecognitionProvider(config) {
  const value = String(config?.provider ?? '').trim().toLowerCase()
  runtimeProvider = value === 'qwen' ? 'qwen' : 'dsh'
  return runtimeProvider
}

export function resolveRecognitionProvider() {
  return runtimeProvider
}
