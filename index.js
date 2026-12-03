/**
 * dsh-notebook — Host half.
 *
 * A Gemini-Notebook-style study workspace for DSH:
 * - The learner uploads materials; this half extracts them page by page and
 *   keeps that text as the only knowledge source of the notebook.
 * - Questions are answered by a dedicated agent whose prompt forbids outside
 *   knowledge and requires a page citation for every claim.
 * - Study reports become knowledge points with a spaced-review schedule, and
 *   quizzes test today's points plus what is due.
 * - The same operations back four model-facing tools, so the main conversation
 *   can read a notebook too.
 *
 * The browser half is the left-sidebar entry plus the page it opens; they talk
 * to this half over `/notebook/*`.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { extractPages } from './lib/extract.js'
import { buildIndex } from './lib/search.js'
import { createNotebook, newId, publicNotebook, readStore, STORE_ROOT, writeStore } from './lib/store.js'
import { coverage, dayKey, newPoint, normalizePages, reviewPoint, startOfDay, summarize, isDue } from './lib/study.js'
import { createNotebookTools } from './lib/tools.js'

export const name = 'notebook'
export const inject = ['webServer', 'tools', 'agents']

/** Accepted upload size for one material. */
const MAX_UPLOAD = 80 * 1024 * 1024
/** JSON envelope cap for one upload: base64 inflates the file by 4/3. */
const MAX_UPLOAD_BODY = Math.ceil((MAX_UPLOAD * 4) / 3) + 1024 * 1024
/** Chat history kept per notebook. */
const MAX_MESSAGES = 120
/** Material text budget per notebook, so the store stays loadable. */
const MAX_NOTEBOOK_CHARS = 9_000_000
/** One answer's time budget. */
const TURN_TIMEOUT_MS = 8 * 60 * 1000
/** Idle time before a notebook agent is disposed; its session stays resumable. */
const AGENT_IDLE_MS = 20 * 60 * 1000
/** Tool names the notebook agent may call: exactly the page-grounded tools. */
const NOTEBOOK_ALLOWED_TOOLS = new Set(['notebook_list', 'notebook_lookup', 'notebook_page', 'notebook_progress'])

const ROUTE = '/notebook'
const READ_HEADER = 'x-dsh-notebook'
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Page text normalization: joins hard-wrapped CJK lines without inventing spaces. */
function tidyPageText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    // Copy/scan artifacts: NULs, control characters and invisible separators
    // from PDF extraction, which otherwise show up as boxes in the reader.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[\ufeff\u200b\u200c\u200d\u00ad]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/([\u3400-\u9fff])\s+([\u3400-\u9fff])/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function clip(value, max) {
  const text = String(value || '')
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** Parse "3", "3-5", "3,5,9" into page numbers. */
function parsePages(spec) {
  const value = String(spec || '').trim()
  if (!value) return []
  const pages = new Set()
  for (const part of value.split(/[,，、;；\s]+/)) {
    const range = /^(\d+)\s*[-–~到至]\s*(\d+)$/.exec(part)
    if (range) {
      const from = Number(range[1])
      const to = Number(range[2])
      for (let page = Math.min(from, to); page <= Math.max(from, to) && page - Math.min(from, to) < 200; page++) pages.add(page)
      continue
    }
    const single = /^(\d+)$/.exec(part)
    if (single) pages.add(Number(single[1]))
  }
  return [...pages].sort((left, right) => left - right)
}

/** Find the material a name (or page) points at. */
function resolveMaterial(notebook, name) {
  const materials = notebook?.materials || []
  if (materials.length === 0) return undefined
  const needle = String(name || '').trim().toLowerCase()
  if (!needle) return materials.length === 1 ? materials[0] : undefined
  const exact = materials.find(material => material.name.toLowerCase() === needle)
  if (exact) return exact
  return materials.find(material => material.name.toLowerCase().includes(needle) || needle.includes(material.name.toLowerCase().replace(/\.[a-z0-9]+$/, '')))
}

/** Every ancestor path of a folder, including itself. */
function folderChain(folder) {
  const parts = String(folder || '').split('/').filter(Boolean)
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}

function ensureFolders(notebook, folder) {
  if (!Array.isArray(notebook.folders)) notebook.folders = []
  for (const path of folderChain(folder)) {
    if (!notebook.folders.includes(path)) notebook.folders.push(path)
  }
}

/**
 * Normalize a material's folder. Folders are user-defined paths such as
 * "教材/第一章" or "真题"; an empty string means the notebook root.
 */
function normalizeFolder(notebook, value) {
  const folder = String(value || '').trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/')
  if (folder) ensureFolders(notebook, folder)
  return folder
}

/** Parse a "p266-322" range out of a file name. */
function parsePageRange(name) {
  const match = /p\s*(\d+)\s*[-–~]\s*(\d+)/i.exec(String(name || ''))
  if (!match) return undefined
  const start = Number(match[1])
  const end = Number(match[2])
  if (!(start > 0) || end < start) return undefined
  return { start, end }
}

export function apply(ctx) {
  const profile = process.env.DSH_PROFILE || 'default'
  const stateFile = join(STORE_ROOT, `${profile.replace(/[^A-Za-z0-9._-]/g, '_')}.json`)
  const state = readStore(stateFile)
  const log = (level, message) => {
    try {
      const logger = ctx.logger
      if (logger && typeof logger[level] === 'function') logger[level](message)
    } catch {
      /* Logging must never break a request. */
    }
  }

  let persistTimer
  const persistNow = () => {
    try {
      writeStore(state, stateFile)
    } catch (error) {
      log('warn', `notebook: saving state failed: ${String(error)}`)
    }
  }
  const persistSoon = () => {
    if (persistTimer !== undefined) return
    persistTimer = setTimeout(() => {
      persistTimer = undefined
      persistNow()
    }, 450)
  }

  // One-time backfill for stores written before folders or book page numbers
// existed: keep the data usable, without inventing any folder structure.
  let migrated = false
  for (const notebook of state.notebooks) {
    if (!Array.isArray(notebook.folders)) {
      notebook.folders = []
      migrated = true
    }
    for (const material of notebook.materials || []) {
      if (typeof material.folder !== 'string') {
        material.folder = ''
        migrated = true
      }
      ensureFolders(notebook, material.folder)
      for (const page of material.pages || []) {
        const cleaned = tidyPageText(page.text)
        if (cleaned !== page.text) {
          page.text = cleaned
          migrated = true
        }
      }
      if (material.pageOffset === undefined) {
        const range = parsePageRange(material.name)
        if (range && material.pageCount === range.end - range.start + 1) {
          const offset = range.start - 1
          material.pageOffset = offset
          material.pageStart = 1 + offset
          material.pageEnd = material.pageCount + offset
          // Stored pages carry plain 1-based numbers; shift them once, and shift
          // the knowledge points that cite them by the same amount.
          for (const page of material.pages || []) page.number += offset
          for (const point of notebook.points || []) {
            if (point.materialId === material.id) point.pages = (point.pages || []).map(page => page + offset)
          }
        } else {
          material.pageOffset = 0
          material.pageStart = 1
          material.pageEnd = material.pageCount
        }
        migrated = true
      }
    }
  }
  if (migrated) persistNow()

  /** materialId → BM25 index, rebuilt when materials change. */
  const indexCache = new Map()
  const indexFor = notebookId => {
    const notebook = findNotebook(notebookId)
    if (!notebook) return undefined
    const cached = indexCache.get(notebookId)
    if (cached && cached.stamp === notebook.materialsStamp) return cached.index
    const index = buildIndex(notebook.materials)
    indexCache.set(notebookId, { stamp: notebook.materialsStamp, index })
    return index
  }
  const invalidate = notebookId => indexCache.delete(notebookId)

  const findNotebook = id => state.notebooks.find(notebook => notebook.id === id)
  const findNotebookByName = name => {
    const needle = String(name || '').trim()
    if (!needle) return undefined
    return state.notebooks.find(notebook => notebook.id === needle)
      || state.notebooks.find(notebook => notebook.title === needle)
      || state.notebooks.find(notebook => notebook.title.includes(needle) || needle.includes(notebook.title))
  }

  function requireNotebook(id, name) {
    const notebook = (id ? findNotebook(id) : undefined) || findNotebookByName(id) || findNotebookByName(name)
    if (!notebook) {
      const titles = state.notebooks.map(item => `《${item.title}》`).join('、') || '（还没有笔记本）'
      const error = new Error(`找不到这个笔记本。现有笔记本：${titles}。先调用 notebook_list。`)
      error.code = 'notebook-missing'
      throw error
    }
    return notebook
  }

  function touch(notebook) {
    notebook.updatedAt = Date.now()
    persistSoon()
  }

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */

  function uniqueMaterialName(notebook, name) {
    const taken = new Set(notebook.materials.map(material => material.name))
    if (!taken.has(name)) return name
    const match = /^(.*?)(\.[A-Za-z0-9]+)?$/.exec(name)
    const base = match?.[1] || name
    const extension = match?.[2] || ''
    for (let index = 2; index < 1000; index++) {
      const candidate = `${base} (${index})${extension}`
      if (!taken.has(candidate)) return candidate
    }
    return `${base} (${Date.now()})${extension}`
  }

  function addMaterial(notebook, rawName, bytes, options = {}) {
    const requested = String(rawName || 'materials').replace(/[\\/:*?"<>|]/g, '_').slice(0, 160)
    // Never reuse an existing material's identity: its knowledge points hold
    // page numbers that would silently point at different text after a replace.
    const name = uniqueMaterialName(notebook, requested)
    const extension = (/\.([A-Za-z0-9]+)$/.exec(name)?.[1] || '').toLowerCase()
    const folder = normalizeFolder(notebook, options.folder)
    const extracted = extractPages(name, bytes)
    // A file named "…_p266-322.pdf" is one volume of one book: keep the book's
    // own page numbers so citations match the printed page, and so volumes of
    // the same book never repeat page numbers.
    const range = parsePageRange(requested)
    const pageOffset = range && extracted.pages.length === range.end - range.start + 1 ? range.start - 1 : 0
    const pages = extracted.pages.map((text, index) => ({
      number: index + 1 + pageOffset,
      title: extracted.titles ? extracted.titles[index] : undefined,
      text: tidyPageText(text),
    }))
    if (pages.length === 0) {
      const error = new Error('这份资料没有可读的文字')
      error.code = 'material-empty'
      throw error
    }
    const pageStart = pages[0].number
    const pageEnd = pages[pages.length - 1].number
    const total = notebook.materials.reduce((sum, material) => sum + material.chars, 0)
    const chars = pages.reduce((sum, page) => sum + page.text.length, 0)
    if (total + chars > MAX_NOTEBOOK_CHARS) {
      const error = new Error(`这个笔记本的资料已经接近上限（约 ${Math.round(MAX_NOTEBOOK_CHARS / 10000)} 万字），请新建一个笔记本`); 
      error.code = 'material-too-large'
      throw error
    }
    const material = {
      id: newId('mat'),
      name,
      kind: extracted.kind || extension,
      bytes: bytes.length,
      pageCount: pages.length,
      pageStart,
      pageEnd,
      pageOffset,
      chars,
      addedAt: Date.now(),
      notes: extracted.notes || [],
      folder,
      pages,
    }
    notebook.materials.push(material)
    notebook.materialsStamp = randomUUID()
    invalidate(notebook.id)
    touch(notebook)
    persistNow()
    return material
  }

  function removeMaterial(notebook, materialId) {
    const before = notebook.materials.length
    notebook.materials = notebook.materials.filter(material => material.id !== materialId)
    notebook.points = notebook.points.filter(point => point.materialId !== materialId)
    notebook.materialsStamp = randomUUID()
    invalidate(notebook.id)
    touch(notebook)
    persistNow()
    return before !== notebook.materials.length
  }

  /* ---------------------------------------------------------------- */
  /* Study records                                                     */
  /* ---------------------------------------------------------------- */

  function normalizePointInput(notebook, input) {
    const material = resolveMaterial(notebook, input.materialId)
      || resolveMaterial(notebook, input.material)
      || (notebook.materials.length === 1 ? notebook.materials[0] : undefined)
    const title = String(input.title || '').trim()
    if (!title) return undefined
    const requested = normalizePages(input.pages)
    let pages = requested
    if (material) {
      const start = material.pageStart || 1
      const end = material.pageEnd || material.pageCount
      pages = requested.filter(page => page >= start && page <= end)
      // A page outside the material must not become the first page: the recorded
      // page drives citations and the coverage chart, so refuse it and say range.
      if (requested.length > 0 && pages.length === 0) {
        const range = start === end ? `p${start}` : `p${start}–p${end}`
        const error = new Error(`《${material.name}》的页码范围是 ${range}，页码「${input.pages}」超出范围`)
        error.code = 'page-out-of-range'
        throw error
      }
      if (pages.length === 0) pages = [start]
    }
    if (pages.length === 0) pages = [1]
    return {
      title: title.slice(0, 120),
      materialId: material ? material.id : '',
      materialName: material ? material.name : '',
      pages,
    }
  }

  function logStudy(notebook, points, note, day, minutes) {
    const when = day ? startOfDay(new Date(`${day}T12:00:00`).getTime()) : Date.now()
    const key = day ? day : dayKey(when)
    const cleaned = (points || []).map(point => normalizePointInput(notebook, point)).filter(Boolean)
    if (cleaned.length === 0) {
      const error = new Error('没有可记录的知识点：请至少写一条今天学到的内容')
      error.code = 'study-empty'
      throw error
    }
    const existingSession = notebook.sessions.find(session => session.day === key)
    const session = existingSession || { id: newId('day'), day: key, at: when, points: [], note: '', minutes: 0 }
    if (!existingSession) notebook.sessions.push(session)
    for (const cleanedPoint of cleaned) {
      const duplicate = notebook.points.find(point => point.materialId === cleanedPoint.materialId
        && point.title === cleanedPoint.title
        && point.pages.join(',') === cleanedPoint.pages.join(','))
      if (duplicate) {
        session.points = [...new Set([...session.points, duplicate.id])]
        continue
      }
      const point = newPoint({
        title: cleanedPoint.title,
        materialId: cleanedPoint.materialId,
        materialName: cleanedPoint.materialName,
        pages: cleanedPoint.pages,
      })
      notebook.points.push(point)
      session.points = [...new Set([...session.points, point.id])]
    }
    if (note) session.note = String(note).slice(0, 400)
    const spent = Math.max(0, Math.min(24 * 60, Math.round(Number(minutes) || 0)))
    if (spent > 0) session.minutes = (session.minutes || 0) + spent
    notebook.sessions = notebook.sessions.slice(-400)
    touch(notebook)
    persistNow()
    return session
  }

  function reviewQuiz(notebook, quizId, results) {
    const quiz = (notebook.quizzes || []).find(item => item.id === quizId)
    if (!quiz) {
      const error = new Error('找不到这次小测')
      error.code = 'quiz-missing'
      throw error
    }
    const now = Date.now()
    let correct = 0
    quiz.results = quiz.results || {}
    let applied = 0
    for (const result of results || []) {
      const question = quiz.questions.find(item => item.id === result.id)
      if (!question) continue
      // Grading is once per question: a retried or double-submitted request must
      // not move the review schedule twice for the same answer.
      if (quiz.results[question.id]) continue
      const isCorrect = Boolean(result.correct)
      applied++
      quiz.results[question.id] = { correct: isCorrect, answer: clip(result.answer, 500), at: now }
      for (const pointId of question.pointIds || []) {
        const index = notebook.points.findIndex(point => point.id === pointId)
        if (index < 0) continue
        notebook.points[index] = reviewPoint(notebook.points[index], isCorrect, now)
      }
    }
    if (applied === 0) {
      const answered = quiz.questions.filter(question => quiz.results[question.id])
      return { quiz, correct: answered.filter(question => quiz.results[question.id].correct).length, total: quiz.questions.length }
    }
    quiz.answeredAt = now
    quiz.correct = quiz.questions.filter(question => quiz.results[question.id] && quiz.results[question.id].correct).length
    quiz.total = quiz.questions.length
    quiz.status = Object.keys(quiz.results).length >= quiz.questions.length ? 'done' : 'partial'
    touch(notebook)
    persistNow()
    return { quiz, correct: quiz.correct, total: quiz.questions.length }
  }

  function planFor(notebook, at = Date.now()) {
    const summary = summarize(notebook, at)
    const todayKey = dayKey(at)
    const todaySession = notebook.sessions.find(session => session.day === todayKey)
    const todayPoints = todaySession ? notebook.points.filter(point => todaySession.points.includes(point.id)) : []
    const duePoints = notebook.points.filter(point => isDue(point, at))
    const weakPoints = [...notebook.points].filter(point => (point.strength || 0) < 0.45).sort((left, right) => (left.strength || 0) - (right.strength || 0))
    const candidates = new Map()
    const push = (materialId, page) => {
      const material = notebook.materials.find(item => item.id === materialId)
      if (!material) return
      const pageRecord = material.pages.find(item => item.number === page)
      if (!pageRecord || !pageRecord.text) return
      const key = `${materialId}:${page}`
      if (candidates.has(key)) return
      candidates.set(key, {
        materialId,
        materialName: material.name,
        page,
        title: pageRecord.title,
        chars: pageRecord.text.length,
      })
    }
    for (const point of [...todayPoints, ...duePoints]) for (const page of point.pages || []) push(point.materialId, page)
    if (candidates.size === 0) {
      for (const material of notebook.materials) {
        for (const page of material.pages.slice(0, 3)) push(material.id, page.number)
      }
    }
    const index = indexFor(notebook.id)
    const terms = [...todayPoints, ...duePoints].flatMap(point => point.pages.map(page => ({ point, page })))
    const candidatePages = []
    for (const candidate of [...candidates.values()].slice(0, 10)) {
      const material = notebook.materials.find(item => item.id === candidate.materialId)
      const pageRecord = material && material.pages.find(item => item.number === candidate.page)
      const related = terms.find(item => item.point.materialId === candidate.materialId && item.point.pages.includes(candidate.page))
      const excerpt = pageRecord
        ? clip(pageRecord.text.replace(/\s+/g, ' ').slice(0, 420), 420)
        : ''
      candidatePages.push({
        materialId: candidate.materialId,
        materialName: candidate.materialName,
        page: candidate.page,
        title: candidate.title,
        excerpt,
        point: related ? related.point.title : undefined,
        chars: candidate.chars,
      })
    }
    void index
    return {
      notebookId: notebook.id,
      notebookTitle: notebook.title,
      at,
      totalPoints: summary.totalPoints,
      due: summary.due,
      weak: summary.weak,
      solid: summary.solid,
      average: summary.average,
      streak: summary.streak,
      todayPoints: todayPoints.map(point => ({ id: point.id, title: point.title, materialName: point.materialName, pages: point.pages, strength: point.strength })),
      duePoints: duePoints.slice(0, 20).map(point => ({ id: point.id, title: point.title, materialName: point.materialName, pages: point.pages, hits: point.hits, misses: point.misses })),
      weakPoints: weakPoints.slice(0, 20).map(point => ({ id: point.id, title: point.title, materialName: point.materialName, pages: point.pages, strength: point.strength })),
      candidatePages,
    }
  }

  /* ---------------------------------------------------------------- */
  /* Agent                                                             */
  /* ---------------------------------------------------------------- */

  const agents = new Map()
  const creating = new Map()
  /** Notebooks with an answer in flight. */
  const inflight = new Set()

  function notebookPrompt(notebookId) {
    return () => {
      const notebook = findNotebook(notebookId)
      if (!notebook) {
        return [
          '你现在在「学习笔记本」里，但这个笔记本已经不存在了。',
          '请告诉用户重新新建笔记本，不要编造内容。',
        ].join('\n')
      }
      const summary = summarize(notebook, Date.now())
      const lines = []
      lines.push('你在一间「学习笔记本」里，只根据用户上传的资料回答问题、出题和记录进度。')
      lines.push('')
      lines.push('## 铁律')
      lines.push('1. 你的一切记忆只能来自这个笔记本里用户上传的资料。不得使用训练数据、常识补全、网络或猜测来回答问题，也不得引用资料之外的书或页码。')
      lines.push('2. 每个结论后面都要标出处，格式固定：`【《资料名》第 12 页】`。多个出处并列写。没有出处的内容不要写。')
      lines.push('3. 如果资料里没有相关内容，直接说「资料里没有写到这一点」，并说明你查了哪些资料与页码范围；不要用别处的知识补上。')
      lines.push('4. 回答前先用 `notebook_lookup` 检索、必要时用 `notebook_page` 读整页。拿到页内容后再组织答案。')
      lines.push('5. 页码一律使用资料里的原始页码（工具返回的页码），不要自己换算或估计。')
      lines.push('')
      lines.push('## 这个笔记本')
      lines.push(`- 名称：${notebook.title}`)
      lines.push(`- id：${notebook.id}`)
      if (notebook.materials.length === 0) {
        lines.push('- 资料：还没有上传。请先让用户上传资料，在此之前不要回答任何知识性问题。')
      } else {
        lines.push(`- 资料（共 ${notebook.materials.length} 份，按文件夹分组）：`)
        const folders = [...(notebook.folders || [])].sort()
        const describe = material => {
          const range = material.pageStart === material.pageEnd ? `p${material.pageStart}` : `p${material.pageStart}–p${material.pageEnd}`
          return `    - 《${material.name}》${material.pageCount} 页（页码 ${range}）`
        }
        const loose = notebook.materials.filter(material => !material.folder)
        if (loose.length > 0) {
          lines.push('  - （根目录）')
          for (const material of loose) lines.push(describe(material))
        }
        for (const folder of folders) {
          const items = notebook.materials.filter(material => material.folder === folder)
          if (items.length === 0) continue
          lines.push(`  - ${folder}`)
          for (const material of items) lines.push(describe(material))
        }
        lines.push('  （引用页码时用资料自己的页码（即上面的 p 范围），写成【《资料名》第 N 页】，不写文件夹。）')
      }
      lines.push(`- 学习进度：知识点 ${summary.totalPoints} 个，今天到期 ${summary.due} 个，掌握不牢 ${summary.weak} 个`)
      if (notebook.materials.length === 0) {
        lines.push('')
        lines.push('用户上传资料之后，你才能回答知识问题。现在只能介绍用法、等资料，或帮用户新建笔记本。')
      } else {
        lines.push('')
        lines.push('## 出小测')
        lines.push('用户报告今天的学习进度后：')
        lines.push('1. 先用 `notebook_progress` 的 `study` 动作记录这次报告（拆成若干条知识点，带资料名和页码），工具会返回今天要复习的范围和可出题的资料页。')
        lines.push('2. 只从工具返回的「可出题的资料页」里出题，题面与答案都必须能在这些页找到。')
        lines.push('3. 默认出 3–6 道，题形混合：名词解释、简答、填空。每题一行，用这个格式，不要在题面里写答案：')
        lines.push('   `* 第1题：题干……【《资料名》第 12 页】`')
        lines.push('4. 然后另起一段，写「参考答案」小节，逐题给出 1–3 句答案与页码。')
        lines.push('5. 不要问与资料无关的问题，也不要出资料里没有答案的题。')
        lines.push('')
        lines.push('## 平时提问')
        lines.push('直接回答，先给结论，再给依据和页码；必要时分点。用中文回答，除非用户用别的语言提问。')
      }
      return lines.join('\n')
    }
  }

  function applyAgentSetup(notebookId) {
    return async agentCtx => {
      // The notebook agent composes the Host tools itself: its prompt section
      // and tool mask are the only composition it needs, and they live in this
      // agent's own scope. The mask fails closed: without it the agent could
      // reach tools whose results are not grounded in the uploaded pages.
      agentCtx.systemPrompt.section({
        name: 'notebook:grounding',
        order: 120,
        text: notebookPrompt(notebookId),
      })
      agentCtx.tools.restrict({ allow: [...NOTEBOOK_ALLOWED_TOOLS] })
      try {
        agentCtx.tools.guard(execution => {
          if (NOTEBOOK_ALLOWED_TOOLS.has(execution.name)) return undefined
          return { reason: `笔记本模式只允许使用资料检索与进度工具，${execution.name} 在这里不可用。` }
        })
      } catch (error) {
        log('warn', `notebook: tool guard failed: ${String(error)}`)
      }
    }
  }

  async function ensureAgentInner(notebookId) {
    const existing = agents.get(notebookId)
    if (existing && ctx.agents.get(existing.agent.id) === existing.agent) {
      clearTimeout(existing.timer)
      existing.timer = undefined
      return existing
    }
    const notebook = findNotebook(notebookId)
    if (!notebook) throw Object.assign(new Error('笔记本不存在'), { code: 'notebook-missing' })
    let handle
    if (notebook.agentSessionId) {
      try {
        handle = await ctx.agents.resume({
          resumeSessionId: notebook.agentSessionId,
          setup: applyAgentSetup(notebookId),
        })
      } catch (error) {
        log('warn', `notebook: resuming agent failed, starting a new one: ${String(error)}`)
      }
    }
    if (!handle) {
      const sessionId = `notebook-${notebookId}-${randomUUID()}`
      let agentOptions = {}
      try {
        const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
        if (selection && selection.provider && selection.model) {
          agentOptions = {
            provider: selection.provider,
            model: selection.model,
            ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
          }
        }
      } catch (error) {
        log('warn', `notebook: reading the default model failed: ${String(error)}`)
      }
      try {
        handle = await ctx.agents.create({
          sessionId,
          meta: {
            cwd: ctx.get('workingDirectory')?.current?.() || homedir(),
            origin: 'subagent',
            delegationDepth: 0,
          },
          agentOptions,
          setup: applyAgentSetup(notebookId),
        })
      } catch (error) {
        throw Object.assign(new Error(`创建笔记本 Agent 失败：${error && error.stack ? error.stack : String(error)}`), { code: 'agent-create' })
      }
      notebook.agentSessionId = sessionId
      touch(notebook)
    }
    try {
      ctx.get('approval')?.setPolicy?.(handle.agent, 'never')
    } catch (error) {
      log('warn', `notebook: approval policy failed: ${String(error)}`)
    }
    const entry = { handle, agent: handle.agent, notebookId }
    agents.set(notebookId, entry)
    return entry
  }

  function ensureAgent(notebookId) {
    const pending = creating.get(notebookId)
    if (pending !== undefined) return pending
    const promise = ensureAgentInner(notebookId).finally(() => {
      if (creating.get(notebookId) === promise) creating.delete(notebookId)
    })
    creating.set(notebookId, promise)
    return promise
  }

  function scheduleAgentRelease(notebookId) {
    const entry = agents.get(notebookId)
    if (!entry) return
    clearTimeout(entry.timer)
    entry.timer = setTimeout(async () => {
      agents.delete(notebookId)
      try {
        await entry.handle.dispose()
      } catch {
        /* The session remains resumable. */
      }
    }, AGENT_IDLE_MS)
    entry.timer.unref?.()
  }

  async function waitForTurnEnd(agent, startSeq, timeoutMs) {
    const deadline = Date.now() + timeoutMs
    let sawStart = false
    while (Date.now() < deadline) {
      await Promise.race([agent.whenIdle(), delay(Math.min(1000, Math.max(80, deadline - Date.now())))])
      let events = []
      try {
        events = agent.session.snapshotEvents(startSeq)
      } catch {
        return true
      }
      if (events.some(event => event.type === 'turn/start')) sawStart = true
      if (events.some(event => event.type === 'turn/end')) return false
      if (agent.status === 'idle' && sawStart) {
        await delay(120)
        try {
          if (agent.session.snapshotEvents(startSeq).some(event => event.type === 'turn/end')) return false
        } catch {
          return true
        }
        return true
      }
    }
    return true
  }

  function turnResult(agent, startSeq, timedOut) {
    let events = []
    try {
      events = agent.session.snapshotEvents(startSeq)
    } catch {
      events = []
    }
    const end = [...events].reverse().find(event => event.type === 'turn/end')
    if (timedOut) return { text: '', error: '回答超时，已停止。可以再问一次，或把问题缩小到某一页。', timedOut: true }
    if (end?.data?.reason?.kind === 'error') {
      return { text: '', error: end.data.reason.error?.message || '模型请求失败' }
    }
    if (end?.data?.reason?.kind === 'aborted') return { text: '', error: '已停止' }
    if (end?.data?.reason?.kind === 'blocked') return { text: '', error: '会话被阻止（可能已归档）' }
    let text = ''
    let reasoning = ''
    for (let index = events.length - 1; index >= 0; index--) {
      const event = events[index]
      if (event.type !== 'assistant/message') continue
      const blocks = event.data?.message?.content || []
      const body = blocks.filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
      if (body) {
        text = body
        break
      }
      if (!reasoning) {
        reasoning = blocks.filter(block => block.type === 'reasoning' || block.type === 'thinking').map(block => block.text || '').join('\n')
      }
    }
    if (!text) return { text: '', error: '模型没有生成文字回复', reasoning: clip(reasoning, 500) }
    return { text, error: undefined }
  }

  /** Pull page citations out of an answer and map them to material ids. */
  function extractCitations(notebook, text) {
    const hits = []
    const seen = new Set()
    const materialNames = notebook.materials.map(material => ({ id: material.id, name: material.name, base: material.name.replace(/\.[a-z0-9]+$/i, '') }))
    const push = (materialName, pages) => {
      const matched = resolveMaterial(notebook, materialName)
        || materialNames.find(item => item.name === materialName || item.base === materialName)
      if (!matched) return
      for (const page of pages) {
        const key = `${matched.id}:${page}`
        if (seen.has(key)) continue
        seen.add(key)
        hits.push({ materialId: matched.id, materialName: matched.name, page })
      }
    }
    const pattern = /【\s*《?([^》】\n]{1,80})》?\s*第\s*([0-9][0-9,，、\-–~\s]*)\s*页\s*(?:[】）)]|$)/g
    let match
    while ((match = pattern.exec(text)) !== null) push(match[1].trim(), parsePages(match[2]))
    if (hits.length === 0) {
      // Fall back to bare page mentions when the notebook has a single material.
      if (notebook.materials.length === 1) {
        const bare = /第\s*([0-9][0-9,，、\-–~\s]*)\s*页/g
        while ((match = bare.exec(text)) !== null) push(notebook.materials[0].name, parsePages(match[1]))
      }
    }
    return hits
  }

  /** Recognise the quiz lines the prompt asks for. */
  function extractAnswers(text) {
    const marker = text.lastIndexOf('参考答案')
    if (marker < 0) return new Map()
    const section = text.slice(marker + '参考答案'.length)
    const answers = new Map()
    for (const raw of section.split('\n')) {
      const line = raw.replace(/[*#>`]/g, '').trim()
      const match = /^(?:第\s*)?(\d+)\s*[.、):：题]\s*(.+)$/.exec(line)
      if (!match) continue
      const body = match[2].replace(/【[^】]*】/g, '').trim()
      if (body) answers.set(Number(match[1]), body.slice(0, 500))
    }
    return answers
  }

  function extractQuiz(notebook, text, fallbackPointIds = []) {
    const questions = []
    // Models vary the bullet and the optional label between "题" and the colon,
    // so normalise the line prefix and accept both shapes.
    const normalized = String(text || '').replace(/^[\s>*#\-•]+/gm, '')
    const pattern = /^第\s*(\d+)\s*题\s*(?:[（(][^）)]{1,20}[）)])?\s*[：:]?\s*(.+)$/gm
    let match
    const seen = new Set()
    while ((match = pattern.exec(normalized)) !== null) {
      const number = Number(match[1])
      const body = match[2].trim()
      if (!body || seen.has(number)) continue
      seen.add(number)
      const citation = extractCitations(notebook, body)
      const plain = body.replace(/【[^】]*】/g, '').trim()
      const pageHint = citation[0]
      let pointIds = []
      for (const hit of citation) {
        const matched = notebook.points.filter(point => point.materialId === hit.materialId && (point.pages || []).includes(hit.page))
        pointIds = [...new Set([...pointIds, ...matched.map(point => point.id)])]
      }
      // A question drawn from the pages offered in this turn's plan trains the
      // points that made those pages candidates, even when the citation page is
      // adjacent to the recorded one.
      if (pointIds.length === 0) pointIds = fallbackPointIds.slice(0, 6)
      questions.push({
        id: `q-${match[1]}-${Math.random().toString(36).slice(2, 6)}`,
        number: Number(match[1]),
        text: plain,
        citation: pageHint ? { materialId: pageHint.materialId, materialName: pageHint.materialName, page: pageHint.page } : undefined,
        pointIds,
      })
    }
    return questions
  }

  async function chat(notebookId, question, display) {
    const notebook = requireNotebook(notebookId)
    if (notebook.materials.length === 0) {
      const error = new Error('这个笔记本还没有资料。先上传资料，再提问。')
      error.code = 'no-materials'
      throw error
    }
    const shown = String(display || '').trim() || question
    const entry = await ensureAgent(notebook.id)
    const startSeq = entry.agent.session.seq
    const todayKey = dayKey()
    const todaySession = notebook.sessions.find(session => session.day === todayKey)
    const note = {
      notebookId: notebook.id,
      title: notebook.title,
      materials: notebook.materials.map(material => ({ name: material.name, pages: material.pageCount })),
      todayReported: todaySession ? todaySession.points.length : 0,
      due: summarize(notebook).due,
    }
    const payload = [
      `（笔记本上下文 · ${notebook.title}）资料：${note.materials.map(material => `《${material.name}》${material.pages} 页`).join('、')}。今天已记录 ${note.todayReported} 个知识点，到期复习 ${note.due} 个。只依据这些资料回答，每个结论标【《资料名》第 N 页】。`,
      '',
      question,
    ].join('\n')
    const message = {
      id: `notebook-msg-${randomUUID()}`,
      role: 'user',
      content: [{ type: 'text', text: payload }],
      source: { kind: 'user' },
    }
    try {
      entry.agent.followup(message)
    } catch (error) {
      throw Object.assign(new Error(error?.message || '无法启动回答'), { code: 'followup-failed' })
    }
    const timedOut = await waitForTurnEnd(entry.agent, startSeq, TURN_TIMEOUT_MS)
    if (timedOut) {
      try {
        entry.agent.cancel({ kind: 'user' })
      } catch {
        /* Already settled. */
      }
    }
    const result = turnResult(entry.agent, startSeq, timedOut)
    scheduleAgentRelease(notebook.id)
    if (result.error) {
      // A failed turn still belongs in the conversation: the learner should see
      // what went wrong next to the question instead of losing the question.
      const failedAt = Date.now()
      notebook.messages.push(
        { id: newId('m'), role: 'user', text: shown, at: failedAt },
        { id: newId('m'), role: 'assistant', text: `（没有回答：${result.error}）`, at: failedAt, failed: true, citations: [], questions: [] },
      )
      notebook.messages = notebook.messages.slice(-MAX_MESSAGES)
      touch(notebook)
      persistNow()
      return { text: '', error: result.error, citations: [], questions: [] }
    }
    const citations = extractCitations(notebook, result.text)
    const plan = planFor(notebook)
    const planPointIds = [...new Set([...(plan.todayPoints || []), ...(plan.duePoints || [])].map(point => point.id))]
    const questions = extractQuiz(notebook, result.text, planPointIds)
    const answers = extractAnswers(result.text)
    for (const question of questions) {
      const answer = answers.get(question.number)
      if (answer) question.answer = answer
    }
    const now = Date.now()
    const userMessage = { id: newId('m'), role: 'user', text: shown, at: now }
    const assistantMessage = {
      id: newId('m'),
      role: 'assistant',
      text: result.text,
      at: now,
      citations,
      questions: questions.length > 0 ? questions : undefined,
    }
    notebook.messages.push(userMessage, assistantMessage)
    notebook.messages = notebook.messages.slice(-MAX_MESSAGES)
    if (questions.length > 0) {
      notebook.quizzes.push({
        id: newId('quiz'),
        at: now,
        day: dayKey(now),
        sourceMessageId: assistantMessage.id,
        questions,
        results: {},
        status: 'open',
      })
      notebook.quizzes = notebook.quizzes.slice(-60)
    }
    touch(notebook)
    persistNow()
    return { text: result.text, citations, questions, messageId: assistantMessage.id, error: undefined }
  }

  /* ---------------------------------------------------------------- */
  /* Service surface (shared by HTTP and tools)                        */
  /* ---------------------------------------------------------------- */

  const service = {
    listNotebooksForAgent() {
      return state.notebooks.map(notebook => ({
        id: notebook.id,
        title: notebook.title,
        materials: notebook.materials.map(material => `${material.folder || '根目录'}：《${material.name}》（${material.pageCount} 页，p${material.pageStart || 1}–p${material.pageEnd || material.pageCount}）`),
        pages: notebook.materials.reduce((sum, material) => sum + material.pageCount, 0),
        points: notebook.points.length,
      }))
    },
    lookup(notebookId, query, limit) {
      const notebook = requireNotebook(notebookId)
      const index = indexFor(notebook.id)
      const hits = index ? index.search(query || '', typeof limit === 'number' ? Math.max(1, Math.min(12, limit)) : 6) : []
      // A tool output must be lossless JSON: drop an absent optional title
      // instead of carrying `undefined` into the canonical value.
      const results = hits.map(hit => {
        if (hit.title === undefined) {
          const { title: _title, ...rest } = hit
          return rest
        }
        return hit
      })
      return { notebookTitle: notebook.title, results }
    },
    readPages(notebookId, materialName, pagesSpec, around) {
      const notebook = requireNotebook(notebookId)
      const material = resolveMaterial(notebook, materialName)
      if (!material) {
        const error = new Error(`找不到资料「${materialName || ''}」。现有资料：${notebook.materials.map(item => item.name).join('、') || '（无）'}`)
        error.code = 'material-missing'
        throw error
      }
      let numbers = parsePages(pagesSpec)
      const padding = Math.max(0, Math.min(2, Number(around) || 0))
      const start = material.pageStart || 1
      const end = material.pageEnd || material.pageCount
      if (numbers.length === 0) numbers = [start]
      const expanded = new Set()
      for (const number of numbers) {
        for (let page = number - padding; page <= number + padding; page++) {
          if (page >= start && page <= end) expanded.add(page)
        }
      }
      const pages = [...expanded].sort((left, right) => left - right).map(number => {
        const record = material.pages.find(page => page.number === number)
        return { materialName: material.name, page: number, text: record ? record.text : '' }
      })
      return { notebookTitle: notebook.title, pages }
    },
    recordStudy(notebookId, points, note) {
      const notebook = requireNotebook(notebookId)
      logStudy(notebook, points, note)
      return planFor(notebook)
    },
    progressPlan(notebookId) {
      const notebook = requireNotebook(notebookId)
      return planFor(notebook)
    },
  }

  /* ---------------------------------------------------------------- */
  /* HTTP                                                              */
  /* ---------------------------------------------------------------- */

  function writeJson(res, status, body) {
    try {
      res.statusCode = status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify(body))
    } catch {
      try {
        res.statusCode = 500
        res.end('{"ok":false}')
      } catch {
        /* Response already gone. */
      }
    }
  }

  const ok = value => ({ ok: true, value })
  const fail = (message, code) => ({ ok: false, error: { message, ...(code === undefined ? {} : { code }) } })

  async function readBody(req, limit) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) {
        const error = new Error(`文件太大（上限 ${Math.round(limit / 1024 / 1024)}MB）`)
        error.code = 'too-large'
        throw error
      }
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }

  async function readJsonBody(req, limit = 4 * 1024 * 1024) {
    const buffer = await readBody(req, limit)
    if (buffer.length === 0) return {}
    return JSON.parse(buffer.toString('utf8'))
  }

  function materialUpload(body) {
    const notebookId = String(body.notebookId || '')
    const target = requireNotebook(notebookId)
    const name = String(body.name || 'materials')
    const base64 = String(body.data || '')
    if (!base64) throw Object.assign(new Error('没有收到文件内容'), { code: 'upload-empty' })
    const bytes = Buffer.from(base64, 'base64')
    const material = addMaterial(target, name, bytes, { folder: body.folder })
    return {
      notebook: publicNotebook(target),
      material: {
        id: material.id,
        name: material.name,
        pageCount: material.pageCount,
        pageStart: material.pageStart,
        pageEnd: material.pageEnd,
        notes: material.notes,
        folder: material.folder,
      },
    }
  }

  const handler = async (req, res) => {
    try {
      if (req.headers[READ_HEADER] !== '1') {
        writeJson(res, 403, fail('forbidden'))
        return
      }
      const url = new URL(req.url || '/', 'http://dsh.internal')
      const path = url.pathname.replace(/\/+$/, '')
      const method = req.method || 'GET'

      if (method === 'GET' && path === `${ROUTE}/state`) {
        writeJson(res, 200, ok({ notebooks: state.notebooks.map(notebook => publicNotebook(notebook)) }))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/notebooks`) {
        const body = await readJsonBody(req)
        const notebook = createNotebook(body.title)
        notebook.folders = []
        state.notebooks.push(notebook)
        persistNow()
        writeJson(res, 200, ok({ notebook: publicNotebook(notebook), notebooks: state.notebooks.map(item => publicNotebook(item)) }))
        return
      }
      if (method === 'POST' && (path === `${ROUTE}/notebooks/folders` || path === `${ROUTE}/notebooks/groups`)) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        const requested = String(body.folder || body.group || '').trim().replace(/^\/+|\/+$/g, '').slice(0, 80)
        if (!requested) {
          writeJson(res, 400, fail('文件夹名不能为空', 'folder-empty'))
          return
        }
        ensureFolders(notebook, requested)
        touch(notebook)
        persistNow()
        writeJson(res, 200, ok({ notebook: publicNotebook(notebook) }))
        return
      }
      if (method === 'PATCH' && path === `${ROUTE}/notebooks`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.id)
        if (typeof body.title === 'string' && body.title.trim()) notebook.title = body.title.trim().slice(0, 80)
        touch(notebook)
        persistNow()
        writeJson(res, 200, ok({ notebook: publicNotebook(notebook) }))
        return
      }
      if (method === 'DELETE' && path === `${ROUTE}/notebooks`) {
        const id = url.searchParams.get('id') || ''
        const before = state.notebooks.length
        state.notebooks = state.notebooks.filter(notebook => notebook.id !== id)
        if (state.notebooks.length === before) {
          writeJson(res, 404, fail('找不到这个笔记本', 'notebook-missing'))
          return
        }
        invalidate(id)
        const entry = agents.get(id)
        if (entry) {
          agents.delete(id)
          clearTimeout(entry.timer)
          void entry.handle.dispose().catch(() => {})
        }
        persistNow()
        writeJson(res, 200, ok({ notebooks: state.notebooks.map(notebook => publicNotebook(notebook)) }))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/materials`) {
        const body = await readJsonBody(req, MAX_UPLOAD_BODY)
        writeJson(res, 200, ok(materialUpload(body)))
        return
      }
      if (method === 'PATCH' && path === `${ROUTE}/materials`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        const material = notebook.materials.find(item => item.id === body.materialId)
        if (!material) {
          writeJson(res, 404, fail('找不到这份资料', 'material-missing'))
          return
        }
        if (typeof body.folder === 'string') material.folder = normalizeFolder(notebook, body.folder)
        touch(notebook)
        persistNow()
        writeJson(res, 200, ok({ notebook: publicNotebook(notebook) }))
        return
      }
      if (method === 'DELETE' && path === `${ROUTE}/materials`) {
        const notebook = requireNotebook(url.searchParams.get('notebookId') || '')
        const removed = removeMaterial(notebook, url.searchParams.get('materialId') || '')
        writeJson(res, 200, ok({ removed, notebook: publicNotebook(notebook) }))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/chat`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        const question = String(body.question || '').trim()
        if (!question) {
          writeJson(res, 400, fail('问题不能为空', 'empty'))
          return
        }
        // One answer at a time per notebook: a second turn would capture the
        // first turn's events and file them under the wrong question.
        if (inflight.has(notebook.id)) {
          writeJson(res, 409, fail('这个笔记本还在回答上一句，请稍等它结束', 'busy'))
          return
        }
        inflight.add(notebook.id)
        try {
          const answer = await chat(notebook.id, question, String(body.display || ''))
          writeJson(res, 200, ok({ ...answer, notebook: publicNotebook(notebook) }))
        } finally {
          inflight.delete(notebook.id)
        }
        return
      }
      if (method === 'POST' && path === `${ROUTE}/plan`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        writeJson(res, 200, ok(planFor(notebook)))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/study`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        logStudy(notebook, body.points || [], body.note, body.day, body.minutes)
        writeJson(res, 200, ok({ notebook: publicNotebook(notebook), plan: planFor(notebook) }))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/quiz`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        const quiz = (notebook.quizzes || []).find(item => item.id === body.quizId)
        writeJson(res, 200, ok({ quiz: quiz || null }))
        return
      }
      if (method === 'POST' && path === `${ROUTE}/quiz/review`) {
        const body = await readJsonBody(req)
        const notebook = requireNotebook(body.notebookId)
        const outcome = reviewQuiz(notebook, body.quizId, body.results || [])
        writeJson(res, 200, ok({ ...outcome, notebook: publicNotebook(notebook), plan: planFor(notebook) }))
        return
      }
      if (method === 'GET' && path === `${ROUTE}/dashboard`) {
        const notebook = requireNotebook(url.searchParams.get('notebookId') || '')
        const summary = summarize(notebook)
        const coverageEntries = coverage(notebook).map(entry => {
          const covered = new Set()
          for (const point of notebook.points) {
            if (point.materialId !== entry.materialId) continue
            for (const page of point.pages || []) covered.add(page)
          }
          return { ...entry, coveredPages: [...covered].sort((left, right) => left - right) }
        })
        writeJson(res, 200, ok({
          notebook: publicNotebook(notebook),
          summary,
          coverage: coverageEntries,
          plan: planFor(notebook),
        }))
        return
      }
      if (method === 'GET' && path === `${ROUTE}/text`) {
        const notebook = requireNotebook(url.searchParams.get('notebookId') || '')
        const materialId = url.searchParams.get('materialId') || ''
        const page = Number(url.searchParams.get('page') || 0)
        const material = notebook.materials.find(item => item.id === materialId)
        const record = material && material.pages.find(item => item.number === page)
        writeJson(res, 200, ok({ text: record ? record.text : '', material: material ? material.name : '', page }))
        return
      }
      writeJson(res, 404, fail('not found', 'not-found'))
    } catch (error) {
      const code = error && error.code
      const status = code === 'notebook-missing' ? 404 : code === 'too-large' || code === 'material-too-large' ? 413 : 400
      writeJson(res, status, fail(error && error.message ? error.message : String(error), typeof code === 'string' ? code : undefined))
    }
  }

  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'notebook: http routes')

  /* ---------------------------------------------------------------- */
  /* Tools                                                             */
  /* ---------------------------------------------------------------- */

  try {
    for (const definition of createNotebookTools(service)) {
      ctx.tools.register(definition)
    }
  } catch (error) {
    log('warn', `notebook: registering tools failed: ${String(error)}`)
  }

  ctx.effect(() => () => {
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer)
      persistTimer = undefined
    }
    persistNow()
    for (const entry of agents.values()) {
      clearTimeout(entry.timer)
      void entry.handle.dispose().catch(() => {})
    }
    agents.clear()
  }, 'notebook: teardown')

  mkdirSync(STORE_ROOT, { recursive: true })
  log('info', `notebook ready (${state.notebooks.length} notebooks, ${stateFile})`)
}
