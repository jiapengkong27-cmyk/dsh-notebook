# dsh-notebook

A page-grounded study notebook for [DeepSeek Harness](https://github.com/deepseek-ai). Your material is the only source of truth: every answer cites 【title, page N】, quizzes come from the pages you uploaded, and progress is visualised per page.

> 中文说明见下方 [中文](#中文说明)。

## Features

- **Your files, your pages.** Upload PDF, DOCX, TXT, Markdown, HTML, CSV or XLSX (80 MB per file). PDF text is extracted page by page, including Chinese PDFs that use CID fonts with a `GBK-EUC-H`/`GB18030`/`Big5`/`Shift-JIS` CMap and no ToUnicode table. DOCX is split on page breaks; formats without pagination are estimated at ~1600 characters per page and the page count is labelled as estimated. Scanned PDFs without a text layer are rejected with a clear message instead of returning noise.
- **Book page numbers.** If a file name carries a range such as `…_p266-322.pdf`, the pages are renumbered to the printed pages (p266–p322), so volumes of one book never repeat page numbers and citations match the book. Files without a range keep 1…N.
- **Folders.** Materials live in a user-defined folder tree (e.g. `Anatomy/Textbook`, `Anatomy/Exam questions`), created on demand and nested as deep as you like. The tree is browsable as folder cards; the reader pane can be dragged wider.
- **Grounded answers.** The notebook agent only sees the uploaded pages, is restricted to four page tools, and must cite a page for every conclusion. When the material does not cover a question it says so. Clicking a citation opens the original page in a resizable reader.
- **Daily study log.** Record what you studied (point + material + pages, optional minutes). Page numbers outside the material's range are rejected with the actual range. The plugin then schedules review with the 1/2/4/7/15/30/60-day ladder and generates 3–6 questions from today's points plus everything due.
- **Quizzes.** Questions are extracted from the pages, each with its reference answer and page. Grading is per question, repeat submissions do not double-count, and partial grading is supported.
- **Progress.** Overall mastery, mastery distribution, per-material page coverage (recorded / weak / not yet recorded), points that need work, what is due today, and the last 14 days of study and quiz activity.
- **Tools for normal chats.** The Host registers `notebook_list`, `notebook_lookup`, `notebook_page` and `notebook_progress`, so any session in the same profile can read the same notebooks and progress.

## Install

Requires a DeepSeek Harness build that supports client plugins (`dsh.client` in the manifest).

1. Clone or download this repository.
2. In DSH open **Plugins → Add plugin** and choose this folder (a local directory install links the checkout — no build step, no dependencies).
3. The entry appears in the left sidebar as **Notebook**. Data is written to `~/.dsh/notebook/<profile>.json`.

## Usage

1. New notebook (one topic per notebook).
2. **Materials** tab: create folders if you want them, upload files into a folder (or at the root). PDF page ranges in file names are picked up automatically.
3. Ask questions in **Ask**; click any citation chip to read that page in the side reader (drag its left edge to resize, `Esc` to close).
4. Log what you studied in **Log**; the plugin records progress and offers a quiz.
5. Grade yourself in **Quiz**; check **Progress** for weak pages and what to review next.

## Data and limits

- Everything is local: materials text, points, quiz history and the notebook agent's session id live in `~/.dsh/notebook/<profile>.json`. Only the relevant pages of a question are sent to the model configured in DSH.
- Page numbers are the file's own pages: PDF physical pages (or the printed range from the file name), DOCX page breaks, estimates elsewhere.
- No OCR: scanned PDFs need a text layer or a DOCX conversion.
- One background agent per notebook, released after 20 idle minutes and resumed on the next question. A question may take up to 8 minutes; one question at a time per notebook.
- Notebooks are capped at roughly 9 million characters of material text.

## 中文说明

把资料变成一个只谈这份资料的笔记本：上传 PDF / DOCX / TXT / Markdown / HTML / CSV / XLSX 后按原始页码保存每一页；提问只根据这些页作答，每个结论标注【《资料名》第 N 页】，资料里没有的内容会直接说没有。文件名里带 `p266-322` 这类范围时，页码会自动换算成书的印刷页码。资料可以放进自建的文件夹（可多层嵌套）。每天在「记录」里写今天学的知识点，插件按 1/2/4/7/15/30/60 天安排复习并出小测；「进度」展示掌握度、还没记录的页和需要加强的地方。右侧阅读栏可拖动调宽。数据只保存在本机 `~/.dsh/notebook`。

## Development

- `index.js` — Host half: store, HTTP API under `/notebook`, notebook agent, four tools, scheduler.
- `client.js` — Client half: sidebar entry and the notebook page (`window.__ModuleLoader__` factory, React from the module table).
- `lib/extract.js` — PDF/DOCX/HTML/text extraction (own PDF parser: objects, object streams, Flate/ASCIIHex/ASCII85/LZW, ToUnicode CMaps, CJK predefined CMaps).
- `lib/search.js` — BM25 index with CJK unigram+bigram tokenisation.
- `lib/study.js` — review ladder, summary and coverage.
- `lib/store.js` — atomic JSON store.
- `lib/tools.js` — tool definitions and renderers.

The plugin has no build step and no runtime dependencies. After editing, reload the plugin row in **Plugins** (or restart DSH).

## License

MIT — see [LICENSE](LICENSE).