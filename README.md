# SSplayer 教练笔记

从一套自己有权使用的课程原件开始，做一份跟着音乐走的教练笔记。用浏览器备课，最后把加密的 `.ssnote` 带回 SSplayer。备课电脑无需安装 SSplayer。

[下载安装包](https://github.com/Mibslee/ssplayer-coach-notes/releases/latest/download/ssplayer-coach-notes.zip) · [查看 Skill 说明](ssplayer-coach-notes/SKILL.md) · [查看版本](https://github.com/Mibslee/ssplayer-coach-notes/releases)

## 从一句话开始

把 ZIP 解压，将整个 `ssplayer-coach-notes` 文件夹放入支持本地文件和命令执行的 Agent 的技能目录。例如，Codex 用户可以放入 `~/.codex/skills/`。已有同名技能时先备份。重新打开会话，给它一个本地素材目录或非加密自制包。

> 用 $ssplayer-coach-notes 帮我从零做这套课的笔记。先给我一张能听音乐、点动作的空白备课页。

**需要每首歌的原始音乐**，最好与手机资料库使用的文件完全一致。可以附上整课视频、原谱 PDF、封面和动作时间线。支持普通目录、`.ssroutine` 和内容未加密且签注校验通过的 `.ssroutinesigned`。只有课号、视频、旧笔记或加密课程包时，先补齐原始资料。请勿提交账号或密码。

## 在备课页上试第一条

1. 打开生成的 HTML。选择一首歌，写下这首的教学重点，按「加入笔记」。**本节全局**只属于所选歌曲，和 00:00 的提示分开保存。
2. 点波形、谱页时间或动作，也可播放视频后按「记此刻」。查看歌内时间，微调后写下口令或激励。视频时间由页面换算。过场或对不准的片段请先选择分曲试听。
3. 需要批量整理时直接在对话中描述想法，或从「批量写入」导出需求单。把 Skill 返回的建议单载入页面，核对位置、改写、勾选再加入。网页离线运行，复杂语义交给对话中的模型判断。

   > 第一首给我一句整首提醒，先稳节奏。第二首第一段组合开始时提醒方向，第二段换成鼓励。如果同一段里做了好几次，请列出候选位置让我试听。

4. 「已写笔记」按歌曲和时间排列，支持编辑、删除和撤销。关闭网页前点「导出笔记」，核对总数与正文，填写署名并在本地设置口令。页面不自动存稿，未加入的批量原话需要单独导出。下次用空白页「读入笔记」续写，默认另建版本。
5. 在 SSplayer 中先准备同一套路、同一版本的分曲。在支持导入且具备 Pro 权限的 App 里打开文件，输入刚设置的口令。检查匹配数，在「套路笔记」切到相应署名，展开小节核对。只给两首歌写了笔记时，2/2 即全部匹配。导入会合并，网页端删除不会同步删除 App 中的旧记录。

## 把口述变成可用的提示

在正文下点「整理口语」。原话会留在预览中，确认后才放回编辑框。批量输入也能选整理方式。

| 方式 | 同一句口述的预览 |
| --- | --- |
| 保留原话 | 嗯，那个，咱们先向左走 4 拍，再来，再来 |
| 轻整理 | 咱们先向左走 4 拍，再来，再来 |
| 上课口令 | 先向左走 4 拍，再来，再来！ |
| 正式备课 | 我们先向左走 4 拍，再来，再来。 |

网页只在本地做基础处理。需要结合音乐和动作改写时，展开「请 Skill 结合动作润色」，导出需求单交给对话中的模型，再在同一处载入润色建议。也可以直接说“这条是给我自己看的，帮我去掉赘词，写成一句备课提醒，保留左右、拍数和退阶选择”。方向、次数、条件和有意重复的口令请在预览时再核对。

## 适用范围

- 内置 BC、BP、BJ、RPM 的部分版本和变体映射，不带曲库、课程视频、动作表、个人笔记或 App。能否生成可回导文件，以本次摘要的 `canExport` 和 App 实际匹配为准。目录不支持或无法唯一对应时，只提供 Markdown 备课稿。
- 音频重新编码、剪辑或换版可能导致匹配失败。保留原件和导出文件，核对曲号、录音及版本后再试。不要用改名或强行指定套路号代替核对。
- 生成的 HTML、同名 `.media` 目录、课程索引、需求单和建议单可能含私人明文内容，请一起妥善保管，勿提交到本仓库。导出的笔记文件包含匹配信息和笔记，不附带课程媒体。密码由自己保管。

## 本地运行

需要 Node.js 22+、Python 3、NumPy、ffmpeg、ffprobe。读取原谱需要 PyMuPDF。用支持本地音视频与 Web Crypto 的现代浏览器打开 HTML。如果 Python 环境不止一个，可用 `SSCOACH_PYTHON` 指定装有依赖的解释器。

```sh
cd ssplayer-coach-notes
python3 -m venv .venv
.venv/bin/python -m pip install numpy pymupdf
export SSCOACH_PYTHON="$PWD/.venv/bin/python"
node --test tests/test.mjs
node scripts/coach.mjs help
```

将课程和输出目录放在仓库外。用自己的实际路径替换下方示例，选择一个未占用的输出文件名。

```sh
node scripts/coach.mjs make "$HOME/Courses/BC109" --out "$HOME/Downloads/备课.html"
node scripts/coach.mjs find "$HOME/Downloads/备课.html" T2
```

默认会同时生成同名媒体目录，移动时请带上它。只在本机使用时可选择 `--media link`，此时需要保持源路径有效。也可选 `--media ask`，打开页面后手动选择同一份素材。

[可选浏览器测试](tests/browser_smoke.py)使用临时合成声音，需在 Python 环境中安装 Playwright 和 Chromium。在仓库根目录运行 `python3 tests/browser_smoke.py`。这项测试覆盖网页操作和导出回读，App 端需要另外验收。
