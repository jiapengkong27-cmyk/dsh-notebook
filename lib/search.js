/**
 * dsh-notebook — page search over uploaded materials.
 *
 * CJK text has no word spaces, so a page is indexed as character unigrams and
 * bigrams; Latin runs are indexed as lower-cased words. BM25 ranks pages so an
 * answer can quote the smallest set of pages that actually mention the topic.
 */

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/

/**
 * Split one text into index terms.
 * @param text - page or query text.
 * @returns term list, with duplicates kept for term frequency.
 */
export function tokenize(text) {
  const tokens = []
  const value = String(text || '').toLowerCase()
  let cjkRun = ''
  const flush = () => {
    if (cjkRun.length === 1) tokens.push(cjkRun)
    else {
      for (let index = 0; index < cjkRun.length; index++) {
        tokens.push(cjkRun[index])
        if (index + 1 < cjkRun.length) tokens.push(cjkRun.slice(index, index + 2))
      }
    }
    cjkRun = ''
  }
  let latin = ''
  const flushLatin = () => {
    if (latin.length > 0) tokens.push(latin)
    latin = ''
  }
  for (const char of value) {
    if (CJK.test(char)) {
      flushLatin()
      cjkRun += char
      continue
    }
    if (/[a-z0-9]/.test(char)) {
      flush()
      latin += char
      continue
    }
    flush()
    flushLatin()
  }
  flush()
  flushLatin()
  return tokens.filter(token => token.length > 0)
}

/** One indexed page. */
function toDocument(page, documentId, materialId, materialName) {
  const text = String(page.text || '')
  const terms = tokenize(`${page.title ? `${page.title}\n` : ''}${text}`)
  const frequency = new Map()
  for (const term of terms) frequency.set(term, (frequency.get(term) || 0) + 1)
  return {
    id: documentId,
    materialId,
    materialName,
    page: page.number,
    title: page.title,
    text,
    length: terms.length,
    frequency,
  }
}

/**
 * Build a searchable index.
 * @param materials - notebook materials, each with `id`, `name`, `pages[]`.
 * @returns `{ search(query, limit), documents }`.
 */
export function buildIndex(materials) {
  const documents = []
  const postings = new Map()
  const documentFrequency = new Map()
  let totalLength = 0
  for (const material of materials || []) {
    for (const page of material.pages || []) {
      const document = toDocument(page, `${material.id}:${page.number}`, material.id, material.name)
      const position = documents.length
      documents.push(document)
      totalLength += document.length
      for (const term of document.frequency.keys()) {
        let list = postings.get(term)
        if (!list) {
          list = []
          postings.set(term, list)
        }
        list.push(position)
        documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1)
      }
    }
  }
  const averageLength = documents.length > 0 ? totalLength / documents.length : 0
  const k1 = 1.4
  const b = 0.72

  /**
   * Rank pages for one query.
   * @param query - free text.
   * @param limit - maximum pages returned.
   * @returns `{ materialId, materialName, page, title, score, excerpt }[]`.
   */
  function search(query, limit = 8) {
    const terms = [...new Set(tokenize(query))].filter(term => postings.has(term))
    if (terms.length === 0) return []
    const scores = new Map()
    for (const term of terms) {
      const list = postings.get(term) || []
      const idf = Math.log(1 + (documents.length - list.length + 0.5) / (list.length + 0.5))
      const weight = term.length >= 2 ? 1.35 : 1
      for (const position of list) {
        const document = documents[position]
        const tf = document.frequency.get(term) || 0
        const denominator = tf + k1 * (1 - b + (b * document.length) / (averageLength || 1))
        scores.set(position, (scores.get(position) || 0) + weight * idf * ((tf * (k1 + 1)) / (denominator || 1)))
      }
    }
    const ranked = [...scores.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, Math.max(1, Math.min(40, limit)))
      .map(([position, score]) => {
        const document = documents[position]
        return {
          materialId: document.materialId,
          materialName: document.materialName,
          page: document.page,
          // Omit an absent title entirely: a tool output must be lossless JSON,
          // and an undefined property fails that check.
          ...(document.title === undefined ? {} : { title: document.title }),
          score: Number(score.toFixed(3)),
          excerpt: excerptOf(document.text, terms),
        }
      })
    return ranked
  }

  return { documents, search, size: documents.length }
}

/** Pick the densest window of `text` around the most query terms. */
export function excerptOf(text, terms, length = 240) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  if (value.length <= length) return value
  let best = 0
  let bestHits = -1
  const window = 60
  for (let start = 0; start < value.length; start += window) {
    const slice = value.slice(start, start + length)
    let hits = 0
    for (const term of terms) if (slice.includes(term)) hits++
    if (hits > bestHits) {
      bestHits = hits
      best = start
    }
  }
  const slice = value.slice(best, best + length)
  return `${best > 0 ? '…' : ''}${slice}${best + length < value.length ? '…' : ''}`
}