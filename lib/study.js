/**
 * dsh-notebook — review scheduling and progress analytics.
 *
 * A knowledge point is one thing the learner reported studying, remembered
 * with the material and pages it came from. Mastery is a small spaced-repetition
 * state: a strength value plus the interval the next review is due at.
 */

/** Days between successful reviews, indexed by streak length. */
export const REVIEW_STEPS = [1, 2, 4, 7, 15, 30, 60]

export const DAY_MS = 24 * 60 * 60 * 1000

/** A point starts weak; two clean quizzes are needed before it feels solid. */
export const INITIAL_STRENGTH = 0.2

export function clamp01(value) {
  return Math.max(0, Math.min(1, value))
}

/** Calendar day key (local time) such as `2026-12-02`. */
export function dayKey(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now())
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Start of the local day containing `value`. */
export function startOfDay(value) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value ?? Date.now())
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** A fresh knowledge point. */
export function newPoint({ title, materialId, materialName, pages, note }) {
  const now = Date.now()
  return {
    id: `kp-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: String(title || '').trim().slice(0, 120),
    materialId: materialId || '',
    materialName: materialName || '',
    pages: normalizePages(pages),
    note: String(note || '').slice(0, 400),
    strength: INITIAL_STRENGTH,
    streak: 0,
    dueAt: now,
    reviews: 0,
    hits: 0,
    misses: 0,
    createdAt: now,
    lastReviewedAt: undefined,
  }
}

export function normalizePages(pages) {
  const fromString = value => {
    const result = []
    for (const part of String(value).split(/[,，、;；\s]+/)) {
      const range = /^(\d+)\s*[-–~到至]\s*(\d+)$/.exec(part)
      if (range) {
        const from = Number(range[1])
        const to = Number(range[2])
        for (let page = Math.min(from, to); page <= Math.max(from, to) && page - Math.min(from, to) < 200; page++) result.push(page)
        continue
      }
      if (/^\d+$/.test(part)) result.push(Number(part))
    }
    return result
  }
  const list = Array.isArray(pages) ? pages : typeof pages === 'number' ? [pages] : typeof pages === 'string' ? fromString(pages) : []
  return [...new Set(list.map(value => Math.round(Number(value))).filter(value => Number.isFinite(value) && value >= 1))].sort((left, right) => left - right)
}

/**
 * Fold one quiz outcome into a point.
 * @param point - stored knowledge point.
 * @param correct - whether the learner recalled it.
 * @param at - review time.
 * @returns A new point object; the input is not mutated.
 */
export function reviewPoint(point, correct, at = Date.now()) {
  const next = { ...point }
  next.reviews = (point.reviews || 0) + 1
  next.lastReviewedAt = at
  if (correct) {
    next.hits = (point.hits || 0) + 1
    next.streak = Math.min((point.streak || 0) + 1, REVIEW_STEPS.length)
    next.strength = clamp01((point.strength || 0) + 0.32)
    // A first correct answer schedules the first step (tomorrow), not the second.
    next.dueAt = at + REVIEW_STEPS[Math.max(0, next.streak - 1)] * DAY_MS
  } else {
    next.misses = (point.misses || 0) + 1
    next.streak = 0
    next.strength = clamp01((point.strength || 0) - 0.34)
    next.dueAt = at + REVIEW_STEPS[0] * DAY_MS
  }
  return next
}

/** Whether a point is due for review at `at`. */
export function isDue(point, at = Date.now()) {
  return Number(point.dueAt || 0) <= at
}

/** Mastery label for one strength value. */
export function masteryBand(strength) {
  if (strength >= 0.85) return 'solid'
  if (strength >= 0.55) return 'stable'
  if (strength >= 0.3) return 'shaky'
  return 'weak'
}

/**
 * Aggregate a notebook's study log and knowledge points.
 * @param notebook - notebook record with `points` and `sessions`.
 * @param at - reference time.
 * @returns Progress summary used by both the dashboard and the agent tools.
 */
export function summarize(notebook, at = Date.now()) {
  const points = Array.isArray(notebook.points) ? notebook.points : []
  const sessions = Array.isArray(notebook.sessions) ? notebook.sessions : []
  const today = dayKey(at)
  const due = points.filter(point => isDue(point, at))
  const weak = points.filter(point => (point.strength || 0) < 0.45)
  const solid = points.filter(point => (point.strength || 0) >= 0.7)
  const byMaterial = new Map()
  for (const point of points) {
    const key = point.materialId || ''
    const bucket = byMaterial.get(key) || { materialId: key, materialName: point.materialName || '', total: 0, strength: 0, weak: 0, due: 0, pages: new Set() }
    bucket.total++
    bucket.strength += point.strength || 0
    if ((point.strength || 0) < 0.45) bucket.weak++
    if (isDue(point, at)) bucket.due++
    for (const page of point.pages || []) bucket.pages.add(page)
    byMaterial.set(key, bucket)
  }
  const materials = [...byMaterial.values()].map(bucket => ({
    materialId: bucket.materialId,
    materialName: bucket.materialName,
    total: bucket.total,
    average: bucket.total > 0 ? bucket.strength / bucket.total : 0,
    weak: bucket.weak,
    due: bucket.due,
    pages: [...bucket.pages].sort((left, right) => left - right),
  }))
  // A real 14-day window: days without a report stay in the series as zeros so
// the chart's height means "how much", not "how many sessions ago".
  const sessionByDay = new Map(sessions.map(session => [session.day, session]))
  const recent = []
  for (let offset = 13; offset >= 0; offset--) {
    const key = dayKey(at - offset * DAY_MS)
    const session = sessionByDay.get(key)
    recent.push({
      day: key,
      minutes: session ? session.minutes || 0 : 0,
      points: session ? (session.points || []).length : 0,
    })
  }
  const activeDays = new Set(sessions.map(session => session.day))
  let streak = 0
  for (let offset = 0; offset < 400; offset++) {
    const key = dayKey(at - offset * DAY_MS)
    if (activeDays.has(key)) streak++
    else if (offset > 0) break
  }
  return {
    at,
    today,
    totalPoints: points.length,
    due: due.length,
    weak: weak.length,
    solid: solid.length,
    reviewed: points.filter(point => (point.reviews || 0) > 0).length,
    average: points.length > 0 ? points.reduce((sum, point) => sum + (point.strength || 0), 0) / points.length : 0,
    sessions: sessions.length,
    minutes: sessions.reduce((sum, session) => sum + (session.minutes || 0), 0),
    streak,
    materials,
    recent,
    duePoints: due.slice(0, 40),
    weakPoints: [...weak].sort((left, right) => (left.strength || 0) - (right.strength || 0)).slice(0, 40),
  }
}

/**
 * Pages with no knowledge point yet, per material: the blind spots of study.
 * @param notebook - notebook record.
 * @param at - reference time.
 */
export function coverage(notebook, at = Date.now()) {
  const materials = Array.isArray(notebook.materials) ? notebook.materials : []
  const points = Array.isArray(notebook.points) ? notebook.points : []
  const today = at
  return materials.map(material => {
    const pageCount = material.pageCount || (material.pages ? material.pages.length : 0)
    const owned = points.filter(point => point.materialId === material.id)
    const covered = new Set()
    for (const point of owned) for (const page of point.pages || []) covered.add(page)
    const weakPages = new Set()
    for (const point of owned) if ((point.strength || 0) < 0.45) for (const page of point.pages || []) weakPages.add(page)
    const duePages = new Set()
    for (const point of owned) if (isDue(point, today)) for (const page of point.pages || []) duePages.add(page)
    return {
      materialId: material.id,
      materialName: material.name,
      pageCount,
      covered: covered.size,
      weakPages: [...weakPages].sort((left, right) => left - right),
      duePages: [...duePages].sort((left, right) => left - right),
      untouched: Math.max(0, pageCount - covered.size),
    }
  })
}