import test from 'node:test'
import assert from 'node:assert/strict'

import { configureRecognitionProvider, resolveRecognitionProvider } from '../lib/provider.mjs'
import { resolveVisionTarget } from '../lib/model.mjs'

test('provider defaults to dsh and only accepts dsh or qwen', () => {
  configureRecognitionProvider({})
  assert.equal(resolveRecognitionProvider(), 'dsh')
  configureRecognitionProvider({ provider: 'qwen' })
  assert.equal(resolveRecognitionProvider(), 'qwen')
  configureRecognitionProvider({ provider: 'unknown-provider' })
  assert.equal(resolveRecognitionProvider(), 'dsh')
})

test('dsh provider uses the current session multimodal model', async () => {
  configureRecognitionProvider({ provider: 'dsh' })
  const ctx = {
    llm: {
      resolveModelInfo: async () => ({
        inputModalities: ['text', 'image'],
        reasoning: { efforts: [{ id: 'low' }] },
      }),
    },
  }
  const agent = { model: { current: () => ({ provider: 'deepseek', model: 'deepseek-flash' }) } }
  const target = await resolveVisionTarget(ctx, agent)
  assert.deepEqual(target, {
    provider: 'deepseek',
    model: 'deepseek-flash',
    reasoningEffort: 'low',
    inputModalities: ['text', 'image'],
  })
})
