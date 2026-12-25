# 样本编码识别

<img src="icon.svg" width="48" align="right" alt="样本编码识别图标">

[![Version](https://img.shields.io/badge/version-0.8.1-blue)](https://github.com/zl2860/dsh-sample-code-ocr/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.3%2B-2f5e9e)](https://github.com/deepseek-ai/deepseek-harness)

默认用 DSH 里已经配好的视觉模型，也可以改用智谱 GLM-OCR，读 Categorizer 照片压缩包里的样本管标签。识别出来的盒子、格位、编号和候选值会整理成 CSV，同时留在本地样本库里。

样本库的作用很直接：识别过一次的样本，下一次导入时不会再送给模型。复核可以分几次做完，导出也可以按盒进行。

![工作流程](docs/workflow.svg)

## 安装

需要 DSH 0.2.2-rc.3 或更新的版本。仓库里放的就是 DSH 运行时直接加载的文件，不需要本机 OCR 引擎或 Python。默认使用 DSH 当前配置的视觉模型，不需要单独的 API Key；要改用 GLM-OCR 时，才需要下面说的智谱 API Key。

在 DSH Desktop 的插件页打开“添加插件”，选择安装第三方插件，填入仓库地址：

```text
github:zl2860/dsh-sample-code-ocr
```

如果界面只接受包名或本地目录，可以先把仓库 clone 下来，再在插件页选择这个文件夹。也可以从终端安装：

```bash
dsh plugin --profile desktop add github:zl2860/dsh-sample-code-ocr
```

本地目录的方式：

```bash
git clone https://github.com/zl2860/dsh-sample-code-ocr.git
dsh plugin --profile desktop add /path/to/dsh-sample-code-ocr
```

装好后刷新 DSH，左侧栏会出现“样本编码识别”。如果没出现，先看插件页里的错误提示。没有配置 GLM-OCR、且当前模型不支持图片时，识别会在开始前停下，并提示换一个支持视觉的模型。

这里说的“不需要构建”，是指仓库里的 `index.js` 和 `client.js` 就是 DSH 实际加载的文件，没有 TypeScript 编译、打包器或生成步骤。安装时插件管理器会把整个包放进 profile，你不需要另外运行 `pnpm install`、`pnpm build` 或 `npm run build`。JPEG 解码器已经放在 `lib/vendor` 里。

## 第一次使用

1. 把新增的 Categorizer ZIP 放进一个目录。在左侧栏打开“样本编码识别”，点“选择目录”选中这个目录。Windows 的选择文件夹窗口只显示文件夹，看不到 ZIP 是正常的；也可以把 ZIP 的完整路径直接粘贴到“压缩包目录或 ZIP 文件”输入框，再点“识别新增”。
2. 点“识别新增”。插件会扫描目录里的 ZIP，只处理样本库里还没有的图片，过程中会显示进度。识别完成后会自动进入复核工作台。
3. 在工作台里按盒复核。选一个盒子，修改编码或点“确认”。完成任意一盒后，点“选择文件夹并导出”，在弹出的选择器里指定导出文件夹。全部复核完以后，可以切到“全部盒子”一次导出全部。

下次打开页面时，如果已经有样本库，直接点“继续核对”。不需要重新识别。

识别被取消、页面关闭或 DSH 重启时，点“继续上次识别”。插件会从上次完成的图片继续，不会重跑已经完成的图片。

## 可选：使用 GLM-OCR

插件默认使用 DSH 当前视觉模型。也可以让插件直接调用智谱 GLM-OCR，不再走 DSH 的模型路由。这个配置只影响本插件，DSH 其他会话的模型不会改变。

1. 打开 https://bigmodel.cn/ 注册并登录，按页面提示完成实名认证
2. 在 https://bigmodel.cn/usercenter/proj-mgmt/apikeys 创建 API Key
3. 在 DSH 主目录下创建配置文件

```text
~/.dsh/sample-code-ocr/glm-ocr.json
```

Windows 路径是：

```text
%USERPROFILE%\.dsh\sample-code-ocr\glm-ocr.json
```

文件内容：

```json
{
  "apiKey": "你的智谱 API Key",
  "model": "glm-ocr"
}
```

4. 完全退出并重新打开 DSH，再识别时 CSV 的“识别引擎”会显示 `zhipu/glm-ocr`

也可以不用配置文件，改为设置环境变量 `ZHIPUAI_API_KEY`。另外支持 `ZHIPU_API_KEY`、`GLM_OCR_API_KEY`、`GLM_OCR_CONFIG`、`GLM_OCR_MODEL`、`GLM_OCR_BASE_URL`。默认地址是 `https://open.bigmodel.cn/api/paas/v4`。

配置文件只保存在本机，插件不会把 Key 写进 CSV 或日志。配置了 GLM-OCR 后，标签图片会发给智谱；没有配置时继续使用 DSH 当前视觉模型。GLM-OCR 目前的 API 价格是输入和输出各 0.2 元每百万 tokens，以智谱价格页为准。启用后仍然建议在复核工作台人工确认，模型读数不是证明。

## 复核工作台

![复核工作台布局示意](docs/workbench.svg)

工作台直接开在 DSH 主面板里。中间是图片核查，占主要空间；右侧是盒内记录列表，比原来窄一些。记录列表按盒筛选，也能切换全部、未复核、需复核、未识别、已修改、已确认。图片下方有原图和裁剪图缩略图，默认显示裁剪图，可以切换 0、90、180、270 度，也可以直接看原图。图片支持放大、缩小和适应窗口，放大后可以滚动查看。识别编号、候选值、原记录核对和备注在图片下方。

修改编码后会自动保存，并把这一行标成“已修改”。点“确认”会把这一行标成“已确认”。两种状态都算复核过。保存失败时，行上会显示“没保存上”，顶部也能点重试。

“原记录”显示导出文件里原本的编号。空记录会写“原记录：空”。有记录但读不出来，或者模型读出的编号和记录不一致，会在备注里提示。

导出按盒计算。当前选中盒子的所有行都已复核，才允许导出这一盒；其他没复核完的盒子不会挡住它。选“全部盒子”时，需要全部行都复核完。

## 样本库

![样本库示意](docs/library.svg)

样本库放在：

```text
<你选的目录>/样本编码识别结果/工作台/library/
```

里面主要有这些文件：

| 文件 | 用途 |
| --- | --- |
| `样本库.csv` | 所有已识别记录的当前结果，人工修改也写在这里 |
| `样本库-明细.csv` | 模型原始回答、两遍读数和 token 用量 |
| `job.json` | 工作台使用的行索引和图片信息 |
| `originals/`、`crops/` | 原图和四个方向的裁剪图 |

样本的识别身份优先用 `样本ID`。没有样本 ID 时，用盒名称、格位和图片路径组合。新 ZIP 里出现相同身份的图片，会直接跳过。

旧版本生成的 workbench 任务会在第一次启用样本库时自动并入。不同旧任务里的独立记录也会合并进来，重复记录保留人工复核结果。旧任务文件夹不需要手动清理。

从样本库里删掉一条记录，下次导入时会重新识别这一条。想重新识别一个已经复核过的样本，可以只在样本库里删掉它，然后重新“识别新增”。

导出不会改样本库。导出文件写到用户选择的文件夹里，文件名带盒名和时间。

## 中断和续接

导入过程中每完成一张图片，进度会写到：

```text
<你选的目录>/样本编码识别结果/工作台/<runId>/checkpoint.json
```

取消或中断后，页面会出现“继续上次识别”。续接前会核对输入 ZIP 的内容、盒子筛选和选项。这些变了就不会套用旧检查点，避免把两批不同数据混在一起。

页面重新加载时，如果后台识别还在运行，会自动接回进度。DSH 重启后后台任务不在了，页面会显示“继续上次识别”，从最后一张完成的图片继续。

## 数据发送到哪里

识别时会把裁切后的标签图片发给 DSH 当前配置的模型服务。这个模型服务由 DSH 管理，插件本身不保存模型密钥，也不连接别的服务。

复核工作台使用的本地服务只监听 `127.0.0.1`，只在 DSH 运行期间存在。样本库、裁剪图、CSV 和检查点都留在本机，不会因为导出被上传到别处。

## 云端网页

手机录入和网页复核另有一个云服务仓库：[sample-code-ocr-cloud](https://github.com/zl2860/sample-code-ocr-cloud)。它用腾讯 COS 存照片，用独立后端做识别，支持邀请码进入网页复核。当前 DSH 插件仍然可以单独使用。

## Known limitations

- Handwritten labels can be misread. Candidates and the second read reduce errors, but a person still has to check the workbench
- A high-confidence reading can still be wrong. Confidence is the model's own judgement, not proof
- Only JPEG labels are cropped and rotated. PNG, WebP, and GIF images are sent whole. HEIC, TIFF, and BMP are skipped and listed in warnings
- Duplicate codes in a box, or a code that differs from the original record, mark the row for review
- Developed and tested on macOS. Windows uses the same Node.js and web code, but there is no full Windows test. Its folder picker lists folders only, so paste the full ZIP path if the archive is not visible
- GLM-OCR is optional. When configured, label images go to Zhipu instead of the DSH vision model, and the key file is local to the profile
- The workbench follows the DSH light or dark theme. The images in this README are layout illustrations

## FAQ

- Q: The Sample Code OCR entry is missing from the sidebar
  - A: Refresh DSH. If it still does not appear, open the Plugins page and check whether the plugin is enabled or shows an install error
- Q: Recognition says the model does not support images
  - A: The current session or default model is not a vision model. Switch to a DeepSeek model that accepts image input, then retry
- Q: The export button is grey
  - A: Check the selected box. It still has unreviewed rows, or "All boxes" is selected and some box is unfinished. Switch to a completed box or finish every row
- Q: I chose a folder, but no export file appeared
  - A: Check whether the folder picker was cancelled. Cancelling writes nothing. Also make sure the chosen folder exists and is writable
- Q: On Windows, the folder picker does not show the ZIP
  - A: The picker selects folders only. Choose the folder that contains the ZIP, or paste the ZIP full path into the field and click Recognize new. Do not enter the ZIP as a compressed folder
- Q: How do I switch recognition to GLM-OCR
  - A: Register at bigmodel.cn, create an API key, write it to `~/.dsh/sample-code-ocr/glm-ocr.json`, and restart DSH. The recognition engine column then shows `zhipu/glm-ocr`
- Q: Why was a sample not recognized again
  - A: The library already contains that sample ID. New ZIPs only add images that are not in the library. To run a sample again, remove its row from the library first
- Q: Where are results from older plugin versions
  - A: The first library run merges them into the library folder. The original run folders remain as backups
- Q: Can I recognize only one box
  - A: The sidebar page handles every box in the folder. The command and agent tool accept `boxes` to limit the run to specific boxes. The page filters by box after recognition
- Q: Recognition is slow or uses many tokens
  - A: Rows that need review get a second independent read, which doubles image requests and token use. To make it faster, reduce the candidate count or limit the boxes with tool arguments
- Q: What does "no build" mean
  - A: The repository contains the JavaScript and static files that DSH loads directly. There is no compile or bundle step. An install from GitHub is ready to use

## Development

The plugin has no build step. Run the tests from the repository root:

```bash
cd dsh-sample-code-ocr
node --test
```

The main files:

```text
index.js                 Host tools, slash commands, and task lifecycle
client.js                DSH page and review workbench
lib/pipeline.mjs         ZIP parsing, label crops, model calls, library, checkpoints
lib/workbench-server.mjs Local workbench API, autosave, and export
lib/categorizer.mjs      Categorizer metadata reader
locale/                  Plugin page strings
test/                    Model, crop, checkpoint, and export tests
docs/                    Diagrams used by this README
```

## Current version

0.8.1. Requires DSH 0.2.2-rc.3 or newer.

## License

MIT

See [LICENSE](LICENSE) for the full license text
