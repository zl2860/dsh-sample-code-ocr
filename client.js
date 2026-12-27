window.__ModuleLoader__.load({
  id: '@local/dsh-sample-code-ocr',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sampleCodeOcr'
    const PANEL_ID = 'sample-code-ocr'
    const LAST_DIR_KEY = 'dsh.sample-code-ocr.last-dir.v1'
    const LAST_WORKBENCH_KEY = 'dsh.sample-code-ocr.last-workbench.v1'
    const LAST_RUN_KEY = 'dsh.sample-code-ocr.last-run.v2'
    const LIBRARY_ID = 'library'

    function cleanInputPath(value) {
      let target = String(value || '').trim()
      if (target.length >= 2 && ((target.startsWith('"') && target.endsWith('"')) || (target.startsWith("'") && target.endsWith("'")))) {
        target = target.slice(1, -1).trim()
      }
      return target
    }

    function isZipPath(value) {
      return /\.zip$/i.test(cleanInputPath(value))
    }

    function parentDirectory(value) {
      const target = cleanInputPath(value)
      const index = Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\'))
      if (index < 0) return '.'
      if (index === 0) return target.slice(0, 1)
      if (index === 2 && /^[A-Za-z]:/.test(target)) return target.slice(0, 3)
      return target.slice(0, index)
    }

    const zh = {
      panel: '样本编码识别',
      title: '样本编码识别',
      directoryLabel: '压缩包目录或 ZIP 文件',
      directoryPlaceholder: '选择 ZIP 所在目录，或直接粘贴 ZIP 文件路径',
      chooseDirectory: '选择目录',
      archivesLabel: '符合复查要求的压缩包',
      archivesScanning: '正在扫描压缩包…',
      archivesEmpty: '这个目录里没有符合条件的 Categorizer ZIP。',
      archivesError: '扫描压缩包失败。',
      archivesSelectAll: '全选',
      archivesSelected: '已选 {count} 个',
      archivesImages: '{count} 张图',
      archivesReviewed: '已核查',
      archivesPartial: '部分核查',
      archivesNew: '未核查',
      archivesModified: '有修改',
      archivesNeedOne: '请至少勾选一个压缩包。',
      archivesHelp: '已核查的压缩包会标出来，默认不勾选；需要重跑可以手动勾选。',
      start: '识别新增',
      busy: '识别中…',
      cancel: '取消',
      cancelling: '取消中…',
      dirRequired: '请先选择目录或 ZIP 文件。',
      scan: '扫描 ZIP…',
      prep: '准备中…',
      recognizing: '识别中…',
      current: '当前',
      pending: '张待核查',
      images: '张图片',
      done: '完成',
      warnings: '提示',
      workbench: '打开工作台',
      lastWorkbench: '继续核对',
      keySave: '保存 Key',
      keySaving: '保存中…',
      keyNoSession: '当前没有可用的 DSH 会话，请先打开一个对话再保存 Key。',
      dshNote: '当前使用 DSH 当前选择的 DeepSeek 多模态模型识别，不需要额外 API Key。要使用 Qwen OCR，请切换识别引擎。',
      providerLabel: '识别引擎',
      providerDsh: 'DeepSeek 模型',
      providerQwen: 'Qwen OCR',
      providerFailed: '识别引擎切换失败。',
      qwenKeyHint: '在阿里云百炼控制台创建 API Key，填在这里。默认模型 qwen3.5-ocr，默认地址是 DashScope 兼容接口。',
      qwenKeyLabel: 'Qwen OCR API Key',
      qwenKeyPlaceholder: '粘贴阿里云百炼 API Key',
      qwenKeyReadyPlaceholder: '已配置，可粘贴新 Key 替换',
      qwenKeyRequired: '请先填写 Qwen OCR API Key。',
      qwenKeyFailed: 'Qwen OCR API Key 保存失败。',
      qwenKeyReady: 'Qwen OCR API Key 已配置，可以识别。',
      qwenNote: '当前使用阿里云百炼 Qwen OCR 识别。',
      privacyShort: '识别时会把图片发给当前选择的识别引擎（DSH 当前模型或 Qwen OCR）。结果会保存下来，之后可以慢慢核对。',
      guide1: '导入待识别标签文件：把新增 ZIP 放进目录，选目录或粘贴 ZIP 文件路径，再点“识别新增”。',
      guide2: '识别完成后自动进入工作台管理；已有识别结果时，随时点“继续核对”。',
      guide3: '按盒复核。完成任意一盒就能选个文件夹导出这一盒，全部复核完可以导出全部。',
      resumeRun: '继续上次识别',
      resumeHint: '上次还没做完：{dir}',
      startFailed: '未完成',
      infoFailed: '工作台没能打开。',
      pickFailed: '选目录时出错了：{message}',
      saveFailed: '保存失败：{message}',
      wbTitle: '复核工作台',
      wbBack: '返回',
      wbLoading: '正在加载…',
      wbLoadFailed: '工作台没加载出来，稍后再试。',
      wbReviewed: '已核查',
      wbPending: '待核查',
      wbAll: '全部',
      wbUnreviewed: '待核查',
      wbNeedsReview: '需复核',
      wbUnrecognized: '未识别',
      wbModified: '已修改',
      wbConfirmed: '已确认',
      wbBox: '盒子',
      wbAllBoxes: '全部盒子',
      wbNoBox: '未标盒子',
      wbList: '复核行列表',
      wbNone: '没有找到记录',
      wbImageAlt: '样本管标签',
      wbNoImage: '这一条没有图片',
      wbImages: '图片',
      wbZoom: '缩放',
      wbZoomIn: '放大',
      wbZoomOut: '缩小',
      wbFit: '适应',
      wbOrientation: '方向',
      wbOriginal: '原图',
      wbCrop: '裁剪图',
      wbCode: '识别编号',
      wbConfidence: '可信度',
      wbRecord: '原记录',
      wbRecordCheck: '核对结果',
      wbNotes: '备注',
      wbEmpty: '空',
      wbConfirm: '确认',
      wbPrevious: '上一个',
      wbNext: '下一个',
      wbSaving: '保存中…',
      wbSaved: '已保存',
      wbSaveFailed: '没保存上',
      wbRetry: '重试没保存上的修改',
      wbExport: '选择文件夹并导出',
      wbExporting: '导出中…',
      wbExportHint: '选个文件夹，导出已核查的 CSV',
      wbExportBlocked: '还有记录没复核完',
      wbExported: '已导出到：',
      wbExportFailed: '导出没成功。',
      wbLeaveBlocked: '还有修改没保存上，先点保存重试一下。',
    }

    const en = {
      panel: 'Sample Code OCR',
      title: 'Sample Code OCR',
      directoryLabel: 'ZIP folder or file',
      directoryPlaceholder: 'Choose the ZIP folder, or paste a ZIP file path',
      chooseDirectory: 'Choose folder',
      archivesLabel: 'ZIPs eligible for review',
      archivesScanning: 'Scanning ZIPs…',
      archivesEmpty: 'No eligible Categorizer ZIP was found in this folder.',
      archivesError: 'Could not scan the ZIPs.',
      archivesSelectAll: 'Select all',
      archivesSelected: '{count} selected',
      archivesImages: '{count} images',
      archivesReviewed: 'Checked',
      archivesPartial: 'Partially checked',
      archivesNew: 'Not checked',
      archivesModified: 'Edited',
      archivesNeedOne: 'Select at least one ZIP.',
      archivesHelp: 'Checked ZIPs are marked and left unchecked by default. Select one to run it again.',
      start: 'Recognize new',
      busy: 'Recognizing…',
      cancel: 'Cancel',
      cancelling: 'Cancelling…',
      dirRequired: 'Choose a folder or ZIP file first.',
      scan: 'Scanning ZIPs…',
      prep: 'Preparing…',
      recognizing: 'Recognizing…',
      current: 'Current',
      pending: 'to check',
      images: 'images',
      done: 'Done',
      warnings: 'Warnings',
      workbench: 'Open workbench',
      lastWorkbench: 'Continue review',
      keySave: 'Save key',
      keySaving: 'Saving…',
      keyNoSession: 'No DSH session is available. Open a conversation before saving the key.',
      dshNote: 'Recognition uses the DeepSeek multimodal model currently selected in DSH. No extra API key is needed. Switch the recognition engine to use Qwen OCR.',
      providerLabel: 'Recognition engine',
      providerDsh: 'DeepSeek model',
      providerQwen: 'Qwen OCR',
      providerFailed: 'Could not switch the recognition engine.',
      qwenKeyHint: 'Create an API key in the Alibaba Cloud Model Studio console and paste it here. The default model is qwen3.5-ocr and the default endpoint is the DashScope-compatible API.',
      qwenKeyLabel: 'Qwen OCR API key',
      qwenKeyPlaceholder: 'Paste your Alibaba Cloud Model Studio API key',
      qwenKeyReadyPlaceholder: 'Configured. Paste a new key to replace it',
      qwenKeyRequired: 'Enter the Qwen OCR API key first.',
      qwenKeyFailed: 'The Qwen OCR API key could not be saved.',
      qwenKeyReady: 'Qwen OCR API key is configured. Recognition is available.',
      qwenNote: 'Recognition uses Alibaba Cloud Model Studio Qwen OCR.',
      privacyShort: 'Recognition sends the images to the selected engine (the DSH model or Qwen OCR). Results are saved for later review.',
      guide1: 'Import label files: put new ZIPs in a folder, choose it, and press Recognize new.',
      guide2: 'After recognition the workbench opens automatically; existing results can be reopened with Continue review.',
      guide3: 'Review by box. Once any box is complete, export that box; review all rows to export everything.',
      resumeRun: 'Resume last run',
      resumeHint: 'Last run not finished: {dir}',
      startFailed: 'Not completed',
      infoFailed: 'The workbench could not open.',
      pickFailed: 'Could not pick the folder: {message}',
      saveFailed: 'Save failed: {message}',
      wbTitle: 'Review workbench',
      wbBack: 'Back',
      wbLoading: 'Loading…',
      wbLoadFailed: 'The workbench did not load. Try again shortly.',
      wbReviewed: 'Checked',
      wbPending: 'To check',
      wbAll: 'All',
      wbUnreviewed: 'To check',
      wbNeedsReview: 'Needs review',
      wbUnrecognized: 'Unrecognized',
      wbModified: 'Modified',
      wbConfirmed: 'Confirmed',
      wbBox: 'Box',
      wbAllBoxes: 'All boxes',
      wbNoBox: 'No box',
      wbList: 'Review rows',
      wbNone: 'No records found',
      wbImageAlt: 'Sample tube label',
      wbNoImage: 'No image for this record',
      wbImages: 'Images',
      wbZoom: 'Zoom',
      wbZoomIn: 'Zoom in',
      wbZoomOut: 'Zoom out',
      wbFit: 'Fit',
      wbOrientation: 'Rotation',
      wbOriginal: 'Original',
      wbCrop: 'Crop',
      wbCode: 'Recognized code',
      wbConfidence: 'Confidence',
      wbRecord: 'Record',
      wbRecordCheck: 'Check',
      wbNotes: 'Notes',
      wbEmpty: 'empty',
      wbConfirm: 'Confirm',
      wbPrevious: 'Previous',
      wbNext: 'Next',
      wbSaving: 'Saving…',
      wbSaved: 'Saved',
      wbSaveFailed: 'Not saved',
      wbRetry: 'Retry unsaved changes',
      wbExport: 'Choose folder and export',
      wbExporting: 'Exporting…',
      wbExportHint: 'Choose a folder and write the checked CSV',
      wbExportBlocked: 'Some records are still unreviewed',
      wbExported: 'Saved to: ',
      wbExportFailed: 'Export did not complete.',
      wbLeaveBlocked: 'Some changes were not saved. Retry saving first.',
    }

    const CSS = `
.sc-ocr-page {
  --sc-ocr-inset: clamp(20px, 4vw, 40px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  overflow-y: auto;
  padding: 0 var(--sc-ocr-inset) 48px;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
.sc-ocr-inner {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 760px;
}
.sc-ocr-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.sc-ocr-title { margin: 0; font-size: 18px; font-weight: 500; line-height: 26px; }
.sc-ocr-card {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.sc-ocr-label { font-size: 13px; font-weight: 500; line-height: 20px; }
.sc-ocr-keyHint { border-color: var(--dsw-alias-border-l1); }
.sc-ocr-guide { padding: 12px 16px; }
.sc-ocr-steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-steps li::marker { color: var(--dsw-alias-brand-primary); font-weight: 600; }
.sc-ocr-dirRow { display: flex; gap: 8px; align-items: stretch; }
.sc-ocr-providerRow { display: flex; flex-wrap: wrap; gap: 8px; }
.sc-ocr-providerRow .sc-ocr-button { flex: 1 1 150px; justify-content: center; }
.sc-ocr-archiveBox { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
.sc-ocr-archiveHead { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sc-ocr-archiveTitle { font-size: 12px; font-weight: 600; }
.sc-ocr-archiveCount { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-archiveToolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
.sc-ocr-archiveAll { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
.sc-ocr-archiveAll input { margin: 0; }
.sc-ocr-archiveHint { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-archiveList { max-height: 220px; overflow: auto; }
.sc-ocr-archiveRow { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); cursor: pointer; }
.sc-ocr-archiveRow:last-child { border-bottom: 0; }
.sc-ocr-archiveRow:hover { background: var(--dsw-alias-bg-base); }
.sc-ocr-archiveRow[data-selected="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); }
.sc-ocr-archiveRow input[type=checkbox] { flex: none; margin: 0; }
.sc-ocr-archiveIcon { flex: none; padding: 1px 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 4px; font-size: 10px; font-weight: 700; color: var(--dsw-alias-label-secondary); }
.sc-ocr-archiveName { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.sc-ocr-archiveMeta { flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.sc-ocr-archiveBadges { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.sc-ocr-fileBadge { display: inline-flex; padding: 1px 6px; border-radius: 999px; font-size: 10px; line-height: 16px; }
.sc-ocr-fileBadge.reviewed { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.sc-ocr-fileBadge.partial { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.sc-ocr-fileBadge.new { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.sc-ocr-fileBadge.modified { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 18%, transparent); }
.sc-ocr-archiveEmpty { padding: 14px 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-control {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
}
.sc-ocr-control::placeholder { color: var(--dsw-alias-label-tertiary); }
.sc-ocr-control:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 1px; }
.sc-ocr-control:disabled { opacity: 0.55; }
.sc-ocr-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sc-ocr-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-sizing: border-box;
  min-height: 38px;
  padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}
.sc-ocr-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.sc-ocr-button:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 2px; }
.sc-ocr-button:disabled { opacity: 0.55; cursor: default; }
.sc-ocr-button.primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.sc-ocr-button.primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.sc-ocr-progress { display: flex; flex-direction: row; align-items: center; gap: 12px; }
.sc-ocr-progressInfo { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.sc-ocr-live { width: 72px; height: 56px; flex: none; object-fit: cover; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.sc-ocr-progressHead { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; font-size: 13px; }
.sc-ocr-progressCount { font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); }
.sc-ocr-track {
  overflow: hidden;
  height: 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
}
.sc-ocr-bar {
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-brand-primary);
  transition: width 180ms ease;
}
.sc-ocr-bar.indeterminate {
  width: 35%;
  animation: sc-ocr-indeterminate 1.2s ease-in-out infinite alternate;
}
@keyframes sc-ocr-indeterminate {
  from { transform: translateX(-70%); }
  to { transform: translateX(220%); }
}
.sc-ocr-progressFoot { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 28px; }
.sc-ocr-current { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-error {
  box-sizing: border-box;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-sm);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.sc-ocr-result {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
}
.sc-ocr-resultCount { font-size: 13px; color: var(--dsw-alias-label-secondary); }
.sc-ocr-note { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.sc-ocr-path { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.sc-ocr-link { color: var(--dsw-alias-brand-primary); text-decoration: none; font-size: 13px; }
.sc-ocr-link:hover { text-decoration: underline; }
.sc-ocr-spinner {
  width: 14px;
  height: 14px;
  box-sizing: border-box;
  flex: none;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: sc-ocr-spin 0.8s linear infinite;
}
@keyframes sc-ocr-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .sc-ocr-spinner, .sc-ocr-bar.indeterminate { animation: none; }
}
@media (max-width: 600px) {
  .sc-ocr-dirRow { flex-direction: column; }
  .sc-ocr-dirRow .sc-ocr-button { justify-content: center; }
}

.sc-wb {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: inherit;
}
.sc-wb-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  padding: calc(12px + var(--dsh-frame-top-clearance, 0px)) 16px 12px;
  background: var(--dsw-alias-bg-layer-1);
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.sc-wb-headMain { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 4px; }
.sc-wb-title { font-size: 15px; font-weight: 600; line-height: 22px; }
.sc-wb-headCounts { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sc-wb-boxes { display: flex; align-items: center; gap: 6px; margin-top: 2px; }
.sc-wb-boxLabel { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sc-wb-select {
  height: 28px; min-width: 140px; max-width: 260px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; padding: 0 6px;
}
.sc-wb-headActions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sc-wb-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 232px; }
.sc-wb-side {
  grid-column: 2; grid-row: 1;
  min-width: 0; min-height: 0; display: flex; flex-direction: column;
  background: var(--dsw-alias-bg-layer-1); border-left: 0.5px solid var(--dsw-alias-border-l1);
}
.sc-wb-filters { padding: 8px 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l1); }
.sc-wb-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.sc-wb-chip {
  border: 0.5px solid transparent; border-radius: 6px; background: transparent;
  color: var(--dsw-alias-label-secondary); padding: 3px 7px; font: inherit; font-size: 11px; cursor: pointer;
}
.sc-wb-chip:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sc-wb-chip[aria-pressed="true"] {
  background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary); font-weight: 600;
}
.sc-wb-list { flex: 1; min-height: 0; overflow: auto; padding: 4px; }
.sc-wb-item {
  box-sizing: border-box; width: 100%; display: flex; flex-direction: column; gap: 3px;
  padding: 6px 8px; margin: 1px 0; border: 0.5px solid transparent; border-radius: 7px;
  background: transparent; color: var(--dsw-alias-label-primary); text-align: left; cursor: pointer;
}
.sc-wb-item:hover { background: var(--dsw-alias-bg-layer-2); }
.sc-wb-item[aria-current="true"] {
  background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary);
}
.sc-wb-itemTop { display: flex; align-items: center; gap: 5px; min-width: 0; flex-wrap: wrap; }
.sc-wb-boxBadge {
  display: inline-flex; align-items: center; max-width: 100%; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; padding: 1px 5px; border-radius: 4px;
  font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
}
.sc-wb-coord { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sc-wb-itemCode { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sc-wb-badge {
  display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px;
  font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
}
.sc-wb-badge.ok { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.sc-wb-badge.warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.sc-wb-badge.danger { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.sc-wb-badge.manual { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.sc-wb-badge.reviewed { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.sc-wb-badge.pending { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.sc-wb-badge.confirmed { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); }
.sc-wb-badge.modified { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 18%, transparent); }
.sc-wb-badge.confidence-high { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.sc-wb-badge.confidence-mid { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); }
.sc-wb-badge.confidence-low { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.sc-wb-review { grid-column: 1; grid-row: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.sc-wb-review > .sc-wb-visual { flex: 1 1 0; min-height: 0; }
.sc-wb-review > .sc-wb-detail { flex: 0 0 auto; max-height: 38%; }
.sc-wb-visual { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--dsw-alias-bg-layer-2); }
.sc-wb-visualHead {
  display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 6px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.sc-wb-spacer { flex: 1; }
.sc-wb-file { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 50%; }
.sc-wb-imageWrap {
  flex: 1; min-height: 0; padding: 8px; overflow: hidden; background: var(--dsw-alias-bg-layer-2);
}
.sc-wb-zoomViewport {
  display: flex; width: 100%; height: 100%; overflow: auto;
  border-radius: 4px; background: var(--dsw-alias-bg-base);
}
.sc-wb-zoomFit {
  display: block; max-width: 100%; max-height: 100%; margin: auto; object-fit: contain;
  border-radius: 4px; background: var(--dsw-alias-bg-base);
}
.sc-wb-zoomStage { flex: none; margin: auto; }
.sc-wb-zoomImg {
  display: block; width: 100%; height: 100%; object-fit: fill;
  border-radius: 4px; background: var(--dsw-alias-bg-base);
}
.sc-wb-visualBar {
  display: flex; align-items: center; gap: 5px; flex-wrap: wrap; padding: 7px 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
}
.sc-wb-barLabel { font-size: 11px; color: var(--dsw-alias-label-secondary); margin-right: 2px; }
.sc-wb-rot, .sc-wb-original {
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 5px; background: transparent;
  color: var(--dsw-alias-label-secondary); padding: 3px 7px; font: inherit; font-size: 11px; cursor: pointer;
}
.sc-wb-rot:hover, .sc-wb-original:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.sc-wb-rot[aria-pressed="true"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sc-wb-rot:disabled { opacity: .45; cursor: default; }
.sc-wb-detail {
  min-width: 0; min-height: 0; overflow: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
  background: var(--dsw-alias-bg-layer-1); border-top: 0.5px solid var(--dsw-alias-border-l1);
}
.sc-wb-thumbs { display: flex; align-items: flex-end; gap: 4px; flex-wrap: wrap; }
.sc-wb-thumb {
  display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 5px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 10px; line-height: 1.2; cursor: pointer;
}
.sc-wb-thumb:hover { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.sc-wb-thumb[aria-pressed="true"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sc-wb-thumb img {
  display: block; width: 52px; height: 34px; object-fit: contain; border-radius: 3px;
  background: var(--dsw-alias-bg-layer-2);
}
.sc-wb-zoom { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.sc-wb-zoomValue {
  min-width: 38px; text-align: center; font-size: 11px; color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.sc-wb-fit {
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 5px; background: transparent;
  color: var(--dsw-alias-label-secondary); padding: 3px 7px; font: inherit; font-size: 11px; cursor: pointer;
}
.sc-wb-fit:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.sc-wb-fit:disabled { opacity: .45; cursor: default; }
.sc-wb-detailBadges { display: flex; flex-wrap: wrap; gap: 5px; }
.sc-wb-code {
  box-sizing: border-box; width: 100%; padding: 9px 10px; border: 1.5px solid var(--dsw-alias-border-l2);
  border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 21px; font-weight: 700; letter-spacing: .02em; font-variant-numeric: tabular-nums;
}
.sc-wb-code:focus { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }
.sc-wb-candidates { display: flex; flex-wrap: wrap; gap: 5px; }
.sc-wb-candidates .sc-wb-chip { background: var(--dsw-alias-bg-base); border-color: var(--dsw-alias-border-l2); font-size: 12px; }
.sc-wb-candidates .sc-wb-chip[aria-pressed="true"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sc-wb-meta { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.sc-wb-detailActions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
.sc-wb-empty { color: var(--dsw-alias-label-secondary); font-size: 12px; padding: 14px; text-align: center; }
.sc-wb-center { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 30px; text-align: center; }
.sc-wb-warnings { margin: 8px 16px 0; padding: 7px 10px; border: 0.5px solid var(--dsw-alias-state-warn-primary); border-radius: 7px; color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); font-size: 12px; line-height: 1.5; }
.sc-wb-warnings summary { cursor: pointer; }
.sc-wb-export { margin: 8px 16px 0; padding: 7px 10px; border: 0.5px solid var(--dsw-alias-state-success-primary); border-radius: 7px; color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); font-size: 12px; overflow-wrap: anywhere; }
@media (max-width: 900px) {
  .sc-wb-body { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) minmax(120px, 26vh); }
  .sc-wb-review { grid-column: 1; grid-row: 1; }
  .sc-wb-side { grid-column: 1; grid-row: 2; border-left: 0; border-top: 0.5px solid var(--dsw-alias-border-l1); }
  .sc-wb-visual { min-height: 220px; }
  .sc-wb-detail { max-height: 42%; }
}
`

    function TubeIcon({ size = 16 }) {
      return h('svg', {
        viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, focusable: false,
      },
      h('g', { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M9 12.5H26.5V23.5H9a5.5 5.5 0 0 1 0-11Z', fill: '#F2F7FA', stroke: '#71869B', strokeWidth: 1.5 }),
        h('path', { d: 'M26 11.5h4.2a1.8 1.8 0 0 1 1.8 1.8v9.4a1.8 1.8 0 0 1-1.8 1.8H26Z', fill: '#EE8B3A', stroke: '#C96A22', strokeWidth: 1.2 }),
        h('path', { d: 'M29.4 13.6v8.8M31.3 13.6v8.8', stroke: '#D97727', strokeWidth: 0.9 }),
        h('rect', { x: 9.4, y: 14.3, width: 14.2, height: 7.4, rx: 0.9, fill: '#FFFFFF', stroke: '#BDCCD8', strokeWidth: 0.7 }),
        h('path', { d: 'M12.2 16v3.8M12.2 19.8H14', stroke: '#2F5E9E', strokeWidth: 1.15 }),
        h('circle', { cx: 17.5, cy: 17.9, r: 1.9, stroke: '#2F5E9E', strokeWidth: 1.15 }),
        h('path', { d: 'M18.8 19.2l1.3 1.3', stroke: '#2F5E9E', strokeWidth: 1.15 })))
    }

    function PanelIcon({ size = 16 }) {
      return h('span', { style: { display: 'inline-flex' } }, h(TubeIcon, { size }))
    }

    function loadJson(key) {
      try {
        const raw = window.localStorage.getItem(key)
        return raw ? JSON.parse(raw) : undefined
      } catch {
        return undefined
      }
    }

    function saveJson(key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)) } catch {
        // Best-effort client persistence.
      }
    }

    function newRunId() {
      try {
        if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
      } catch {
        // Fall through to a timestamp-based id.
      }
      return `${Date.now()}-${Math.random().toString(16).slice(2)}`
    }

    function runTextFromRemote(remote, fallback) {
      if (!remote || remote.ok !== true) throw new Error(remote?.error?.message || fallback)
      if (remote.value === undefined) throw new Error(fallback)
      const result = remote.value.result
      if (result.kind === 'error') throw new Error(result.text || fallback)
      return result.text || ''
    }

    function readInfo(text, fallback) {
      const base = /^BASE_URL=(.+)$/m.exec(text)?.[1]?.trim()
      const token = /^TOKEN=(.+)$/m.exec(text)?.[1]?.trim()
      if (!base || !token) throw new Error(fallback)
      return { base, token }
    }

    function workbenchLink(base, token, jobId, dir) {
      return `${base}/?job=${encodeURIComponent(jobId)}&dir=${encodeURIComponent(dir)}&token=${encodeURIComponent(token)}`
    }

    async function readJob(base, token, jobId, dir) {
      const url = `${base}/api/jobs/${encodeURIComponent(jobId)}?token=${encodeURIComponent(token)}&dir=${encodeURIComponent(dir)}`
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) return undefined
      const payload = await response.json()
      return payload.ok ? payload.job : undefined
    }

    function formatSavedTime(value) {
      if (!value) return ''
      return String(value).replace(/^\d{4}-\d{2}-\d{2} /, '')
    }

    function ZoomableImage({ src, alt, zoom = 1 }) {
      const viewportRef = React.useRef(null)
      const [box, setBox] = React.useState({ width: 0, height: 0 })
      const [natural, setNatural] = React.useState(null)

      React.useEffect(() => {
        setNatural(null)
        const node = viewportRef.current
        if (node) node.scrollTo(0, 0)
      }, [src])

      React.useEffect(() => {
        const node = viewportRef.current
        if (!node) return undefined
        const update = () => setBox({ width: node.clientWidth, height: node.clientHeight })
        update()
        if (typeof ResizeObserver !== 'undefined') {
          const observer = new ResizeObserver(update)
          observer.observe(node)
          return () => observer.disconnect()
        }
        window.addEventListener('resize', update)
        return () => window.removeEventListener('resize', update)
      }, [])

      const onLoad = event => {
        const image = event.currentTarget
        if (image.naturalWidth > 0 && image.naturalHeight > 0) {
          setNatural({ width: image.naturalWidth, height: image.naturalHeight })
        }
      }
      const fit = natural && box.width > 0 && box.height > 0
        ? Math.min(box.width / natural.width, box.height / natural.height)
        : 0
      const scale = fit * zoom

      return h('div', { className: 'sc-wb-zoomViewport', ref: viewportRef },
        fit > 0
          ? h('div', {
            className: 'sc-wb-zoomStage',
            style: { width: `${natural.width * scale}px`, height: `${natural.height * scale}px` },
          }, h('img', {
            className: 'sc-wb-zoomImg',
            src,
            alt,
            draggable: false,
            onLoad,
          }))
          : h('img', {
            className: 'sc-wb-zoomFit',
            src,
            alt,
            draggable: false,
            onLoad,
          }))
    }

    function WorkbenchPage(props) {
      const { base, token, jobId, dir, tx, onBack, pickDirectory } = props
      const [job, setJob] = React.useState(null)
      const [rows, setRows] = React.useState([])
      const [selected, setSelected] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState('')
      const [filter, setFilter] = React.useState('all')
      const [boxFilter, setBoxFilter] = React.useState('all')
      const [save, setSave] = React.useState({ inFlight: 0, lastSaved: '', errors: [] })
      const [exporting, setExporting] = React.useState(false)
      const [exportInfo, setExportInfo] = React.useState(null)
      const [exportError, setExportError] = React.useState('')
      const metaRef = React.useRef(new Map())
      const mounted = React.useRef(true)
      const query = `token=${encodeURIComponent(token)}&dir=${encodeURIComponent(dir)}`
      const jobUrl = `${base}/api/jobs/${encodeURIComponent(jobId)}?${query}`
      const saveUrl = index => `${base}/api/jobs/${encodeURIComponent(jobId)}/rows/${index}?${query}`
      const exportUrl = `${base}/api/jobs/${encodeURIComponent(jobId)}/export?${query}`

      React.useEffect(() => {
        function flushOnHide() {
          for (const [index, meta] of metaRef.current.entries()) {
            if (!meta.timer) continue
            clearTimeout(meta.timer)
            meta.timer = null
            try {
              navigator.sendBeacon(saveUrl(index), new Blob([JSON.stringify({ code: meta.code, action: 'edit' })], { type: 'application/json' }))
            } catch {
              // The normal save path remains available if beacons are unavailable.
            }
          }
        }
        window.addEventListener('pagehide', flushOnHide)
        window.addEventListener('beforeunload', flushOnHide)
        return () => {
          window.removeEventListener('pagehide', flushOnHide)
          window.removeEventListener('beforeunload', flushOnHide)
          flushOnHide()
          mounted.current = false
        }
      }, [])

      React.useEffect(() => {
        let cancelled = false
        let timer
        async function load() {
          setLoading(true)
          try {
            const response = await fetch(jobUrl, { cache: 'no-store' })
            const payload = await response.json()
            if (!payload.ok) throw new Error(payload.error || tx('wbLoadFailed'))
            if (cancelled) return
            const data = payload.job
            const nextRows = (data.rows || []).map(row => ({
              ...row,
              _rotation: Number(row.primaryRotation) || 0,
              _original: false,
              _zoom: 1,
            }))
            setJob(data)
            setRows(nextRows)
            metaRef.current.clear()
            for (const row of nextRows) {
              const meta = { generation: 0, timer: null, chain: Promise.resolve(), saveError: false, code: row.code || '' }
              metaRef.current.set(row.index, meta)
            }
            setSelected(previous => {
              if (previous !== null && nextRows.some(row => row.index === previous)) return previous
              const first = nextRows.find(row => !row.manual) || nextRows[0]
              return first ? first.index : null
            })
            setLoading(false)
            if (data.status === 'running') timer = setTimeout(load, 1200)
          } catch (caught) {
            if (!cancelled) {
              setError(caught?.message || tx('wbLoadFailed'))
              setLoading(false)
            }
          }
        }
        void load()
        return () => {
          cancelled = true
          if (timer) clearTimeout(timer)
        }
      }, [jobUrl])

      function ensureMeta(index) {
        let meta = metaRef.current.get(index)
        if (!meta) {
          meta = { generation: 0, timer: null, chain: Promise.resolve(), saveError: false, code: '' }
          metaRef.current.set(index, meta)
        }
        return meta
      }

      function setRowCode(index, value) {
        setRows(previous => previous.map(row => row.index === index ? { ...row, code: value } : row))
      }

      function scheduleSave(index, value) {
        const meta = ensureMeta(index)
        meta.code = value
        meta.generation += 1
        clearTimeout(meta.timer)
        meta.timer = setTimeout(() => {
          meta.timer = null
          void saveRow(index, 'edit', meta.generation).catch(() => {})
        }, 500)
      }

      function flushSave(index) {
        const meta = ensureMeta(index)
        if (!meta.timer) return
        clearTimeout(meta.timer)
        meta.timer = null
        void saveRow(index, 'edit', meta.generation).catch(() => {})
      }

      function saveRow(index, action, generation) {
        const meta = ensureMeta(index)
        const code = meta.code
        meta.saveError = false
        setSave(previous => ({
          ...previous,
          inFlight: previous.inFlight + 1,
          errors: previous.errors.filter(item => item !== index),
        }))
        const run = async () => {
          try {
            const response = await fetch(saveUrl(index), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ code, action }),
              keepalive: true,
            })
            const payload = await response.json()
            if (!payload.ok) throw new Error(payload.error || tx('wbSaveFailed'))
            if (meta.generation === generation) {
              meta.code = payload.row.code
              setRows(previous => previous.map(row => row.index === index ? {
                ...row,
                code: payload.row.code,
                manual: payload.row.manual,
                manualAt: payload.row.manualAt,
                recordCheck: payload.row.recordCheck,
                status: payload.row.status,
              } : row))
            }
            setJob(previous => previous ? { ...previous, counts: payload.counts, exportedAt: '' } : previous)
            setExportInfo(null)
            setExportError('')
            setSave(previous => ({
              ...previous,
              inFlight: Math.max(0, previous.inFlight - 1),
              lastSaved: formatSavedTime(payload.savedAt),
              errors: previous.errors.filter(item => item !== index),
            }))
            return payload
          } catch (caught) {
            meta.saveError = true
            setSave(previous => ({
              ...previous,
              inFlight: Math.max(0, previous.inFlight - 1),
              errors: [...new Set([...previous.errors, index])],
            }))
            throw caught
          }
        }
        meta.chain = meta.chain.catch(() => {}).then(run)
        return meta.chain
      }

      function retryFailed() {
        for (const [index, meta] of metaRef.current.entries()) {
          if (!meta.saveError) continue
          meta.generation += 1
          void saveRow(index, 'edit', meta.generation).catch(() => {})
        }
      }

      async function confirmRow(index) {
        const meta = ensureMeta(index)
        clearTimeout(meta.timer)
        meta.timer = null
        meta.generation += 1
        try {
          await saveRow(index, 'confirm', meta.generation)
          selectNext(index)
        } catch {
          // saveRow surfaces the failure in the header and row marker.
        }
      }

      const boxes = [...new Set(rows.map(row => row.boxName).filter(Boolean))]
      const counts = job?.counts
      const pending = rows.filter(row => !row.manual).length
      const reviewed = rows.length - pending
      const selectedBoxRows = boxFilter === 'all' ? rows : rows.filter(row => row.boxName === boxFilter)
      const selectedPending = selectedBoxRows.filter(row => !row.manual).length
      const reviewComplete = selectedBoxRows.length > 0 && selectedPending === 0 && job?.status === 'done'
      const visibleRows = rows.filter(row => {
        if (boxFilter !== 'all' && row.boxName !== boxFilter) return false
        if (filter === 'unreviewed') return !row.manual
        if (filter === 'reviewed') return Boolean(row.manual)
        if (filter === 'needsReview') return row.status === '需复核' || row.status === '未识别'
        if (filter === 'unrecognized') return row.status === '未识别'
        if (filter === 'modified') return Boolean(row.modified) || row.manual === '已修改'
        if (filter === 'confirmed') return row.manual === '已确认'
        return true
      })
      const current = rows.find(row => row.index === selected) || null
      const filterOptions = [
        ['all', tx('wbAll')],
        ['unreviewed', tx('wbUnreviewed')],
        ['reviewed', tx('wbReviewed')],
        ['needsReview', tx('wbNeedsReview')],
        ['unrecognized', tx('wbUnrecognized')],
        ['modified', tx('wbModified')],
        ['confirmed', tx('wbConfirmed')],
      ]

      const statusClass = value => value === '已识别' ? 'ok' : value === '未识别' ? 'danger' : 'warn'
      const confidenceClass = value => {
        const text = String(value ?? '').toLowerCase()
        if (text === '高' || text === 'high') return 'confidence-high'
        if (text === '中' || text === 'medium') return 'confidence-mid'
        if (text === '低' || text === 'low') return 'confidence-low'
        return ''
      }
      const reviewBadges = row => {
        const badges = []
        if (row.manual) {
          badges.push(h('span', { key: 'reviewed', className: 'sc-wb-badge reviewed' }, tx('wbReviewed')))
          if (row.manual === '已确认') badges.push(h('span', { key: 'confirmed', className: 'sc-wb-badge confirmed' }, tx('wbConfirmed')))
          if (row.modified || row.manual === '已修改') badges.push(h('span', { key: 'modified', className: 'sc-wb-badge modified' }, tx('wbModified')))
        } else {
          badges.push(h('span', { key: 'pending', className: 'sc-wb-badge pending' }, tx('wbPending')))
        }
        if (row.status) badges.push(h('span', { key: 'status', className: `sc-wb-badge ${statusClass(row.status)}` }, row.status))
        if (row.confidence) badges.push(h('span', { key: 'confidence', className: `sc-wb-badge ${confidenceClass(row.confidence)}` }, `${tx('wbConfidence')} ${row.confidence}`))
        return badges
      }

      function selectNext(index) {
        const currentRows = visibleRows
        const at = currentRows.findIndex(row => row.index === index)
        const next = at < 0 ? currentRows[0] : currentRows[Math.min(currentRows.length - 1, at + 1)]
        if (next && next.index !== index) setSelected(next.index)
      }

      function step(index, delta) {
        const at = visibleRows.findIndex(row => row.index === index)
        if (at < 0) return
        const next = visibleRows[Math.max(0, Math.min(visibleRows.length - 1, at + delta))]
        if (next) setSelected(next.index)
      }

      React.useEffect(() => {
        function onKeyDown(event) {
          if (event.metaKey || event.ctrlKey || event.altKey) return
          const target = event.target
          if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
          if (!current) return
          if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault()
            step(current.index, -1)
          } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault()
            step(current.index, 1)
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [current, visibleRows])

      React.useEffect(() => {
        if (loading || !current) return
        if (visibleRows.some(row => row.index === current.index)) return
        const first = visibleRows[0]
        setSelected(first ? first.index : null)
      }, [filter, boxFilter, rows, selected, loading])

      async function flushAllSaves() {
        const chains = []
        for (const [index, meta] of metaRef.current.entries()) {
          if (meta.timer || meta.saveError) {
            if (meta.timer) { clearTimeout(meta.timer); meta.timer = null }
            chains.push(saveRow(index, 'edit', meta.generation).catch(() => {}))
          } else {
            chains.push(meta.chain.catch(() => {}))
          }
        }
        await Promise.all(chains)
      }

      async function leaveWorkbench() {
        if (exporting) return
        await flushAllSaves()
        if ([...metaRef.current.values()].some(meta => meta.saveError)) {
          setExportError(tx('wbLeaveBlocked'))
          return
        }
        onBack()
      }

      async function exportCsv() {
        if (exporting || !reviewComplete) return
        setExporting(true)
        setExportError('')
        try {
          await flushAllSaves()
          if ([...metaRef.current.values()].some(meta => meta.saveError)) {
            throw new Error(tx('wbLeaveBlocked'))
          }
          const destination = await pickDirectory()
          if (!destination) return
          const response = await fetch(exportUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ destDir: destination, ...(boxFilter !== 'all' ? { boxName: boxFilter } : {}) }),
          })
          const payload = await response.json()
          if (!payload.ok) throw new Error(payload.error || tx('wbExportFailed'))
          setExportInfo(payload)
          setJob(previous => previous ? { ...previous, exportedAt: payload.exportedAt, counts: payload.counts } : previous)
        } catch (caught) {
          setExportError(caught?.message || tx('wbExportFailed'))
        } finally {
          setExporting(false)
        }
      }

      if (loading) {
        return h('div', { className: 'sc-wb' },
          h('style', null, CSS),
          h('div', { className: 'sc-wb-head' },
            h('button', { type: 'button', className: 'sc-ocr-button', onClick: () => { void leaveWorkbench() } }, tx('wbBack')),
            h('strong', { className: 'sc-wb-title' }, tx('wbTitle'))),
          h('div', { className: 'sc-wb-center' }, tx('wbLoading')))
      }
      if (error && !job) {
        return h('div', { className: 'sc-wb' },
          h('style', null, CSS),
          h('div', { className: 'sc-wb-head' },
            h('button', { type: 'button', className: 'sc-ocr-button', onClick: () => { void leaveWorkbench() } }, tx('wbBack')),
            h('strong', { className: 'sc-wb-title' }, tx('wbTitle'))),
          h('div', { className: 'sc-ocr-error', role: 'alert', style: { margin: 20 } }, error))
      }


      const head = h('div', { className: 'sc-wb-head' },
        h('button', { type: 'button', className: 'sc-ocr-button', onClick: () => { void leaveWorkbench() } }, tx('wbBack')),
        h('div', { className: 'sc-wb-headMain' },
          h('strong', { className: 'sc-wb-title' }, tx('wbTitle')),
          h('div', { className: 'sc-wb-headCounts' },
            `${tx('wbReviewed')} ${reviewed}/${rows.length}`,
            counts ? `，${tx('wbPending')} ${counts.pending} 条` : '',
            counts ? `，${tx('wbConfirmed')} ${counts.confirmed} 条，${tx('wbModified')} ${counts.modified} 条` : ''),
          h('div', { className: 'sc-wb-boxes' },
            h('label', { className: 'sc-wb-boxLabel', htmlFor: 'sc-wb-box' }, tx('wbBox')),
            h('select', {
              id: 'sc-wb-box',
              className: 'sc-wb-select',
              value: boxFilter,
              onChange: event => setBoxFilter(event.target.value),
            },
            h('option', { value: 'all' }, `${tx('wbAllBoxes')} (${rows.length})`),
            boxes.map(box => h('option', { key: box, value: box },
              `${box} (${rows.filter(row => row.boxName === box).length})`))))),
        h('div', { className: 'sc-wb-headActions' },
          h('button', {
            type: 'button',
            className: 'sc-ocr-button',
            disabled: !save.errors.length,
            title: tx('wbRetry'),
            'aria-live': 'polite',
            onClick: retryFailed,
          }, save.errors.length ? `${tx('wbSaveFailed')} ${save.errors.length}` : (
            save.inFlight > 0 ? tx('wbSaving') : (save.lastSaved ? `${tx('wbSaved')} ${save.lastSaved}` : '')
          )),
          h('button', {
            type: 'button',
            className: 'sc-ocr-button primary',
            disabled: !reviewComplete || exporting,
            title: reviewComplete ? tx('wbExportHint') : tx('wbExportBlocked'),
            onClick: () => { void exportCsv() },
          }, exporting ? tx('wbExporting') : (reviewComplete ? tx('wbExport') : `${tx('wbUnreviewed')} ${selectedPending}`))))

      const sidebar = h('aside', { className: 'sc-wb-side' },
        h('div', { className: 'sc-wb-filters' },
          h('div', { className: 'sc-wb-chips' },
            filterOptions.map(([value, label]) => h('button', {
              key: value,
              type: 'button',
              className: 'sc-wb-chip',
              'aria-pressed': String(filter === value),
              onClick: () => setFilter(value),
            }, label)))),
        h('div', { className: 'sc-wb-list', role: 'listbox', 'aria-label': tx('wbList') },
          visibleRows.length === 0
            ? h('div', { className: 'sc-wb-empty' }, tx('wbNone'))
            : visibleRows.map(row => h('button', {
              key: row.index,
              type: 'button',
              className: 'sc-wb-item',
              role: 'option',
              'aria-current': String(row.index === selected),
              'aria-selected': String(row.index === selected),
              onClick: () => setSelected(row.index),
            },
            h('span', { className: 'sc-wb-itemTop' },
              h('span', { className: 'sc-wb-boxBadge' }, row.boxName || tx('wbNoBox')),
              h('span', { className: 'sc-wb-coord' }, row.slot || ''),
              ...reviewBadges(row)),
            h('span', { className: 'sc-wb-itemCode' }, row.code || tx('wbUnrecognized'))))))

      let reviewContent = null
      let visual = null
      let detail = null
      if (current) {
        const crops = current.images?.crops || []
        const originalUrl = current.images?.original || ''
        const showingOriginal = (current._original && Boolean(originalUrl)) || crops.length === 0
        const crop = !showingOriginal && crops.find(item => Number(item.rotation) === Number(current._rotation))
        const imageUrl = showingOriginal
          ? (originalUrl || crop?.url || crops[0]?.url || '')
          : (crop?.url || crops[0]?.url || originalUrl || '')
        const zoom = Math.min(4, Math.max(1, Number(current._zoom) || 1))
        const setZoom = value => setRows(previous => previous.map(row => row.index === current.index ? { ...row, _zoom: Math.min(4, Math.max(1, value)) } : row))
        const zoomBy = value => setZoom(zoom + value)
        visual = h('div', { className: 'sc-wb-visual' },
          h('div', { className: 'sc-wb-visualHead' },
            h('span', { className: 'sc-wb-boxBadge' }, current.boxName || tx('wbNoBox')),
            h('span', { className: 'sc-wb-coord' }, current.slot || ''),
            h('span', { className: 'sc-wb-spacer' }),
            h('span', { className: 'sc-wb-file' }, current.imagePath || current.archive || '')),
          h('div', { className: 'sc-wb-imageWrap' },
            imageUrl
              ? h(ZoomableImage, { src: imageUrl, alt: tx('wbImageAlt'), zoom })
              : h('span', { className: 'sc-wb-empty' }, tx('wbNoImage'))),
          h('div', { className: 'sc-wb-visualBar' },
            h('span', { className: 'sc-wb-barLabel' }, tx('wbImages')),
            h('div', { className: 'sc-wb-thumbs' },
              originalUrl
                ? h('button', {
                  type: 'button',
                  className: 'sc-wb-thumb',
                  'aria-pressed': String(showingOriginal),
                  title: tx('wbOriginal'),
                  onClick: () => setRows(previous => previous.map(row => row.index === current.index ? { ...row, _original: true } : row)),
                }, h('img', { src: originalUrl, alt: tx('wbOriginal'), draggable: false, loading: 'lazy' }), h('span', null, tx('wbOriginal')))
                : null,
              crops.map(cropItem => h('button', {
                key: cropItem.rotation,
                type: 'button',
                className: 'sc-wb-thumb',
                'aria-pressed': String(!showingOriginal && Number(cropItem.rotation) === Number(current._rotation)),
                title: `${tx('wbCrop')} ${cropItem.rotation}°`,
                onClick: () => setRows(previous => previous.map(row => row.index === current.index ? { ...row, _rotation: Number(cropItem.rotation), _original: false } : row)),
              }, h('img', { src: cropItem.url, alt: `${tx('wbCrop')} ${cropItem.rotation}°`, draggable: false, loading: 'lazy' }), h('span', null, `${tx('wbCrop')} ${cropItem.rotation}°`)))),
            h('div', { className: 'sc-wb-zoom' },
              h('span', { className: 'sc-wb-barLabel' }, tx('wbZoom')),
              h('button', {
                type: 'button',
                className: 'sc-wb-rot',
                title: tx('wbZoomOut'),
                'aria-label': tx('wbZoomOut'),
                disabled: zoom <= 1,
                onClick: () => zoomBy(-0.25),
              }, '−'),
              h('span', { className: 'sc-wb-zoomValue' }, `${Math.round(zoom * 100)}%`),
              h('button', {
                type: 'button',
                className: 'sc-wb-rot',
                title: tx('wbZoomIn'),
                'aria-label': tx('wbZoomIn'),
                disabled: zoom >= 4,
                onClick: () => zoomBy(0.25),
              }, '+'),
              h('button', {
                type: 'button',
                className: 'sc-wb-fit',
                title: tx('wbFit'),
                disabled: zoom === 1,
                onClick: () => setZoom(1),
              }, tx('wbFit')))))
        const metaParts = []
        if (current.recordCheck === '原记录为空') metaParts.push(`${tx('wbRecord')}：${tx('wbEmpty')}`)
        else if (current.recordCheck) metaParts.push(`${tx('wbRecord')}：${current.recordCode || tx('wbEmpty')}，${tx('wbRecordCheck')}：${current.recordCheck}`)
        if (current.notes) metaParts.push(`${tx('wbNotes')}：${current.notes}`)
        const metaText = metaParts.join('；')
        detail = h('div', { className: 'sc-wb-detail' },
          h('div', { className: 'sc-wb-detailBadges' },
            ...reviewBadges(current),
            save.errors.includes(current.index) ? h('span', { className: 'sc-wb-badge danger' }, tx('wbSaveFailed')) : null),
          h('label', { className: 'sc-ocr-label', htmlFor: 'sc-wb-code' }, tx('wbCode')),
          h('input', {
            id: 'sc-wb-code',
            className: 'sc-wb-code',
            value: current.code || '',
            autoComplete: 'off',
            spellCheck: false,
            onChange: event => {
              const value = event.target.value
              setRowCode(current.index, value)
              scheduleSave(current.index, value)
            },
            onBlur: () => flushSave(current.index),
            onKeyDown: event => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void confirmRow(current.index)
              }
            },
          }),
          h('div', { className: 'sc-wb-candidates' },
            (current.candidates || []).map(value => h('button', {
              key: value,
              type: 'button',
              className: 'sc-wb-chip',
              'aria-pressed': String(value === current.code),
              onClick: () => {
                setRowCode(current.index, value)
                const meta = ensureMeta(current.index)
                meta.code = value
                meta.generation += 1
                clearTimeout(meta.timer)
                meta.timer = null
                void saveRow(current.index, 'edit', meta.generation).catch(() => {})
              },
            }, value))),
          h('div', { className: 'sc-wb-meta' }, metaText),
          h('div', { className: 'sc-wb-detailActions' },
            h('button', {
              type: 'button',
              className: 'sc-ocr-button primary',
              disabled: !current.code,
              onClick: () => { void confirmRow(current.index) },
            }, tx('wbConfirm')),
            h('button', {
              type: 'button',
              className: 'sc-ocr-button',
              disabled: visibleRows.length < 2,
              onClick: () => step(current.index, -1),
            }, tx('wbPrevious')),
            h('button', {
              type: 'button',
              className: 'sc-ocr-button',
              disabled: visibleRows.length < 2,
              onClick: () => step(current.index, 1),
            }, tx('wbNext'))))
      }
      reviewContent = current
        ? h(React.Fragment, null, visual, detail)
        : h('div', { className: 'sc-wb-center' }, tx('wbNone'))
      const review = h('section', { className: 'sc-wb-review' }, reviewContent)

      return h('div', { className: 'sc-wb' },
        h('style', null, CSS),
        head,
        exportInfo || exportError
          ? h('div', { className: exportError ? 'sc-ocr-error' : 'sc-wb-export', role: exportError ? 'alert' : 'status' },
            exportError || `${tx('wbExported')} ${exportInfo.exportPath}`)
          : null,
        job?.warnings?.length
          ? h('details', { className: 'sc-wb-warnings' },
            h('summary', null, `${tx('warnings')} ${job.warnings.length}`),
            job.warnings.map((warning, index) => h('div', { key: index }, warning)))
          : null,
        h('div', { className: 'sc-wb-body' }, sidebar, review))
    }


    function MainPage(props) {
      const { t, pickDirectory, createWorkspace, createSession, runCommand, useSessions } = props
      const tx = typeof t === 'function' ? t : key => key
      const activeSessionId = typeof useSessions === 'function'
        ? useSessions(state => {
          const entries = Object.values(state?.byId ?? {})
          const active = entries.find(session => (session?.retainedBy?.mainView ?? 0) > 0)
          return (active ?? entries[0])?.id
        })
        : undefined
      const [dirText, setDirText] = React.useState(() => loadJson(LAST_DIR_KEY)?.path ?? '')
      const [busy, setBusy] = React.useState(false)
      const [cancelling, setCancelling] = React.useState(false)
      const [keyInput, setKeyInput] = React.useState('')
      const [provider, setProvider] = React.useState('dsh')
      const [providerBusy, setProviderBusy] = React.useState(false)
      const [statusRefresh, setStatusRefresh] = React.useState(0)
      const [keyStatus, setKeyStatus] = React.useState('unknown')
      const [keyBusy, setKeyBusy] = React.useState(false)
      const [keyError, setKeyError] = React.useState('')
      const [error, setError] = React.useState('')
      const [progress, setProgress] = React.useState(null)
      const [result, setResult] = React.useState(null)
      const [lastWorkbench, setLastWorkbench] = React.useState(() => loadJson(LAST_WORKBENCH_KEY))
      const [base, setBase] = React.useState(lastWorkbench?.base ?? '')
      const [token, setToken] = React.useState(lastWorkbench?.token ?? '')
      const [runId, setRunId] = React.useState('')
      const [sessionId, setSessionId] = React.useState('')
      const [view, setView] = React.useState('setup')
      const [workbenchTarget, setWorkbenchTarget] = React.useState(null)
      const [lastRun, setLastRun] = React.useState(() => loadJson(LAST_RUN_KEY))
      const [archives, setArchives] = React.useState([])
      const [selectedArchives, setSelectedArchives] = React.useState([])
      const [archiveLoading, setArchiveLoading] = React.useState(false)
      const [archiveError, setArchiveError] = React.useState('')
      const [archiveScannedPath, setArchiveScannedPath] = React.useState('')
      const mounted = React.useRef(true)
      const baseId = React.useId()
      const dirInputId = `${baseId}-directory`
      const keyInputId = `${baseId}-api-key`

      React.useEffect(() => () => { mounted.current = false }, [])
      React.useEffect(() => {
        if (!activeSessionId) {
          setKeyStatus('unknown')
          return undefined
        }
        let cancelled = false
        setKeyStatus('checking')
        setKeyError('')
        void (async () => {
          try {
            const text = await runTextFromRemote(
              await runCommand(activeSessionId, '/sample_code_ocr_status'),
              tx('keyFailed'),
            )
            if (cancelled || !mounted.current) return
            if (/RECOGNITION=dsh/.test(text)) {
              setProvider('dsh')
              setKeyStatus('dsh')
              setKeyError('')
            } else if (/RECOGNITION=qwen_ready/.test(text)) {
              setProvider('qwen')
              setKeyStatus('ready')
              setKeyError('')
            } else if (/RECOGNITION=qwen_missing/.test(text)) {
              setProvider('qwen')
              setKeyStatus('missing')
              setKeyError('')
            } else if (/RECOGNITION=qwen_invalid/.test(text)) {
              setProvider('qwen')
              setKeyStatus('invalid')
              setKeyError(text.replace(/^[\s\S]*?RECOGNITION=qwen_invalid\s*/, '').trim() || tx('qwenKeyFailed'))
            } else {
              setProvider('qwen')
              setKeyStatus('missing')
            }
          } catch (caught) {
            if (!cancelled && mounted.current) {
              setKeyStatus('unknown')
              setKeyError(caught?.message || '')
            }
          }
        })()
        return () => { cancelled = true }
      }, [activeSessionId, statusRefresh])

      async function changeProvider(next) {
        if (providerBusy || busy || next === provider || !activeSessionId) return
        setProviderBusy(true)
        setKeyError('')
        try {
          const text = await runTextFromRemote(
            await runCommand(activeSessionId, `/sample_code_ocr_provider_set ${next}`),
            tx('providerFailed'),
          )
          if (!new RegExp(`PROVIDER=${next}`).test(text)) throw new Error(tx('providerFailed'))
          setProvider(next)
          setKeyInput('')
          setStatusRefresh(value => value + 1)
        } catch (caught) {
          setKeyError(caught?.message || tx('providerFailed'))
        } finally {
          setProviderBusy(false)
        }
      }

      async function saveKey() {
        const apiKey = keyInput.trim()
        const failureText = tx('qwenKeyFailed')
        if (!apiKey) { setKeyError(tx('qwenKeyRequired')); return }
        if (!activeSessionId) { setKeyError(tx('keyNoSession')); return }
        setKeyBusy(true)
        setKeyError('')
        try {
          const text = await runTextFromRemote(
            await runCommand(activeSessionId, `/sample_code_ocr_qwen_set ${apiKey}`),
            failureText,
          )
          if (!/QWEN_OCR=ready/.test(text)) throw new Error(failureText)
          setKeyInput('')
          setKeyStatus('ready')
        } catch (caught) {
          setKeyError(caught?.message || failureText)
        } finally {
          setKeyBusy(false)
        }
      }
      React.useEffect(() => {
        if (lastRun?.status !== 'running' || !lastRun.base || !lastRun.token || !lastRun.runId) return undefined
        let cancelled = false
        void (async () => {
          const job = await readJob(lastRun.base, lastRun.token, lastRun.runId, lastRun.dir)
          if (cancelled || !mounted.current || !job) return
          setBase(lastRun.base)
          setToken(lastRun.token)
          setRunId(lastRun.runId)
          setSessionId(lastRun.sessionId || '')
          if (job.status === 'running') {
            setBusy(true)
            setProgress({ ...(job.progress || {}), status: 'running', liveUrl: '' })
          } else if (job.status === 'done') {
            const libraryJob = await readJob(lastRun.base, lastRun.token, LIBRARY_ID, lastRun.dir)
            const nextResult = {
              jobId: LIBRARY_ID,
              dir: lastRun.dir,
              mainCsv: libraryJob?.mainCsv || '',
              counts: libraryJob?.counts || null,
              warnings: libraryJob?.warnings || [],
              workbenchUrl: workbenchLink(lastRun.base, lastRun.token, LIBRARY_ID, lastRun.dir),
            }
            setResult(nextResult)
            setProgress({ phase: 'done', processed: libraryJob?.counts?.total ?? libraryJob?.rows?.length ?? 0, total: libraryJob?.counts?.total ?? libraryJob?.rows?.length ?? 0, current: null, status: 'done' })
            const completed = { ...lastRun, status: 'done', finishedAt: Date.now() }
            saveJson(LAST_RUN_KEY, completed)
            setLastRun(completed)
            const saved = { jobId: LIBRARY_ID, dir: lastRun.dir, base: lastRun.base, token: lastRun.token, sessionId: lastRun.sessionId || '', savedAt: Date.now() }
            saveJson(LAST_WORKBENCH_KEY, saved)
            setLastWorkbench(saved)
          } else {
            const paused = { ...lastRun, status: 'paused', updatedAt: Date.now() }
            saveJson(LAST_RUN_KEY, paused)
            setLastRun(paused)
          }
        })()
        return () => { cancelled = true }
      }, [])

      React.useEffect(() => {
        const status = progress?.status
        if (!busy || result || !base || !token || !runId) return undefined
        if (!['done', 'error', 'cancelled'].includes(status)) return undefined
        const targetDir = lastRun?.dir || dirText.trim()
        if (!targetDir) return undefined
        let cancelled = false
        void (async () => {
          if (status !== 'done') {
            const paused = { ...(lastRun || { runId, dir: targetDir, options: {} }), status: 'paused', updatedAt: Date.now() }
            saveJson(LAST_RUN_KEY, paused)
            if (!cancelled && mounted.current) {
              setLastRun(paused)
              setBusy(false)
              setCancelling(false)
              if (status === 'error') setError(progress?.error || tx('startFailed'))
            }
            return
          }
          const job = await readJob(base, token, LIBRARY_ID, targetDir)
          if (cancelled || !mounted.current || !job) return
          const nextResult = {
            jobId: LIBRARY_ID,
            dir: targetDir,
            mainCsv: job.mainCsv || '',
            counts: job.counts || null,
            warnings: job.warnings || [],
            workbenchUrl: workbenchLink(base, token, LIBRARY_ID, targetDir),
          }
          setResult(nextResult)
          setProgress({ phase: 'done', processed: job.counts?.total ?? job.rows?.length ?? 0, total: job.counts?.total ?? job.rows?.length ?? 0, current: null, status: 'done' })
          const completed = { ...(lastRun || { runId, dir: targetDir, options: {} }), status: 'done', finishedAt: Date.now() }
          saveJson(LAST_RUN_KEY, completed)
          setLastRun(completed)
          const saved = { jobId: LIBRARY_ID, dir: targetDir, base, token, sessionId: lastRun?.sessionId || sessionId, savedAt: Date.now() }
          saveJson(LAST_WORKBENCH_KEY, saved)
          setLastWorkbench(saved)
          setBusy(false)
        })()
        return () => { cancelled = true }
      }, [progress?.status, progress?.error, busy, result])

      React.useEffect(() => {
        if (!busy || !base || !token || !runId) return undefined
        let stopped = false
        const poll = async () => {
          try {
            const response = await fetch(`${base}/api/progress?job=${encodeURIComponent(runId)}&token=${encodeURIComponent(token)}`, { cache: 'no-store' })
            if (!response.ok) return
            const payload = await response.json()
            if (!stopped && mounted.current && payload.ok) {
              setProgress({ ...payload.progress, status: payload.status, error: payload.error || '', liveUrl: payload.liveUrl || '' })
            }
          } catch {
            // The next tick retries; the command promise is still authoritative.
          }
        }
        void poll()
        const timer = setInterval(poll, 400)
        return () => { stopped = true; clearInterval(timer) }
      }, [busy, base, token, runId])

      React.useEffect(() => {
        const target = dirText.trim()
        if (view !== 'setup' || target === '' || !activeSessionId) {
          setArchives([])
          setSelectedArchives([])
          setArchiveLoading(false)
          setArchiveError('')
          setArchiveScannedPath('')
          return undefined
        }
        let cancelled = false
        setArchiveLoading(true)
        setArchiveError('')
        const timer = setTimeout(async () => {
          try {
            const text = await runTextFromRemote(
              await runCommand(activeSessionId, `/sample_code_ocr_list_archives ${JSON.stringify({ path: target })}`),
              tx('archivesError'),
            )
            if (cancelled || !mounted.current) return
            const first = text.indexOf('{')
            const last = text.lastIndexOf('}')
            const parsed = first >= 0 && last > first ? JSON.parse(text.slice(first, last + 1)) : undefined
            if (!parsed || !Array.isArray(parsed.archives)) throw new Error(tx('archivesError'))
            const list = parsed.archives.filter(item => item && typeof item.path === 'string')
            setArchives(list)
            setSelectedArchives(list.filter(item => item.status !== 'reviewed').map(item => item.path))
            setArchiveScannedPath(target)
          } catch (caught) {
            if (!cancelled && mounted.current) {
              setArchives([])
              setSelectedArchives([])
              setArchiveError(caught?.message || tx('archivesError'))
            }
          } finally {
            if (!cancelled && mounted.current) setArchiveLoading(false)
          }
        }, 350)
        return () => {
          cancelled = true
          clearTimeout(timer)
        }
      }, [activeSessionId, dirText, view])

      function toggleArchive(path, checked) {
        setSelectedArchives(previous => checked
          ? [...new Set([...previous, path])]
          : previous.filter(item => item !== path))
      }

      function toggleAllArchives(checked) {
        setSelectedArchives(checked ? archives.map(item => item.path) : [])
      }

      async function chooseDirectory() {
        if (busy) return
        try {
          const selected = await pickDirectory()
          if (selected) {
            setDirText(selected)
            saveJson(LAST_DIR_KEY, { path: selected })
            setError('')
          }
        } catch (caught) {
          setError(tx('pickFailed', { message: caught?.message || 'unknown' }))
        }
      }

      async function executeRecognition({ directory, resumeRun, archiveSelection }) {
        if (busy) return
        setBusy(true)
        setCancelling(false)
        setError('')
        setProgress(null)
        setResult(null)
        setBase('')
        setToken('')
        setRunId('')
        setSessionId('')
        let runState
        try {
          const selectedDirectory = cleanInputPath(directory)
          const zipInput = isZipPath(selectedDirectory)
          const workspace = await createWorkspace(zipInput ? parentDirectory(selectedDirectory) : selectedDirectory)
          const session = await createSession(workspace.workspaceId)
          if (!session) throw new Error(tx('startFailed'))
          if (mounted.current) setSessionId(session)
          const infoText = await runTextFromRemote(
            await runCommand(session, '/sample_code_ocr_workbench_info'),
            tx('infoFailed'),
          )
          const info = readInfo(infoText, tx('infoFailed'))
          const nextRunId = resumeRun?.runId || newRunId()
          const chosenArchives = Array.isArray(archiveSelection) && archiveSelection.length > 0
            ? archiveSelection
            : [zipInput ? selectedDirectory : workspace.path]
          const options = resumeRun?.options
            ? { ...resumeRun.options, runId: nextRunId }
            : { archives: chosenArchives, details: true, runId: nextRunId, library: true }
          runState = {
            runId: nextRunId,
            dir: workspace.path,
            options,
            status: 'running',
            base: info.base,
            token: info.token,
            sessionId: session,
            startedAt: resumeRun?.startedAt ?? Date.now(),
          }
          saveJson(LAST_RUN_KEY, runState)
          if (mounted.current) {
            setLastRun(runState)
            setBase(info.base)
            setToken(info.token)
            setRunId(nextRunId)
            setProgress({ phase: 'scan', processed: 0, total: 0, current: null, status: 'running' })
          }
          const lineArgs = resumeRun ? { ...options, resume: true } : options
          const line = `/sample_code_ocr ${JSON.stringify(lineArgs)}`
          await runTextFromRemote(await runCommand(session, line), tx('startFailed'))
          const job = await readJob(info.base, info.token, LIBRARY_ID, workspace.path)
          if (!mounted.current) return
          const nextResult = {
            jobId: LIBRARY_ID,
            dir: workspace.path,
            mainCsv: job?.mainCsv ?? '',
            counts: job?.counts ?? null,
            warnings: job?.warnings ?? [],
            workbenchUrl: workbenchLink(info.base, info.token, LIBRARY_ID, workspace.path),
          }
          setResult(nextResult)
          setProgress({ phase: 'done', processed: job?.counts?.total ?? job?.rows?.length ?? 0, total: job?.counts?.total ?? job?.rows?.length ?? 0, current: null, status: 'done' })
          const saved = { jobId: LIBRARY_ID, dir: workspace.path, base: info.base, token: info.token, sessionId: session, savedAt: Date.now() }
          saveJson(LAST_DIR_KEY, { path: workspace.path })
          saveJson(LAST_WORKBENCH_KEY, saved)
          setLastWorkbench(saved)
          if (dirText !== workspace.path) setDirText(workspace.path)
          setWorkbenchTarget({ base: info.base, token: info.token, jobId: LIBRARY_ID, dir: workspace.path })
          setView('workbench')
          const completedRun = { ...runState, status: 'done', finishedAt: Date.now() }
          saveJson(LAST_RUN_KEY, completedRun)
          setLastRun(completedRun)
        } catch (caught) {
          if (runState) {
            const pausedRun = { ...runState, status: 'paused', updatedAt: Date.now() }
            saveJson(LAST_RUN_KEY, pausedRun)
            if (mounted.current) setLastRun(pausedRun)
          }
          if (mounted.current) setError(caught?.message || tx('startFailed'))
        } finally {
          if (mounted.current) {
            setBusy(false)
            setCancelling(false)
          }
        }
      }

      const keyReady = keyStatus === 'ready' || keyStatus === 'dsh'

      async function handleRun(event) {
        event.preventDefault()
        if (busy) return
        if (!keyReady) { setError(tx('qwenKeyRequired')); return }
        const directory = dirText.trim()
        if (!directory) { setError(tx('dirRequired')); return }
        if (selectedArchives.length === 0) { setError(tx('archivesNeedOne')); return }
        await executeRecognition({ directory, archiveSelection: selectedArchives })
      }

      async function handleResume() {
        if (busy || !lastRun || lastRun.status === 'done') return
        const directory = lastRun.dir
        if (!directory) return
        setDirText(directory)
        await executeRecognition({ directory, resumeRun: lastRun })
      }

      async function openLastWorkbench() {
        if (busy || !lastWorkbench) return
        setBusy(true)
        setError('')
        try {
          const workspace = await createWorkspace(lastWorkbench.dir)
          const session = await createSession(workspace.workspaceId)
          if (!session) throw new Error(tx('startFailed'))
          const infoText = await runTextFromRemote(
            await runCommand(session, '/sample_code_ocr_workbench_info'),
            tx('infoFailed'),
          )
          const info = readInfo(infoText, tx('infoFailed'))
          if (!mounted.current) return
          setSessionId(session)
          setBase(info.base)
          setToken(info.token)
          setWorkbenchTarget({ base: info.base, token: info.token, jobId: LIBRARY_ID, dir: lastWorkbench.dir })
          setView('workbench')
          const saved = { jobId: LIBRARY_ID, dir: lastWorkbench.dir, base: info.base, token: info.token, sessionId: session, savedAt: Date.now() }
          saveJson(LAST_WORKBENCH_KEY, saved)
          setLastWorkbench(saved)
        } catch (caught) {
          if (mounted.current) setError(caught?.message || tx('infoFailed'))
        } finally {
          if (mounted.current) setBusy(false)
        }
      }

      async function handleCancel() {
        if (!busy || !sessionId || !runId || cancelling) return
        setCancelling(true)
        try {
          await runTextFromRemote(
            await runCommand(sessionId, `/sample_code_ocr_cancel ${runId}`),
            tx('startFailed'),
          )
        } catch (caught) {
          if (mounted.current) {
            setError(caught?.message || tx('startFailed'))
            setCancelling(false)
          }
        }
      }

      if (view === 'workbench' && workbenchTarget) {
        return h(WorkbenchPage, {
          base: workbenchTarget.base,
          token: workbenchTarget.token,
          jobId: workbenchTarget.jobId,
          dir: workbenchTarget.dir,
          tx,
          pickDirectory,
          onBack: () => setView('setup'),
        })
      }

      const progressPhase = progress?.phase === 'scan'
        ? tx('scan')
        : progress?.phase === 'recognizing'
          ? tx('recognizing')
          : progress?.phase === 'done'
            ? tx('done')
            : tx('prep')
      const total = Number(progress?.total) || 0
      const processed = Number(progress?.processed) || 0
      const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(processed / total * 100))) : 0
      const counts = result?.counts
      const pending = counts ? (counts.pending ?? 0) : 0
      const allArchivesSelected = archives.length > 0 && archives.every(item => selectedArchives.includes(item.path))

      return h('div', { className: 'sc-ocr-page' },
        h('style', null, CSS),
        h('div', { className: 'sc-ocr-inner' },
          h('header', { className: 'sc-ocr-head', 'data-window-drag': true },
            h(TubeIcon, { size: 28 }),
            h('h1', { className: 'sc-ocr-title' }, tx('title'))),
          h('section', { className: 'sc-ocr-card sc-ocr-guide' },
            h('ol', { className: 'sc-ocr-steps' },
              h('li', null, tx('guide1')),
              h('li', null, tx('guide2')),
              h('li', null, tx('guide3')))),
          h('section', { className: 'sc-ocr-card' },
            h('span', { className: 'sc-ocr-label' }, tx('providerLabel')),
            h('div', { className: 'sc-ocr-providerRow' },
              [['dsh', tx('providerDsh')], ['qwen', tx('providerQwen')]].map(([value, label]) =>
                h('button', {
                  key: value,
                  type: 'button',
                  className: `sc-ocr-button${provider === value ? ' primary' : ''}`,
                  'aria-pressed': provider === value,
                  disabled: busy || providerBusy,
                  onClick: () => { void changeProvider(value) },
                }, label)))),
          keyStatus === 'dsh'
            ? h('section', { className: 'sc-ocr-card sc-ocr-keyHint' },
              h('p', { className: 'sc-ocr-note' }, tx('dshNote')))
            : h('section', { className: 'sc-ocr-card sc-ocr-keyHint' },
            h('label', { className: 'sc-ocr-label', htmlFor: keyInputId }, tx('qwenKeyLabel')),
            h('div', { className: 'sc-ocr-dirRow' },
              h('input', {
                id: keyInputId,
                className: 'sc-ocr-control',
                type: 'password',
                value: keyInput,
                placeholder: keyStatus === 'ready' ? tx('qwenKeyReadyPlaceholder') : tx('qwenKeyPlaceholder'),
                disabled: busy || keyBusy,
                autoComplete: 'off',
                spellCheck: false,
                onChange: event => setKeyInput(event.target.value),
              }),
              h('button', {
                type: 'button',
                className: 'sc-ocr-button',
                disabled: busy || keyBusy || !keyInput.trim() || !activeSessionId,
                onClick: () => { void saveKey() },
              }, keyBusy ? tx('keySaving') : tx('keySave'))),
            h('p', { className: 'sc-ocr-note' }, keyStatus === 'ready' ? tx('qwenKeyReady') : tx('qwenKeyHint')),
            keyError ? h('div', { className: 'sc-ocr-error', role: 'alert' }, keyError) : null),
          h('section', { className: 'sc-ocr-card' },
            h('form', { className: 'sc-ocr-actions', style: { flexDirection: 'column', alignItems: 'stretch' }, onSubmit: handleRun },
              h('label', { className: 'sc-ocr-label', htmlFor: dirInputId }, tx('directoryLabel')),
              h('div', { className: 'sc-ocr-dirRow' },
                h('input', {
                  id: dirInputId,
                  className: 'sc-ocr-control',
                  type: 'text',
                  value: dirText,
                  placeholder: tx('directoryPlaceholder'),
                  disabled: busy,
                  spellCheck: false,
                  onChange: event => setDirText(event.target.value),
                }),
                h('button', {
                  type: 'button',
                  className: 'sc-ocr-button',
                  disabled: busy,
                  onClick: chooseDirectory,
                }, tx('chooseDirectory'))),
              h('div', { className: 'sc-ocr-archiveBox' },
                h('div', { className: 'sc-ocr-archiveHead' },
                  h('strong', { className: 'sc-ocr-archiveTitle' }, tx('archivesLabel')),
                  h('span', { className: 'sc-ocr-archiveCount' }, tx('archivesSelected', { count: selectedArchives.length }))),
                archiveLoading
                  ? h('div', { className: 'sc-ocr-archiveEmpty' }, tx('archivesScanning'))
                  : archiveError
                    ? h('div', { className: 'sc-ocr-archiveEmpty' }, archiveError)
                    : archives.length === 0
                      ? h('div', { className: 'sc-ocr-archiveEmpty' }, archiveScannedPath ? tx('archivesEmpty') : tx('archivesHelp'))
                      : h(React.Fragment, null,
                        h('div', { className: 'sc-ocr-archiveToolbar' },
                          h('label', { className: 'sc-ocr-archiveAll' },
                            h('input', {
                              type: 'checkbox',
                              checked: allArchivesSelected,
                              disabled: busy,
                              onChange: event => toggleAllArchives(event.target.checked),
                            }),
                            tx('archivesSelectAll')),
                          h('span', { className: 'sc-ocr-archiveHint' }, tx('archivesHelp'))),
                        h('div', { className: 'sc-ocr-archiveList', role: 'group' },
                          archives.map(item => {
                            const selected = selectedArchives.includes(item.path)
                            const statusLabel = item.status === 'reviewed'
                              ? tx('archivesReviewed')
                              : item.status === 'partial' ? tx('archivesPartial') : tx('archivesNew')
                            return h('label', {
                              key: item.path,
                              className: 'sc-ocr-archiveRow',
                              'data-selected': String(selected),
                              title: `${item.name}${item.boxes?.length ? `\n${item.boxes.join('、')}` : ''}\n${item.path}`,
                            },
                              h('input', {
                                type: 'checkbox',
                                checked: selected,
                                disabled: busy,
                                onChange: event => toggleArchive(item.path, event.target.checked),
                              }),
                              h('span', { className: 'sc-ocr-archiveIcon' }, 'ZIP'),
                              h('span', { className: 'sc-ocr-archiveName' }, item.name),
                              h('span', { className: 'sc-ocr-archiveMeta' }, tx('archivesImages', { count: item.images })),
                              h('span', { className: 'sc-ocr-archiveBadges' },
                                h('span', { className: `sc-ocr-fileBadge ${item.status || 'new'}` }, statusLabel),
                                item.modified > 0 ? h('span', { className: 'sc-ocr-fileBadge modified' }, tx('archivesModified')) : null))
                          })))),
              h('div', { className: 'sc-ocr-actions' },
                h('button', {
                  type: 'submit',
                  className: 'sc-ocr-button primary',
                  disabled: busy || !keyReady || archiveLoading || selectedArchives.length === 0,
                },
                busy ? h('span', { className: 'sc-ocr-spinner', 'aria-hidden': true }) : null,
                busy ? tx('busy') : tx('start')))),
            !busy && lastRun && lastRun.status !== 'done'
              ? h('div', { className: 'sc-ocr-actions' },
                h('button', {
                  type: 'button',
                  className: 'sc-ocr-button',
                  onClick: handleResume,
                }, tx('resumeRun')),
                h('span', { className: 'sc-ocr-note' }, tx('resumeHint', { dir: lastRun.dir })))
              : null,
            h('p', { className: 'sc-ocr-note' }, tx('privacyShort'))),
          error
            ? h('div', { className: 'sc-ocr-error', role: 'alert' },
              h('strong', { style: { display: 'block', marginBottom: 2, fontWeight: 500 } }, tx('startFailed')),
              error)
            : null,
          busy
            ? h('section', { className: 'sc-ocr-card' },
              h('div', { className: 'sc-ocr-progress' },
                progress?.liveUrl ? h('img', { className: 'sc-ocr-live', src: progress.liveUrl, alt: '', draggable: false }) : null,
                h('div', { className: 'sc-ocr-progressInfo' },
                  h('div', { className: 'sc-ocr-progressHead' },
                    h('span', null, progressPhase),
                    h('span', { className: 'sc-ocr-progressCount' }, total > 0 ? `${processed} / ${total}` : '')),
                  h('div', { className: 'sc-ocr-track' },
                    total > 0
                      ? h('div', { className: 'sc-ocr-bar', style: { width: `${percent}%` } })
                      : h('div', { className: 'sc-ocr-bar indeterminate' })),
                  h('div', { className: 'sc-ocr-progressFoot' },
                    h('span', { className: 'sc-ocr-current' },
                      progress?.current?.coordinate
                        ? `${tx('current')}: ${progress.current.coordinate}`
                        : ''),
                    h('button', {
                      type: 'button',
                      className: 'sc-ocr-button',
                      disabled: cancelling,
                      onClick: handleCancel,
                    }, cancelling ? tx('cancelling') : tx('cancel'))))))
            : null,
          result
            ? h('section', { className: 'sc-ocr-card' },
              h('div', { className: 'sc-ocr-result' },
                h('strong', null, tx('done')),
                h('span', { className: 'sc-ocr-resultCount' },
                  counts
                    ? `${counts.total} ${tx('images')}，${pending} ${tx('pending')}`
                    : tx('done')),
                h('button', {
                  type: 'button',
                  className: 'sc-ocr-button primary',
                  onClick: () => {
                    setWorkbenchTarget({ base, token, jobId: result.jobId, dir: result.dir })
                    setView('workbench')
                  },
                }, tx('workbench')),
                result.mainCsv ? h('span', { className: 'sc-ocr-path' }, result.mainCsv) : null,
                result.warnings?.length
                  ? h('span', { className: 'sc-ocr-note' }, `${tx('warnings')} ${result.warnings.length}：${result.warnings[0]}`)
                  : null))
            : null,
          !busy && !result && lastWorkbench
            ? h('button', {
              type: 'button',
              className: 'sc-ocr-link',
              style: { background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' },
              onClick: openLastWorkbench,
            }, tx('lastWorkbench'))
            : null))
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands', 'sessions', 'uiWorkspace', 'workspaces'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'sample-code-ocr: client dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({
            createWorkspace: path => ctx.workspaces.create({ path }),
            createSession: workspaceId => ctx.sessions.create({ workspaceId }),
            pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
            runCommand: (sessionId, line) => ctx.remote.commands.execute(sessionId, line, []),
          }),
        }, MainPage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 80,
          label: () => t('panel'),
          locale: NS,
        }, PanelIcon))
      },
    }
  },
})
