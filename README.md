# 样本编码识别

<img src="icon.svg" width="48" align="right" alt="样本编码识别图标">

[![Version](https://img.shields.io/badge/version-1.7.6-blue)](https://github.com/zl2860/dsh-sample-code-ocr/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.3%2B-2f5e9e)](https://github.com/deepseek-ai/deepseek-harness)

默认使用 DSH 当前选择的多模态 DeepSeek 模型读取 Categorizer 导出照片中的样本管手写编号。也可以在插件里切换到阿里云百炼 Qwen OCR。识别结果按盒子、格位整理成 CSV，并保存在本地样本库中。

![工作流程](docs/workflow.svg)

## 安装

需要 DSH 0.2.2-rc.3 或更新的版本。仓库里的 `index.js` 和 `client.js` 就是 DSH 直接加载的插件文件，没有 TypeScript 编译、打包器或生成步骤。JPEG 解码器放在 `lib/vendor`，不需要本机 OCR 引擎或 Python。

在 DSH Desktop 的插件页选择“添加插件”，填入仓库地址：

```text
github:zl2860/dsh-sample-code-ocr
```

也可以从终端安装：

```bash
dsh plugin --profile desktop add github:zl2860/dsh-sample-code-ocr
```

装好后刷新 DSH，侧栏会出现“样本编码识别”。

## 第一次使用

1. 在插件主面板选择“DeepSeek 模型”或“Qwen OCR”。
2. 在“压缩包目录或 ZIP 文件”里输入目录或 ZIP 路径。Windows 的选择文件夹窗口只显示文件夹，看不到 ZIP 是正常的，可以直接粘贴完整路径。
3. 插件会扫描这个目录里的 Categorizer ZIP，在类似文件资源管理器的列表里逐个显示，可以勾选本次要处理的压缩包。已经核查的压缩包会标出“已核查”，默认不勾选；需要重跑时手动勾选。
4. 点“识别新增”。插件只处理勾选的 ZIP，并跳过样本库里已经识别的图片。
5. 识别完成后进入复核工作台。修改编号后会自动保存，点“确认”完成这一行。
6. 某个盒子的记录全部核查完，就可以点“选择文件夹并导出”导出这一盒。全部核查完可以导出全部。

## 识别引擎

### DeepSeek（默认）

使用 DSH 当前会话选择的多模态模型，不需要额外 API Key。如果当前模型不支持图片，插件会在开始前报错，提醒切换模型。

### Qwen OCR

使用阿里云百炼的 `qwen3.5-ocr` 模型，需要阿里云百炼 API Key。主面板选择“Qwen OCR”后，在 Qwen OCR API Key 输入框粘贴 Key，点“保存 Key”。

默认配置：

```text
provider = qwen
qwenModel = qwen3.5-ocr
qwenBaseUrl = https://dashscope.aliyuncs.com/compatible-mode/v1
```

在 DSH 插件页的“样本编码识别”配置里也可以填写 `qwenApiKey`。`qwenModel` 也可以改成旧的 `qwen-vl-ocr`。

阿里云百炼的入口：

- 控制台：https://bailian.console.aliyun.com/
- API Key：https://bailian.console.aliyun.com/?apiKey=1#/api-key
- 充值：https://usercenter2.aliyun.com/home

创建 API Key 时确认地域是华北2（北京），Key 以 `sk-` 开头。Qwen OCR 按量计费，`qwen3.5-ocr` 当前页面价格约为输入 0.5 元、输出 2 元每百万 tokens；北京地域通常有 100 万 tokens、90 天免费额度，以控制台为准。先用免费额度跑 1223 的小批量测试，再决定是否充值。

如果默认地址返回 401 或 404，请改用百炼控制台给出的北京地域地址：

```text
https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
```

或者：

```text
https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1
```

Key 和 Base URL 必须使用同一地域。

## 压缩包列表

输入目录后，插件会扫描所有 Categorizer ZIP，过滤掉非 Categorizer 的 ZIP，并在列表中显示：

- 文件名
- 图片数量
- 是否已核查
- 是否有过修改

“已核查”按样本库中的 `人工处理` 状态判断：一个 ZIP 的所有图片都至少被修改或确认过，才显示“已核查”；只有一部分显示“部分核查”；没有显示“未核查”。

默认勾选未核查和部分核查的 ZIP，已经核查的 ZIP 留空。需要重跑某个已核查的 ZIP 时，手动勾选后再点“识别新增”。

## 复核工作台

![工作台布局示意](docs/workbench.svg)

工作台开在 DSH 主面板里。中间是图片核查区，右侧是盒内记录列表。图片支持原图、裁剪图、旋转和缩放。列表可以按盒子筛选，也可以切换：

```text
全部
待核查
已核查
需复核
未识别
已修改
已确认
```

状态和可信度用不同颜色显示：

- 待核查：灰色
- 已核查：蓝色
- 已确认：绿色
- 已修改：橙色
- 高可信度：绿色
- 中可信度：黄色
- 低可信度：红色

图片如果有过修改记录，即使后来又点了“确认”，列表和详情里仍会保留“已修改”标记。修改记录写在样本库的 `修改过` 列，不会因为确认而丢失。修改后立刻点确认、自动保存还没来得及跑的情况也会被记录；旧数据里“已确认”但编号和模型首选结果不同的行，也会自动识别为已修改。

修改编码后自动保存，标成“已修改”。点“确认”标成“已确认”。两种状态都算已核查。保存失败时行上会显示“没保存上”，可以点顶部重试。

导出按盒计算。当前盒子的行全部已核查，才允许导出这一盒；其他盒子没核查完不会挡住它。选择“全部盒子”时需要全部完成。

## 样本库

![样本库示意](docs/library.svg)

样本库位置：

```text
<你选的目录>/样本编码识别结果/工作台/library/
```

| 文件 | 用途 |
| --- | --- |
| `样本库.csv` | 所有已识别记录的当前结果，人工修改和 `修改过` 标记写在这里 |
| `样本库-明细.csv` | 模型原始回答、两遍读数和 token 用量 |
| `job.json` | 工作台使用的行索引和图片信息 |
| `originals/`、`crops/` | 原图和四个方向的裁剪图 |

样本身份优先用 `样本ID`。没有样本 ID 时用盒名称、格位和图片路径组合。新 ZIP 里出现相同身份的图片会跳过。

旧版本生成的 workbench 任务会在第一次启用样本库时合并进来，重复记录保留人工复核结果。想重新识别一条已经核查的记录，只需要在样本库 CSV 里删掉对应行，再重新“识别新增”。

## 中断和续接

每完成一张图片，进度会写入：

```text
<你选的目录>/样本编码识别结果/工作台/<runId>/checkpoint.json
```

取消或中断后，页面会出现“继续上次识别”。续接前会核对输入 ZIP、盒子筛选和选项；这些变了不会套用旧检查点。

## 数据发送到哪里

识别时会把标签裁剪图发给当前选择的识别引擎：DSH 当前模型，或阿里云百炼 Qwen OCR。Qwen 的 API Key 保存在当前 DSH profile 的插件配置里，不会写进 CSV 或日志。

复核工作台的本地服务只监听 `127.0.0.1`，只在 DSH 运行期间存在。样本库、裁剪图、CSV 和检查点都留在本机。

## 云端网页

手机录入和网页复核另有一个云服务仓库：[sample-code-ocr-cloud](https://github.com/zl2860/sample-code-ocr-cloud)。它用腾讯 COS 存照片，用独立后端识别，支持邀请码进入网页复核。当前 DSH 插件可以单独使用。

## Known limitations

- Handwritten labels can still be misread. Candidates and a second read reduce errors, but a person still has to check the workbench
- A high-confidence reading can still be wrong. Confidence is the model's own judgement, not proof
- Only JPEG labels are cropped and rotated. PNG, WebP, and GIF images are sent whole. HEIC, TIFF, and BMP are skipped and listed in warnings
- Duplicate codes in a box, or a code that differs from the original record, mark the row for review
- Developed and tested on macOS. Windows uses the same Node.js and web code, but there is no full Windows test. The folder picker lists folders only, so paste the full ZIP path when needed
- The workbench follows the DSH light or dark theme. The images in this README are layout illustrations
- The Qwen OCR model is a general OCR model. Whether it finds the hand-held tube better than the DSH DeepSeek model depends on the photos, so compare on your own samples

## FAQ

- Q: The Sample Code OCR entry is missing from the sidebar
  - A: Refresh DSH. If it still does not appear, open the Plugins page and check whether the plugin is enabled or shows an install error
- Q: Recognition says the current model does not support images
  - A: Switch the DSH session model to a vision-capable DeepSeek model, or change the plugin engine to Qwen OCR
- Q: Qwen OCR returns 401 or 404
  - A: Use an API key from the Beijing region, create it in the Bailian console, and use the matching Beijing Base URL. Do not use an AccessKey as the API key
- Q: Why is the ZIP list empty
  - A: The folder has no Categorizer ZIP. Non-Categorizer archives, old plugin build ZIPs, and corrupted archives are ignored
- Q: Why is a checked ZIP not selected by default
  - A: Checked ZIPs are marked and left unchecked. Select the ZIP manually to run it again
- Q: Why does a confirmed row still show "已修改"
  - A: The row has an edit in its history. `已确认` and `已修改` are separate facts and are both preserved
- Q: The export button is grey
  - A: The selected box still has rows that are not checked. Finish every row in that box, or switch to another completed box
- Q: I chose a folder, but no export file appeared
  - A: Check whether the folder picker was cancelled. Cancelling writes nothing. Also make sure the chosen folder exists and is writable
- Q: On Windows, the folder picker does not show the ZIP
  - A: The picker selects folders only. Choose the folder that contains the ZIP, or paste the ZIP full path into the field
- Q: Why was a sample not recognized again
  - A: The library already contains that sample ID. New runs only add images that are not in the library. Remove its row to run it again
- Q: Recognition is slow or uses many tokens
  - A: Rows that need review get a second independent read, which doubles image requests and token use. Reduce the candidate count or limit the boxes with tool arguments
- Q: What does "no build" mean
  - A: The repository contains the JavaScript and static files that DSH loads directly. There is no compile or bundle step

## Development

The plugin has no build step. Run the tests from the repository root:

```bash
cd dsh-sample-code-ocr
node --test
```

The main files:

```text
index.js                  DSH host entry, commands, tool, workbench server
client.js                 DSH main panel and review workbench UI
lib/pipeline.mjs          ZIP import, image tasks, CSV and sample library
lib/model.mjs             DSH DeepSeek and Qwen OCR model calls
lib/qwen-ocr.mjs          Qwen OCR client
lib/provider.mjs          dsh / qwen engine selection
lib/categorizer.mjs       Categorizer metadata and image catalog
lib/images.mjs            crop, rotation, label crop
lib/workbench-server.mjs  local review API
lib/workbench-page.html   standalone review page
```
