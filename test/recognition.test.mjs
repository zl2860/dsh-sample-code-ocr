import test from 'node:test'
import assert from 'node:assert/strict'

import jpeg from '../lib/vendor/jpeg-js/index.js'
import { prepareImageVariants } from '../lib/images.mjs'
import { buildImageCatalog, computedSlotLabel } from '../lib/categorizer.mjs'
import { alignSidecarRows, answerCandidates, checkpointMatches, checkpointSignature, checkpointTaskKey, libraryKeyFromRow, libraryKeyFromTask, parseModelAnswer, recordCheck } from '../lib/pipeline.mjs'

test('model JSON is parsed even when wrapped in a Markdown fence', () => {
  const parsed = parseModelAnswer('```json\n{"rotation":180,"code":"LQ1989126","alternatives":["LQ1998126","lg1989126"],"confidence":"high"}\n```')
  assert.equal(parsed.code, 'LQ1989126')
  assert.equal(parsed.rotation, 180)
  assert.equal(parsed.confidence, 'high')
  assert.deepEqual(parsed.alternatives, ['LQ1998126', 'lg1989126'])
  assert.equal(parsed.parseFailed, false)
})

test('GLM-OCR Markdown source text is kept for the detail CSV', () => {
  const parsed = parseModelAnswer('{"rotation":90,"code":"LQ123456","alternatives":[],"confidence":"high","raw":"# LQ123456\\n标签文字"}')
  assert.equal(parsed.code, 'LQ123456')
  assert.equal(parsed.raw, '# LQ123456\n标签文字')
})

test('a malformed answer still exposes a code-like fallback and is marked for review', () => {
  const parsed = parseModelAnswer('answer: LQ1234567')
  assert.equal(parsed.parseFailed, true)
  assert.equal(parsed.code, 'LQ1234567')
  assert.equal(parsed.confidence, 'low')
})

test('candidate normalization keeps the model primary and detects a real rival', () => {
  const parsed = parseModelAnswer('{"rotation":180,"code":"LQ1989126","alternatives":["LQ1998126","lg1989126"],"confidence":"high"}')
  const answer = answerCandidates(parsed, 8)
  assert.equal(answer.primary, 'LQ1989126')
  assert.ok(answer.candidates.includes('LQ1989126'))
  assert.ok(answer.significantAlternatives.includes('LQ1998126'))
  assert.ok(!answer.significantAlternatives.includes('lg1989126'))
})

test('candidate list honors the configured cap', () => {
  const parsed = parseModelAnswer('{"rotation":0,"code":"LQ2401590","alternatives":["LQ2401S90","LQ2401578","LQ2401518","LQ2401515"],"confidence":"medium"}')
  const answer = answerCandidates(parsed, 2)
  assert.equal(answer.candidates.length, 2)
  assert.equal(answer.candidates[0], 'LQ2401590')
})

test('record checks distinguish empty, matching, and mismatching records', () => {
  assert.equal(recordCheck('', ''), '原记录为空')
  assert.equal(recordCheck('', 'LQ1989126'), '未识别')
  assert.equal(recordCheck('lq1989126', 'LQ1989126'), '一致')
  assert.equal(recordCheck('LQ1989126', 'LQ19960601'), '不一致')
})

test('JPEG labels are cropped and returned in all four rotations', () => {
  const width = 200
  const height = 300
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      data[i] = (x * 255 / width) | 0
      data[i + 1] = (y * 255 / height) | 0
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  const encoded = jpeg.encode({ data, width, height }, 80).data
  const prepared = prepareImageVariants(new Uint8Array(encoded), 'label.jpg')
  assert.equal(prepared.cropped, true)
  assert.equal(prepared.sourceWidth, width)
  assert.equal(prepared.sourceHeight, height)
  assert.equal(prepared.variants.length, 4)
  assert.deepEqual(prepared.variants.map(variant => variant.rotation), [0, 90, 180, 270])
  const upright = jpeg.decode(prepared.variants[0].data, { useTArray: true })
  const quarter = jpeg.decode(prepared.variants[1].data, { useTArray: true })
  assert.equal(upright.width, 280)
  assert.equal(upright.height, 216)
  assert.equal(quarter.width, 216)
  assert.equal(quarter.height, 280)
})

test('9x9 grid fallback uses the export column-major slot numbering', () => {
  assert.equal(computedSlotLabel(1, 9, 9), 'A2')
  assert.equal(computedSlotLabel(10, 9, 9), 'B2')
  assert.equal(computedSlotLabel(81, 9, 9), '')
})

test('manifest images without sampleId are associated through records.photoPath', () => {
  const path = 'photos/box/img_00001.jpg'
  const catalog = buildImageCatalog({
    manifest: { images: [{ path, current: true }] },
    records: {
      boxes: [{ id: 'b1', name: 'Box', rows: 9, cols: 9 }],
      samples: [{ id: 's1', boxId: 'b1', slot: 1, code: 'LQ1989126', photoPath: path }],
    },
    samplesCsv: [],
    entries: [],
    boxesFilter: [],
    includeHistory: false,
  })
  assert.equal(catalog.images.length, 1)
  assert.equal(catalog.images[0].sampleId, 's1')
  assert.equal(catalog.images[0].boxCoordinate, 'Box/A2')
  assert.equal(catalog.images[0].recordCode, 'LQ1989126')
})

test('older exports without manifest can still use samples.csv paths', () => {
  const path = 'photos/box/img_00002.jpg'
  const catalog = buildImageCatalog({
    manifest: undefined,
    records: undefined,
    samplesCsv: [{
      '样本ID': 's2',
      '盒名称': 'Box',
      '格位': 'B2',
      '格位序号（从0开始）': '10',
      '样本编号': '1230200045',
      '图片相对路径': path,
    }],
    entries: [{ name: path, isDirectory: false }],
    boxesFilter: [],
    includeHistory: false,
  })
  assert.equal(catalog.images.length, 1)
  assert.equal(catalog.images[0].sampleId, 's2')
  assert.equal(catalog.images[0].boxCoordinate, 'Box/B2')
  assert.equal(catalog.images[0].recordCode, '1230200045')
})

test('letter/digit ambiguity generated from the primary forces review', () => {
  const parsed = parseModelAnswer('{"rotation":0,"code":"LQ24O1518","alternatives":[],"confidence":"high"}')
  const answer = answerCandidates(parsed, 8)
  assert.equal(answer.primaryAmbiguous, true)
  assert.ok(answer.candidates.includes('LQ2401518'))
})


test('checkpoint signatures only match the same input list and options', () => {
  const taskKeys = ['archive.zip\u0000photos/a.jpg', 'archive.zip\u0000photos/b.jpg']
  const signature = checkpointSignature({
    runId: 'run-1',
    archivePaths: ['/tmp/archive.zip'],
    boxesFilter: ['Box A'],
    includeHistory: false,
    includeUnrecognized: true,
    maxCandidates: 8,
    includeDetails: true,
    outputPath: '/tmp/out.csv',
    detailPath: '/tmp/out-detail.csv',
    taskKeys,
  })
  assert.equal(checkpointMatches({ version: 1, completed: {}, signature }, signature), true)
  assert.equal(checkpointMatches({ version: 1, completed: {}, signature: { ...signature, boxes: ['Box B'] } }, signature), false)
  assert.equal(checkpointMatches({ version: 1, completed: {}, signature: { ...signature, taskKeys: [...taskKeys, 'archive.zip\u0000photos/c.jpg'] } }, signature), false)
  assert.equal(checkpointTaskKey({ archiveName: 'archive.zip', image: { path: 'photos/a.jpg' } }), taskKeys[0])
})

test('checkpoint signatures change when ZIP content changes even if names stay the same', () => {
  const base = {
    runId: 'run-1',
    archivePaths: ['/tmp/archive.zip'],
    boxesFilter: [],
    includeHistory: false,
    includeUnrecognized: true,
    maxCandidates: 8,
    includeDetails: true,
    outputPath: '/tmp/out.csv',
    detailPath: '/tmp/out-detail.csv',
    taskKeys: ['archive.zip\u0000photos/a.jpg'],
  }
  const first = checkpointSignature({ ...base, archiveFingerprint: [{ name: 'archive.zip', sha256: 'aaa' }] })
  const changed = checkpointSignature({ ...base, archiveFingerprint: [{ name: 'archive.zip', sha256: 'bbb' }] })
  assert.equal(checkpointMatches({ version: 1, completed: {}, signature: first }, first), true)
  assert.equal(checkpointMatches({ version: 1, completed: {}, signature: first }, changed), false)
})


test('library identities prefer sampleId and fall back to box/slot/image path', () => {
  const row = { '样本ID': 'sample-1', '盒名称': 'Box A', '格位': 'A1', '图片路径': 'photos/a.jpg' }
  const task = { image: { sampleId: 'sample-1', boxName: 'Box A', slotLabel: 'A1', path: 'photos/a.jpg' } }
  assert.equal(libraryKeyFromRow(row), 'sid:sample-1')
  assert.equal(libraryKeyFromTask(task), 'sid:sample-1')
  assert.equal(libraryKeyFromRow({ ...row, '样本ID': '' }), 'img:Box A\u0000A1\u0000photos/a.jpg')
  assert.equal(libraryKeyFromTask({ image: { ...task.image, sampleId: '' } }), 'img:Box A\u0000A1\u0000photos/a.jpg')
})


test('library sidecars realign by sample identity after rows are removed from the CSV', () => {
  const rows = [
    { '压缩包': 'a.zip', '盒子坐标': 'Box/B2', '图片路径': 'photos/b.jpg', '盒名称': 'Box', '格位': 'B2', '样本ID': 's2', '识别旋转角度(顺时针)': '90' },
  ]
  const sidecars = [
    { index: 0, sampleId: 's1', boxName: 'Box', slot: 'B1', imagePath: 'photos/a.jpg', original: 'originals/0001.jpg', crops: [] },
    { index: 1, sampleId: 's2', boxName: 'Box', slot: 'B2', imagePath: 'photos/b.jpg', original: 'originals/0002.jpg', crops: [] },
  ]
  const aligned = alignSidecarRows(rows, sidecars)
  assert.equal(aligned.length, 1)
  assert.equal(aligned[0].sampleId, 's2')
  assert.equal(aligned[0].original, 'originals/0002.jpg')
  assert.equal(aligned[0].primaryRotation, 90)
})
