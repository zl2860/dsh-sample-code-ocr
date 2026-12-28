import test from 'node:test'
import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { parseCsv, stringifyCsv } from '../lib/csv.mjs'
import { startWorkbenchServer } from '../lib/workbench-server.mjs'

const HEADER = [
  '压缩包', '盒子坐标', '识别编号', '候选值', '候选数', '识别状态', '识别可信度',
  '原记录编号', '记录核对', '盒名称', '格位', '样本ID', '格位序号', '录入方式',
  '图片路径', '图片宽', '图片高', '识别旋转角度(顺时针)', '识别引擎', '备注',
  '人工处理', '人工处理时间', '修改过',
]

async function fixture() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'sample-code-workbench-test-'))
  const outRoot = path.join(root, '样本编码识别结果')
  const jobDir = path.join(outRoot, '工作台', 'job1')
  await fsp.mkdir(path.join(jobDir, 'originals'), { recursive: true })
  await fsp.mkdir(path.join(jobDir, 'crops'), { recursive: true })
  const mainCsv = path.join(outRoot, 'result.csv')
  const row = [
    'a.zip', 'Box/A1', '6732411890', '6732411890 | 9732411890', '2', '需复核', '中',
    '', '原记录为空', 'Box', 'A1', 's1', '0', '', 'photos/a.jpg', '720', '1280',
    '0', 'provider/model', '', '', '', '',
  ]
  await fsp.writeFile(mainCsv, stringifyCsv([HEADER, row]), 'utf8')
  await fsp.writeFile(path.join(jobDir, 'originals', '0001.jpg'), Buffer.from('original'))
  await fsp.writeFile(path.join(jobDir, 'crops', '0001-0.jpg'), Buffer.from('crop-0'))
  await fsp.writeFile(path.join(jobDir, 'crops', '0001-180.jpg'), Buffer.from('crop-180'))
  await fsp.writeFile(path.join(jobDir, 'live.jpg'), Buffer.from('live'))
  const sidecar = {
    id: 'job1',
    createdAt: new Date().toISOString(),
    warnings: ['persisted warning'],
    mainCsv,
    detailCsv: '',
    rows: [{
      index: 0,
      archive: 'a.zip',
      coordinate: 'Box/A1',
      imagePath: 'photos/a.jpg',
      boxName: 'Box',
      slot: 'A1',
      sampleId: 's1',
      original: 'originals/0001.jpg',
      crops: [
        { rotation: 0, file: 'crops/0001-0.jpg' },
        { rotation: 180, file: 'crops/0001-180.jpg' },
      ],
      primaryRotation: 0,
    }],
  }
  await fsp.writeFile(path.join(jobDir, 'job.json'), JSON.stringify(sidecar), 'utf8')
  const htmlPath = path.join(root, 'workbench.html')
  await fsp.writeFile(htmlPath, '<!doctype html><title>workbench</title>', 'utf8')
  return { root, jobDir, mainCsv, htmlPath, sidecar }
}

test('workbench API exposes progress, rows, images, and autosaves a row', async (t) => {
  const { root, jobDir, mainCsv, htmlPath } = await fixture()
  const server = await startWorkbenchServer({ htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(root, { recursive: true, force: true })
  })
  server.registerJob({ id: 'job1', dir: root, workbenchDir: jobDir, mainCsv })
  server.updateJob('job1', {
    warnings: ['one skipped archive'],
    status: 'done',
    progress: { phase: 'done', processed: 1, total: 1, current: null },
  })

  const query = `token=${server.token}&dir=${encodeURIComponent(root)}`
  const jobPayload = await (await fetch(`${server.baseUrl}/api/jobs/job1?${query}`)).json()
  assert.equal(jobPayload.ok, true)
  assert.equal(jobPayload.job.rows.length, 1)
  assert.equal(jobPayload.job.rows[0].code, '6732411890')
  assert.equal(jobPayload.job.counts.pending, 1)
  assert.deepEqual(jobPayload.job.warnings, ['one skipped archive'])
  assert.equal(jobPayload.job.rows[0].images.crops.length, 2)

  const image = await fetch(jobPayload.job.rows[0].images.crops[1].url)
  assert.equal(image.status, 200)
  assert.equal(await image.text(), 'crop-180')

  const saved = await (await fetch(`${server.baseUrl}/api/jobs/job1/rows/0?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: '9732411890', action: 'edit' }),
  })).json()
  assert.equal(saved.ok, true)
  assert.equal(saved.row.code, '9732411890')
  assert.equal(saved.row.manual, '已修改')
  assert.equal(saved.row.modified, true)
  assert.equal(saved.counts.modified, 1)
  assert.equal(saved.counts.pending, 0)
  const csv = await fsp.readFile(mainCsv, 'utf8')
  assert.match(csv, /9732411890/)
  assert.match(csv, /已修改/)
  const confirmed = await (await fetch(`${server.baseUrl}/api/jobs/job1/rows/0?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: '9732411890', action: 'confirm' }),
  })).json()
  assert.equal(confirmed.ok, true)
  assert.equal(confirmed.row.manual, '已确认')
  assert.equal(confirmed.row.modified, true)
  assert.equal(confirmed.counts.confirmed, 1)
  assert.equal(confirmed.counts.modified, 1)

  const chosenDir = path.join(root, 'chosen-export')
  await fsp.mkdir(chosenDir, { recursive: true })
  const noDestination = await fetch(`${server.baseUrl}/api/jobs/job1/export?${query}`, { method: 'POST' })
  assert.equal(noDestination.status, 400)
  const exported = await (await fetch(`${server.baseUrl}/api/jobs/job1/export?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ destDir: chosenDir }),
  })).json()
  assert.equal(exported.ok, true)
  assert.equal(exported.counts.pending, 0)
  assert.equal(path.dirname(exported.exportPath), chosenDir)
  const exportedCsv = await fsp.readFile(exported.exportPath, 'utf8')
  assert.match(exportedCsv, /9732411890/)
  assert.match(exportedCsv, /已确认/)
  assert.match(exportedCsv, /修改过/)
  assert.match(exportedCsv, /,是\r?\n/)
  const boxExported = await (await fetch(`${server.baseUrl}/api/jobs/job1/export?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ destDir: chosenDir, boxName: 'Box' }),
  })).json()
  assert.equal(boxExported.ok, true)
  assert.equal(boxExported.boxName, 'Box')
  assert.match(path.basename(boxExported.exportPath), /Box/)

  const progress = await (await fetch(`${server.baseUrl}/api/progress?job=job1&token=${server.token}`)).json()
  assert.equal(progress.status, 'done')
  assert.equal(progress.progress.processed, 1)
})

test('a persisted workbench job can be reopened from its sidecar', async (t) => {
  const { root, htmlPath } = await fixture()
  const server = await startWorkbenchServer({ htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(root, { recursive: true, force: true })
  })
  const query = `token=${server.token}&dir=${encodeURIComponent(root)}`
  const payload = await (await fetch(`${server.baseUrl}/api/jobs/job1?${query}`)).json()
  assert.equal(payload.ok, true)
  assert.equal(payload.job.rows.length, 1)
  assert.equal(payload.job.rows[0].coordinate, 'Box/A1')
  assert.deepEqual(payload.job.warnings, ['persisted warning'])
  const image = await fetch(payload.job.rows[0].images.crops[0].url)
  assert.equal(image.status, 200)
  assert.equal(await image.text(), 'crop-0')
})

test('the standalone workbench inline script parses', async () => {
  const html = await fsp.readFile(new URL('../lib/workbench-page.html', import.meta.url), 'utf8')
  const match = /<script>([\s\S]*)<\/script>/.exec(html)
  assert.ok(match, 'workbench script block is present')
  assert.doesNotThrow(() => new Function(match[1]))
})


test('a completed box can be exported while another box is still pending', async (t) => {
  const { root, jobDir, mainCsv, htmlPath, sidecar } = await fixture()
  const rows = parseCsv(await fsp.readFile(mainCsv, 'utf8'))
  const header = rows[0]
  const second = header.map(() => '')
  const set = (name, value) => { second[header.indexOf(name)] = value }
  set('压缩包', 'b.zip'); set('盒子坐标', 'Box B/B1'); set('识别编号', '222'); set('候选值', '222')
  set('识别状态', '需复核'); set('识别可信度', '中'); set('盒名称', 'Box B'); set('格位', 'B1'); set('样本ID', 's2'); set('图片路径', 'photos/b.jpg')
  await fsp.writeFile(mainCsv, stringifyCsv([...rows, second]), 'utf8')
  sidecar.rows.push({ ...sidecar.rows[0], index: 1, archive: 'b.zip', coordinate: 'Box B/B1', boxName: 'Box B', slot: 'B1', sampleId: 's2', imagePath: 'photos/b.jpg' })
  await fsp.writeFile(path.join(jobDir, 'job.json'), JSON.stringify(sidecar), 'utf8')
  const server = await startWorkbenchServer({ htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(root, { recursive: true, force: true })
  })
  server.registerJob({ id: 'job1', dir: root, workbenchDir: jobDir, mainCsv })
  server.updateJob('job1', { status: 'done', progress: { phase: 'done', processed: 2, total: 2, current: null } })
  const query = `token=${server.token}&dir=${encodeURIComponent(root)}`
  const chosenDir = path.join(root, 'chosen-box-export')
  await fsp.mkdir(chosenDir, { recursive: true })
  const saved = await (await fetch(`${server.baseUrl}/api/jobs/job1/rows/0?${query}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: '9732411890', action: 'confirm' }),
  })).json()
  assert.equal(saved.ok, true)
  const pendingAll = await fetch(`${server.baseUrl}/api/jobs/job1/export?${query}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destDir: chosenDir }),
  })
  assert.equal(pendingAll.status, 409)
  const boxExport = await (await fetch(`${server.baseUrl}/api/jobs/job1/export?${query}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destDir: chosenDir, boxName: 'Box' }),
  })).json()
  assert.equal(boxExport.ok, true)
  const exportedCsv = await fsp.readFile(boxExport.exportPath, 'utf8')
  assert.match(exportedCsv, /,Box,/) 
  assert.doesNotMatch(exportedCsv, /,Box B,/)
})


test('the library job reloads fresh sidecars and is scoped to its directory', async (t) => {
  const first = await fixture()
  const second = await fixture()
  const firstLibraryDir = path.join(path.dirname(first.jobDir), 'library')
  const secondLibraryDir = path.join(path.dirname(second.jobDir), 'library')
  await fsp.rename(first.jobDir, firstLibraryDir)
  await fsp.rename(second.jobDir, secondLibraryDir)
  await fsp.writeFile(path.join(firstLibraryDir, 'job.json'), JSON.stringify({ ...first.sidecar, id: 'library' }), 'utf8')
  await fsp.writeFile(path.join(secondLibraryDir, 'job.json'), JSON.stringify({ ...second.sidecar, id: 'library', mainCsv: second.mainCsv }), 'utf8')
  const server = await startWorkbenchServer({ htmlPath: first.htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(first.root, { recursive: true, force: true })
    await fsp.rm(second.root, { recursive: true, force: true })
  })
  const firstQuery = `token=${server.token}&dir=${encodeURIComponent(first.root)}`
  const secondQuery = `token=${server.token}&dir=${encodeURIComponent(second.root)}`
  const firstPayload = await (await fetch(`${server.baseUrl}/api/jobs/library?${firstQuery}`)).json()
  const secondPayload = await (await fetch(`${server.baseUrl}/api/jobs/library?${secondQuery}`)).json()
  assert.equal(firstPayload.job.mainCsv, first.mainCsv)
  assert.equal(secondPayload.job.mainCsv, second.mainCsv)
  // Append a row out of band and ensure the next read sees it and its image.
  const rows = parseCsv(await fsp.readFile(first.mainCsv, 'utf8'))
  const extra = rows[0].map(() => '')
  const set = (name, value) => { extra[rows[0].indexOf(name)] = value }
  set('压缩包', 'new.zip'); set('盒子坐标', 'Box/A2'); set('识别编号', '333'); set('识别状态', '需复核'); set('盒名称', 'Box'); set('格位', 'A2'); set('样本ID', 's-new'); set('图片路径', 'photos/new.jpg')
  await fsp.writeFile(first.mainCsv, stringifyCsv([...rows, extra]), 'utf8')
  await fsp.writeFile(path.join(firstLibraryDir, 'crops', 'new.jpg'), Buffer.from('new-image'))
  const job = JSON.parse(await fsp.readFile(path.join(firstLibraryDir, 'job.json'), 'utf8'))
  job.rows.push({ index: 1, sampleId: 's-new', boxName: 'Box', slot: 'A2', imagePath: 'photos/new.jpg', original: '', crops: [{ rotation: 0, file: 'crops/new.jpg' }], primaryRotation: 0 })
  await fsp.writeFile(path.join(firstLibraryDir, 'job.json'), JSON.stringify(job), 'utf8')
  const refreshed = await (await fetch(`${server.baseUrl}/api/jobs/library?${firstQuery}`)).json()
  assert.equal(refreshed.job.rows.length, 2)
  assert.equal(refreshed.job.rows[1].images.crops.length, 1)
})


test('confirming a changed code marks the row edited even without an earlier edit save', async (t) => {
  const { root, jobDir, mainCsv, htmlPath } = await fixture()
  const server = await startWorkbenchServer({ htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(root, { recursive: true, force: true })
  })
  server.registerJob({ id: 'job1', dir: root, workbenchDir: jobDir, mainCsv })
  server.updateJob('job1', { status: 'done', progress: { phase: 'done', processed: 1, total: 1, current: null } })
  const query = `token=${server.token}&dir=${encodeURIComponent(root)}`
  const saved = await (await fetch(`${server.baseUrl}/api/jobs/job1/rows/0?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: '9732411890', action: 'confirm' }),
  })).json()
  assert.equal(saved.ok, true)
  assert.equal(saved.row.manual, '已确认')
  assert.equal(saved.row.modified, true)
  assert.equal(saved.counts.confirmed, 1)
  assert.equal(saved.counts.modified, 1)
  const csv = await fsp.readFile(mainCsv, 'utf8')
  assert.match(csv, /修改过/)
  assert.match(csv, /,是\r?\n/)
})

test('a confirmed row whose code differs from the primary candidate is marked edited', async (t) => {
  const { root, jobDir, mainCsv, htmlPath } = await fixture()
  const table = parseCsv(await fsp.readFile(mainCsv, 'utf8'))
  const header = table[0]
  const row = table[1]
  row[header.indexOf('识别编号')] = '9732411890'
  row[header.indexOf('人工处理')] = '已确认'
  row[header.indexOf('修改过')] = ''
  await fsp.writeFile(mainCsv, stringifyCsv(table), 'utf8')
  const server = await startWorkbenchServer({ htmlPath })
  t.after(async () => {
    await server.close()
    await fsp.rm(root, { recursive: true, force: true })
  })
  server.registerJob({ id: 'job1', dir: root, workbenchDir: jobDir, mainCsv })
  const query = `token=${server.token}&dir=${encodeURIComponent(root)}`
  const payload = await (await fetch(`${server.baseUrl}/api/jobs/job1?${query}`)).json()
  assert.equal(payload.ok, true)
  assert.equal(payload.job.rows[0].manual, '已确认')
  assert.equal(payload.job.rows[0].modified, true)
  assert.equal(payload.job.counts.modified, 1)
})
