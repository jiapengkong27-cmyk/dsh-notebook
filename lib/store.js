/**
 * dsh-notebook — durable notebook store.
 *
 * One JSON document per profile, written atomically. The session log keeps the
 * conversations; this store keeps the learning state that has no session
 * event: the uploaded materials, their page text, study reports, quiz records
 * and review schedule.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const STORE_VERSION = 1

/** Root directory holding every profile's notebook document. */
export const STORE_ROOT = process.env.DSH_NOTEBOOK_DIR || join(homedir(), '.dsh', 'notebook')

/** File name is profile-scoped so two profiles never share a notebook. */
export function storePath(profile = process.env.DSH_PROFILE || 'default') {
  const safe = String(profile).replace(/[^A-Za-z0-9._-]/g, '_') || 'default'
  return join(STORE_ROOT, `${safe}.json`)
}

export function emptyStore() {
  return { version: STORE_VERSION, notebooks: [], updatedAt: Date.now() }
}

/** Read the store, tolerating a missing or half-written file. */
export function readStore(file = storePath()) {
  try {
    if (!existsSync(file)) return emptyStore()
    const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notebooks)) return emptyStore()
    return { version: STORE_VERSION, notebooks: parsed.notebooks, updatedAt: Number(parsed.updatedAt) || Date.now() }
  } catch {
    return emptyStore()
  }
}

/** Write the store atomically: temp file in the same directory, then rename. */
export function writeStore(store, file = storePath()) {
  mkdirSync(STORE_ROOT, { recursive: true })
  const payload = JSON.stringify({ ...store, version: STORE_VERSION, updatedAt: Date.now() })
  const temporary = `${file}.${process.pid}.tmp`
  writeFileSync(temporary, payload, 'utf8')
  renameSync(temporary, file)
}

/** Identity for a new record. */
export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function createNotebook(title) {
  const now = Date.now()
  return {
    id: newId('nb'),
    title: String(title || '').trim().slice(0, 80) || '未命名笔记本',
    createdAt: now,
    updatedAt: now,
    materials: [],
    messages: [],
    sessions: [],
    points: [],
    quizzes: [],
    agentSessionId: undefined,
  }
}

/**
 * Trim a notebook before it travels to the browser: page bodies stay on the
 * Host, only identities, sizes and stats go to the page.
 */
export function publicNotebook(notebook, { includeMaterials = true } = {}) {
  return {
    id: notebook.id,
    title: notebook.title,
    createdAt: notebook.createdAt,
    updatedAt: notebook.updatedAt,
    folders: notebook.folders || [],
    materials: includeMaterials
      ? (notebook.materials || []).map(material => ({
        id: material.id,
        name: material.name,
        kind: material.kind,
        bytes: material.bytes,
        pageCount: material.pageCount,
        pageStart: material.pageStart || 1,
        pageEnd: material.pageEnd || material.pageCount,
        pageOffset: material.pageOffset || 0,
        addedAt: material.addedAt,
        notes: material.notes || [],
        folder: material.folder || '',
        pages: (material.pages || []).map(page => ({
          number: page.number,
          title: page.title,
          chars: page.text ? page.text.length : 0,
        })),
      }))
      : [],
    messages: notebook.messages || [],
    sessions: notebook.sessions || [],
    points: notebook.points || [],
    quizzes: notebook.quizzes || [],
    agentSessionId: notebook.agentSessionId,
  }
}