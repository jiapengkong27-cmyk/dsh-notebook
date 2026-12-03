/**
 * dsh-notebook — material text extraction with page identity.
 *
 * Everything the notebook later remembers comes from here: one string per
 * original page (or one string per document when the format has no pages),
 * so a citation can always name the page the user actually uploaded.
 *
 * Supported: PDF (text layer, ToUnicode-aware), DOCX (Word page breaks, else
 * a size estimate), TXT/MD (form feed or size estimate), HTML, CSV and XLSX
 * (one page per sheet).
 */
import { inflateRawSync, inflateSync } from 'node:zlib'

/** Characters that make up one estimated page for formats without page marks. */
export const CHARS_PER_PAGE = 1600

/** Raised for a file the extractor cannot read at all. */
export class ExtractError extends Error {
  constructor(message, code = 'extract-failed') {
    super(message)
    this.name = 'ExtractError'
    this.code = code
  }
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

const PDF_WS = new Uint8Array(256)
for (const code of [0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]) PDF_WS[code] = 1
const PDF_DELIM = new Uint8Array(256)
for (const code of [0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]) PDF_DELIM[code] = 1

class Ref {
  constructor(num) {
    this.num = num
  }
}

function isRef(value) {
  return value instanceof Ref
}

/** A stream object: its dictionary plus the decoded bytes. */
class PdfStream {
  constructor(dict, bytes) {
    this.dict = dict
    this.bytes = bytes
  }
}

function asDict(value) {
  return value && typeof value === 'object' && !(value instanceof PdfStream) && !Array.isArray(value) && !(value instanceof Ref)
    ? value
    : undefined
}

function num(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function nameOf(value) {
  return typeof value === 'string' ? value : undefined
}

/** Parse a PDF file's objects and build a tokenizer over the raw bytes. */
class PdfParser {
  constructor(bytes) {
    this.bytes = bytes
    this.text = Buffer.from(bytes).toString('latin1')
    this.objects = new Map()
  }

  /** Load every object body found by scanning the file (tolerates broken xref). */
  load() {
    const re = /(\d+)\s+(\d+)\s+obj\b/g
    let match
    while ((match = re.exec(this.text)) !== null) {
      const objectNumber = Number(match[1])
      const valueStart = match.index + match[0].length
      const object = this.tryParseObject(objectNumber, valueStart)
      if (object !== undefined) this.objects.set(objectNumber, object)
    }
    this.expandObjectStreams()
    return this
  }

  tryParseObject(objectNumber, start) {
    try {
      const reader = new PdfReader(this.bytes, start)
      let value = reader.parseValue()
      const after = reader.pos
      const tail = Buffer.from(this.bytes.subarray(after, after + 24)).toString('latin1')
      if (/^\s*stream\r?\n|^\s*stream\r|^\s*stream\n/.test(tail)) {
        const streamStart = after + tail.indexOf('stream') + 'stream'.length
        const streamBytes = this.readStreamBytes(streamStart, asDict(value))
        value = new PdfStream(asDict(value) ?? {}, streamBytes)
      }
      this.objects.set(objectNumber, value)
      return value
    } catch {
      return undefined
    }
  }

  /** Read stream bytes honoring /Length and falling back to the endstream marker. */
  readStreamBytes(streamStart, dict) {
    let start = streamStart
    while (start < this.bytes.length && (this.bytes[start] === 0x0d || this.bytes[start] === 0x0a)) start++
    const declared = num(dict?.Length, -1)
    if (declared >= 0 && start + declared <= this.bytes.length) return this.bytes.subarray(start, start + declared)
    const end = this.text.indexOf('endstream', start)
    if (end < 0) return this.bytes.subarray(start)
    let finish = end
    if (this.bytes[finish - 1] === 0x0a) finish--
    if (this.bytes[finish - 1] === 0x0d) finish--
    return this.bytes.subarray(start, Math.max(start, finish))
  }

  /** Object streams hold packed objects; expose each as if it were top level. */
  expandObjectStreams() {
    for (const value of [...this.objects.values()]) {
      if (!(value instanceof PdfStream) || nameOf(value.dict?.Type) !== 'ObjStm') continue
      try {
        const decoded = this.decodeStream(value)
        const reader = new PdfReader(decoded, 0)
        const count = num(this.resolve(reader.parseValue()), 0)
        const first = num(this.resolve(reader.parseValue()), 0)
        const pairs = []
        for (let index = 0; index < count; index++) {
          const objectNumber = num(this.resolve(reader.parseValue()), -1)
          const offset = num(this.resolve(reader.parseValue()), -1)
          pairs.push([objectNumber, offset])
        }
        for (const [objectNumber, offset] of pairs) {
          if (objectNumber < 0 || offset < 0 || this.objects.has(objectNumber)) continue
          try {
            const inner = new PdfReader(decoded, first + offset)
            this.objects.set(objectNumber, inner.parseValue())
          } catch {
            /* An unreadable packed object only costs that object. */
          }
        }
      } catch {
        /* Ignore a corrupt object stream. */
      }
    }
  }

  resolve(value, depth = 0) {
    if (depth > 32 || !(value instanceof Ref)) return value
    return this.resolve(this.objects.get(value.num), depth + 1)
  }

  decodeStream(stream, depth = 0) {
    const filterValue = this.resolve(stream.dict?.Filter)
    const filters = filterValue === undefined ? [] : Array.isArray(filterValue) ? filterValue : [filterValue]
    let bytes = Buffer.from(stream.bytes)
    for (const entry of filters) {
      const filter = nameOf(this.resolve(entry))
      if (filter === 'FlateDecode' || filter === 'Fl') {
        bytes = inflate(bytes)
      } else if (filter === 'ASCIIHexDecode') {
        bytes = asciiHex(bytes)
      } else if (filter === 'ASCII85Decode') {
        bytes = ascii85(bytes)
      } else if (filter === 'LZWDecode') {
        bytes = lzw(bytes)
      } else {
        throw new ExtractError(`不支持的 PDF 流压缩方式：${filter || '未知'}`, 'pdf-filter')
      }
    }
    return bytes
  }

  /** Ordered leaf pages of the document tree, with inherited resources. */
  pages() {
    const catalog = this.findCatalog()
    const root = catalog ? this.resolve(catalog.Pages) : undefined
    const output = []
    const walked = new Set()
    const walk = (nodeValue, inherited, depth) => {
      const node = asDict(this.resolve(nodeValue))
      if (!node || depth > 64) return
      const key = nodeValue instanceof Ref ? nodeValue.num : undefined
      if (key !== undefined) {
        if (walked.has(key)) return
        walked.add(key)
      }
      const resources = node.Resources !== undefined ? this.resolve(node.Resources) : inherited
      const kids = this.resolve(node.Kids)
      if (Array.isArray(kids) && nameOf(this.resolve(node.Type)) !== 'Page') {
        for (const kid of kids) walk(kid, resources, depth + 1)
        return
      }
      output.push({ dict: node, resources: asDict(resources) })
    }
    if (root !== undefined) walk(root, undefined, 0)
    if (output.length === 0) {
      for (const [objectNumber, value] of this.objects) {
        const dict = asDict(value)
        if (dict && nameOf(this.resolve(dict.Type)) === 'Page') {
          output.push({ dict, resources: asDict(this.resolve(dict.Resources)) })
        }
        void objectNumber
      }
    }
    return output
  }

  findCatalog() {
    for (const value of this.objects.values()) {
      const dict = asDict(value)
      if (dict && nameOf(this.resolve(dict.Type)) === 'Catalog') return dict
    }
    return undefined
  }

  /** Concatenated content bytes of one page, already decoded. */
  pageContent(page) {
    const contents = this.resolve(page.dict.Contents)
    const parts = Array.isArray(contents) ? contents : contents === undefined ? [] : [contents]
    const chunks = []
    for (const part of parts) {
      const stream = this.resolve(part)
      if (stream instanceof PdfStream) chunks.push(this.decodeStream(stream))
    }
    return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
  }
}

/** Tokenizer/parser for PDF object syntax, also used for content streams. */
class PdfReader {
  constructor(bytes, pos = 0) {
    this.bytes = bytes
    this.pos = pos
  }

  skipSpace() {
    while (this.pos < this.bytes.length) {
      const code = this.bytes[this.pos]
      if (PDF_WS[code]) {
        this.pos++
        continue
      }
      if (code === 0x25) {
        while (this.pos < this.bytes.length && this.bytes[this.pos] !== 0x0a && this.bytes[this.pos] !== 0x0d) this.pos++
        continue
      }
      break
    }
  }

  parseValue() {
    this.skipSpace()
    if (this.pos >= this.bytes.length) throw new ExtractError('PDF 数据提前结束', 'pdf-eof')
    const code = this.bytes[this.pos]
    if (code === 0x2f) return this.parseName()
    if (code === 0x28) return this.parseLiteralString()
    if (code === 0x3c) {
      if (this.bytes[this.pos + 1] === 0x3c) return this.parseDict()
      return this.parseHexString()
    }
    if (code === 0x5b) return this.parseArray()
    if (code === 0x5d || code === 0x3e || code === 0x7d || code === 0x29) {
      this.pos++
      return undefined
    }
    if (code === 0x7b) {
      this.pos++
      return undefined
    }
    return this.parseKeywordOrNumber()
  }

  parseName() {
    this.pos++
    let name = ''
    while (this.pos < this.bytes.length) {
      const code = this.bytes[this.pos]
      if (PDF_WS[code] || PDF_DELIM[code]) break
      if (code === 0x23 && this.pos + 2 < this.bytes.length) {
        const hex = Buffer.from(this.bytes.subarray(this.pos + 1, this.pos + 3)).toString('latin1')
        const value = Number.parseInt(hex, 16)
        if (Number.isFinite(value)) {
          name += String.fromCharCode(value)
          this.pos += 3
          continue
        }
      }
      name += String.fromCharCode(code)
      this.pos++
    }
    return name
  }

  parseLiteralString() {
    this.pos++
    const out = []
    let depth = 1
    while (this.pos < this.bytes.length) {
      const code = this.bytes[this.pos++]
      if (code === 0x5c) {
        const next = this.bytes[this.pos++]
        if (next === undefined) break
        if (next === 0x6e) out.push(0x0a)
        else if (next === 0x72) out.push(0x0d)
        else if (next === 0x74) out.push(0x09)
        else if (next === 0x62) out.push(0x08)
        else if (next === 0x66) out.push(0x0c)
        else if (next === 0x0d) {
          if (this.bytes[this.pos] === 0x0a) this.pos++
        } else if (next === 0x0a) { /* line continuation */ }
        else if (next >= 0x30 && next <= 0x37) {
          let octal = next - 0x30
          for (let index = 0; index < 2; index++) {
            const digit = this.bytes[this.pos]
            if (digit < 0x30 || digit > 0x37) break
            octal = octal * 8 + (digit - 0x30)
            this.pos++
          }
          out.push(octal & 0xff)
        } else out.push(next)
        continue
      }
      if (code === 0x28) {
        depth++
        out.push(code)
        continue
      }
      if (code === 0x29) {
        depth--
        if (depth === 0) break
        out.push(code)
        continue
      }
      out.push(code)
    }
    return Buffer.from(out)
  }

  parseHexString() {
    this.pos++
    const digits = []
    while (this.pos < this.bytes.length) {
      const code = this.bytes[this.pos++]
      if (code === 0x3e) break
      const char = String.fromCharCode(code)
      if (/[0-9a-fA-F]/.test(char)) digits.push(char)
    }
    if (digits.length % 2 === 1) digits.push('0')
    return Buffer.from(digits.join(''), 'hex')
  }

  parseDict() {
    this.pos += 2
    const dict = {}
    for (;;) {
      this.skipSpace()
      if (this.pos >= this.bytes.length) break
      if (this.bytes[this.pos] === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        this.pos += 2
        break
      }
      const key = this.parseValue()
      if (typeof key !== 'string') continue
      dict[key] = this.parseValue()
    }
    return dict
  }

  parseArray() {
    this.pos++
    const list = []
    for (;;) {
      this.skipSpace()
      if (this.pos >= this.bytes.length) break
      if (this.bytes[this.pos] === 0x5d) {
        this.pos++
        break
      }
      const before = this.pos
      list.push(this.parseValue())
      if (this.pos === before) this.pos++
    }
    return list
  }

  parseKeywordOrNumber() {
    let raw = ''
    while (this.pos < this.bytes.length) {
      const code = this.bytes[this.pos]
      if (PDF_WS[code] || PDF_DELIM[code]) break
      raw += String.fromCharCode(code)
      this.pos++
    }
    if (raw === '') {
      this.pos++
      return undefined
    }
    if (raw === 'true') return true
    if (raw === 'false') return false
    if (raw === 'null') return null
    // Indirect reference: "<num> <gen> R". It must be recognised before the
    // plain number case, otherwise the object number is returned alone.
    if (/^\d+$/.test(raw)) {
      const saved = this.pos
      this.skipSpace()
      let gen = ''
      while (this.pos < this.bytes.length) {
        const code = this.bytes[this.pos]
        if (code < 0x30 || code > 0x39) break
        gen += String.fromCharCode(code)
        this.pos++
      }
      this.skipSpace()
      if (gen !== '' && this.pos < this.bytes.length && this.bytes[this.pos] === 0x52) {
        const after = this.bytes[this.pos + 1]
        if (after === undefined || PDF_WS[after] || PDF_DELIM[after]) {
          this.pos++
          return new Ref(Number(raw))
        }
      }
      this.pos = saved
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(raw)) return Number(raw)
    return { keyword: raw }
  }
}

function inflate(bytes) {
  try {
    return inflateSync(bytes)
  } catch {
    try {
      return inflateSync(bytes, { finishFlush: 2 })
    } catch {
      try {
        return inflateRawSync(bytes)
      } catch {
        throw new ExtractError('PDF 数据流无法解压', 'pdf-deflate')
      }
    }
  }
}

function asciiHex(bytes) {
  const text = Buffer.from(bytes).toString('latin1')
  const cleaned = text.replace(/[^0-9a-fA-F]/g, '')
  return Buffer.from(cleaned.length % 2 === 0 ? cleaned : `${cleaned}0`, 'hex')
}

function ascii85(bytes) {
  const text = Buffer.from(bytes).toString('latin1').replace(/\s+/g, '')
  if (text.startsWith('<~')) {
    const body = text.slice(2)
    const end = body.indexOf('~>')
    return decodeAscii85(body.slice(0, end < 0 ? undefined : end))
  }
  return decodeAscii85(text)
}

function decodeAscii85(body) {
  let accumulator = 0
  let count = 0
  const out = []
  for (const char of body) {
    if (char === 'z' && count === 0) {
      out.push(0, 0, 0, 0)
      continue
    }
    const value = char.charCodeAt(0) - 33
    if (value < 0 || value > 84) continue
    accumulator = accumulator * 85 + value
    count++
    if (count === 5) {
      out.push((accumulator >> 24) & 0xff, (accumulator >> 16) & 0xff, (accumulator >> 8) & 0xff, accumulator & 0xff)
      accumulator = 0
      count = 0
    }
  }
  if (count > 0) {
    for (let index = count; index < 5; index++) accumulator = accumulator * 85 + 84
    const chunk = [(accumulator >> 24) & 0xff, (accumulator >> 16) & 0xff, (accumulator >> 8) & 0xff, accumulator & 0xff]
    out.push(...chunk.slice(0, count - 1))
  }
  return Buffer.from(out)
}

function lzw(bytes) {
  const out = []
  let dictionary = []
  let codeLength = 9
  let previous = null
  const reset = () => {
    dictionary = []
    for (let index = 0; index < 256; index++) dictionary.push([index])
    dictionary.push(null, null)
    codeLength = 9
    previous = null
  }
  reset()
  let bitBuffer = 0
  let bitCount = 0
  for (const byte of bytes) {
    bitBuffer = (bitBuffer << 8) | byte
    bitCount += 8
    while (bitCount >= codeLength) {
      const code = (bitBuffer >> (bitCount - codeLength)) & ((1 << codeLength) - 1)
      bitCount -= codeLength
      if (code === 256) {
        reset()
        continue
      }
      if (code === 257) return Buffer.from(out)
      let entry
      if (code < dictionary.length && dictionary[code]) entry = dictionary[code]
      else if (previous) entry = [...previous, previous[0]]
      else return Buffer.from(out)
      out.push(...entry)
      if (previous) dictionary.push([...previous, entry[0]])
      previous = entry
      if (dictionary.length + 1 >= (1 << codeLength) && codeLength < 12) codeLength++
    }
  }
  return Buffer.from(out)
}

/* ---------------- PDF fonts and text ---------------- */

/** Glyph names commonly used by simple font /Differences arrays. */
const GLYPH_NAMES = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'",
  parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@',
  bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`',
  braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', quoteleft: '\u2018', quoteright: '\u2019',
  quotedblleft: '\u201c', quotedblright: '\u201d', endash: '\u2013', emdash: '\u2014', bullet: '\u2022',
  ellipsis: '\u2026', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', degree: '\u00b0', copyright: '\u00a9',
  registered: '\u00ae', trademark: '\u2122', nbspace: ' ', periodcentered: '\u00b7', middot: '\u00b7',
  plusminus: '\u00b1', multiply: '\u00d7', divide: '\u00f7', section: '\u00a7', paragraph: '\u00b6',
  dagger: '\u2020', daggerdbl: '\u2021', perthousand: '\u2030', guillemotleft: '\u00ab', guillemotright: '\u00bb',
  minus: '\u2212', notequal: '\u2260', lessequal: '\u2264', greaterequal: '\u2265', infinity: '\u221e',
}

function glyphToText(name) {
  if (name === undefined) return ''
  if (GLYPH_NAMES[name] !== undefined) return GLYPH_NAMES[name]
  if (/^[A-Za-z]$/.test(name)) return name
  const uni = /^uni([0-9A-Fa-f]{4})$/.exec(name)
  if (uni) return String.fromCharCode(Number.parseInt(uni[1], 16))
  const u = /^u([0-9A-Fa-f]{4,6})$/.exec(name)
  if (u) {
    const code = Number.parseInt(u[1], 16)
    return code <= 0x10ffff ? String.fromCodePoint(code) : ''
  }
  return ''
}

/** Decode a ToUnicode CMap into a code → UTF-16 string table. */
function parseToUnicode(bytes) {
  const text = Buffer.from(bytes).toString('latin1')
  const map = new Map()
  let codeBytes = 1
  const space = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(text)
  if (space) codeBytes = Math.max(1, Math.floor(space[1].length / 2))

  const bfchar = /beginbfchar([\s\S]*?)endbfchar/g
  let block
  while ((block = bfchar.exec(text)) !== null) {
    const pair = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g
    let entry
    while ((entry = pair.exec(block[1])) !== null) {
      const code = Number.parseInt(entry[1], 16)
      const hex = entry[2]
      let out = ''
      for (let index = 0; index + 4 <= hex.length; index += 4) out += String.fromCharCode(Number.parseInt(hex.slice(index, index + 4), 16))
      map.set(code, out)
    }
  }

  const bfrange = /beginbfrange([\s\S]*?)endbfrange/g
  while ((block = bfrange.exec(text)) !== null) {
    const rule = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g
    let entry
    while ((entry = rule.exec(block[1])) !== null) {
      const from = Number.parseInt(entry[1], 16)
      const to = Number.parseInt(entry[2], 16)
      if (entry[3] !== undefined) {
        const base = entry[3]
        for (let code = from; code <= to && code - from < 65536; code++) {
          let out = ''
          for (let index = 0; index + 4 <= base.length; index += 4) out += String.fromCharCode(Number.parseInt(base.slice(index, index + 4), 16))
          const last = out.length > 0 ? out.charCodeAt(out.length - 1) + (code - from) : 0
          map.set(code, out.length > 0 ? out.slice(0, -1) + String.fromCharCode(last & 0xffff) : '')
        }
        continue
      }
      if (entry[4] !== undefined) {
        const values = [...entry[4].matchAll(/<([0-9a-fA-F]+)>/g)].map(item => item[1])
        for (let index = 0; index < values.length && from + index <= to; index++) {
          const hex = values[index]
          let out = ''
          for (let offset = 0; offset + 4 <= hex.length; offset += 4) out += String.fromCharCode(Number.parseInt(hex.slice(offset, offset + 4), 16))
          map.set(from + index, out)
        }
      }
    }
  }
  return { map, codeBytes }
}

/**
 * Map a predefined CJK CMap name to a TextDecoder encoding.
 * These fonts carry no ToUnicode map, so the CID codes are byte sequences in
 * the CMap's own encoding (GBK, Big5, Shift-JIS, …) and must be decoded with it.
 * @param name - CMap or base-encoding name from the font dictionary.
 * @returns A TextDecoder label, or undefined when the name is not a known CJK CMap.
 */
function cjkEncodingFor(name) {
  if (typeof name !== 'string' || name.length === 0) return undefined
  if (/GBK2K|GB18030/i.test(name)) return 'gb18030'
  if (/GBK|GB-EUC|GBpc|GBT-EUC|GBKp-EUC/i.test(name)) return 'gbk'
  if (/^(UniGB|UniCNS|UniJIS|UniKS|UniJISX|UniGB-UTF16|UniCNS-UTF16|UniJIS-UTF16|UniKS-UTF16)/i.test(name)) return 'utf-16be'
  if (/^(B5|ETen|HKscs|B5pc|ETen-B5|HKdla|HKdlb|HKgccs|HKm314|HKm471)/i.test(name)) return 'big5'
  if (/RKSJ|^90ms|^90pv|^83pv|^Add|^Ext-RKSJ/i.test(name)) return 'shift_jis'
  if (/^KSC|UHC|KSCms|KSCpc/i.test(name)) return 'euc-kr'
  return undefined
}

/** One font's decoding strategy for show-string bytes. */
class PdfFont {
  constructor(parser, dict) {
    this.parser = parser
    this.dict = dict || {}
    this.twoByte = false
    this.toUnicode = undefined
    this.differences = new Map()
    this.baseEncoding = undefined
    this.cjkEncoding = undefined
    this.load()
  }

  load() {
    const parser = this.parser
    const subtype = nameOf(parser.resolve(this.dict.Subtype))
    const encoding = parser.resolve(this.dict.Encoding)
    if (subtype === 'Type0') this.twoByte = true
    if (typeof encoding === 'string') {
      this.baseEncoding = encoding
      this.cjkEncoding = cjkEncodingFor(encoding)
    } else if (encoding instanceof PdfStream) {
      // A custom CMap stream: it either names a predefined CMap it extends
      // (usecmap) or declares its own identity-like mapping.
      try {
        const text = parser.decodeStream(encoding).toString('latin1')
        const cmapName = /\/CMapName\s*\/([A-Za-z0-9._-]+)/.exec(text)?.[1]
        const usecmap = /\/([A-Za-z0-9._-]+)\s+usecmap/.exec(text)?.[1]
        this.cjkEncoding = cjkEncodingFor(cmapName) || cjkEncodingFor(usecmap)
      } catch {
        /* An unreadable CMap leaves the fallback strategy. */
      }
    } else {
      const encodingDict = asDict(encoding)
      if (encodingDict) {
        this.baseEncoding = nameOf(parser.resolve(encodingDict.BaseEncoding))
        this.cjkEncoding = cjkEncodingFor(this.baseEncoding)
        const differences = parser.resolve(encodingDict.Differences)
        if (Array.isArray(differences)) {
          let code = 0
          for (const item of differences) {
            const resolved = parser.resolve(item)
            if (typeof resolved === 'number') code = resolved
            else if (typeof resolved === 'string') {
              this.differences.set(code, glyphToText(resolved))
              code++
            }
          }
        }
      }
    }
    const toUnicode = parser.resolve(this.dict.ToUnicode)
    if (toUnicode instanceof PdfStream) {
      try {
        const parsed = parseToUnicode(parser.decodeStream(toUnicode))
        this.toUnicode = parsed.map.size > 0 ? parsed.map : undefined
        if (parsed.codeBytes === 2) this.twoByte = true
      } catch {
        this.toUnicode = undefined
      }
    }
  }

  /** Decode one show-string into text. */
  decode(bytes) {
    if (bytes.length === 0) return ''
    // A CJK CMap without ToUnicode: the bytes are already text in that encoding,
    // so decode the whole run instead of treating each code as a Unicode value.
    if (!this.toUnicode && this.cjkEncoding) {
      try {
        return new TextDecoder(this.cjkEncoding).decode(bytes)
      } catch {
        /* Fall through to the per-code strategies. */
      }
    }
    let out = ''
    if (this.twoByte) {
      for (let index = 0; index + 1 < bytes.length; index += 2) {
        const code = (bytes[index] << 8) | bytes[index + 1]
        out += this.lookup(code)
      }
      if (bytes.length % 2 === 1) out += this.lookup(bytes[bytes.length - 1])
      return out
    }
    for (const byte of bytes) out += this.lookup(byte)
    return out
  }

  lookup(code) {
    if (this.toUnicode) {
      const mapped = this.toUnicode.get(code)
      if (mapped !== undefined) return mapped
      if (this.twoByte) {
        const single = this.toUnicode.get(code & 0xff)
        if (single !== undefined) return single
        return ''
      }
    }
    if (this.differences.has(code)) return this.differences.get(code)
    // A two-byte code with no mapping is a CID, not a Unicode value: emitting it
    // as a character would turn the whole page into mojibake.
    if (this.twoByte) return ''
    if (this.baseEncoding === 'WinAnsiEncoding') return decodeWinAnsi(code)
    if (this.baseEncoding === 'MacRomanEncoding') return decodeMacRoman(code)
    return decodeStandard(code)
  }
}

/** CP1252-ish table for WinAnsi above 0x7f. */
const WIN_ANSI_HIGH = {
  0x80: '\u20ac', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e', 0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021',
  0x88: '\u02c6', 0x89: '\u2030', 0x8a: '\u0160', 0x8b: '\u2039', 0x8c: '\u0152', 0x8e: '\u017d', 0x91: '\u2018',
  0x92: '\u2019', 0x93: '\u201c', 0x94: '\u201d', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc',
  0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a', 0x9c: '\u0153', 0x9e: '\u017e', 0x9f: '\u0178',
}

function decodeWinAnsi(code) {
  if (code < 0x80) return String.fromCharCode(code)
  return WIN_ANSI_HIGH[code] ?? String.fromCharCode(code)
}

function decodeStandard(code) {
  if (code < 0x80) return String.fromCharCode(code)
  return WIN_ANSI_HIGH[code] ?? String.fromCharCode(code)
}

function decodeMacRoman(code) {
  if (code < 0x80) return String.fromCharCode(code)
  try {
    return new TextDecoder('macintosh').decode(Uint8Array.of(code))
  } catch {
    return String.fromCharCode(code)
  }
}

/** Approximate width class used only to decide whether two runs touch. */
function likelySpace(previous, next) {
  if (!previous || !next) return false
  const last = previous[previous.length - 1]
  const first = next[0]
  if (!last || !first) return false
  if (/[\u3000-\u9fff\uff00-\uffef]/.test(last) || /[\u3000-\u9fff\uff00-\uffef]/.test(first)) return false
  return /[A-Za-z0-9.,;:!?)\]]/.test(last) && /[A-Za-z0-9(["]/.test(first)
}

/**
 * Extract the text of one page from its content stream.
 * @param parser - loaded PDF parser.
 * @param page - page entry from {@link PdfParser.pages}.
 * @returns page text with line breaks preserved.
 */
function extractPageText(parser, page) {
  const content = parser.pageContent(page)
  const reader = new PdfReader(content, 0)
  const resources = page.resources || asDict(parser.resolve(page.dict.Resources)) || {}
  const fontDict = asDict(parser.resolve(resources.Font)) || {}
  const fontCache = new Map()
  const fontFor = (name) => {
    if (!name) return undefined
    if (fontCache.has(name)) return fontCache.get(name)
    const value = parser.resolve(fontDict[name])
    const dict = asDict(value)
    const font = dict ? new PdfFont(parser, dict) : undefined
    fontCache.set(name, font)
    return font
  }

  const lines = []
  let current = ''
  let lastY
  let lastX
  let lastEndX
  let currentFont
  let lastSize = 0
  let operationCount = 0
  const stack = []
  const newline = () => {
    if (current.trim()) lines.push(current)
    current = ''
    lastEndX = undefined
  }

  while (reader.pos < content.length) {
    reader.skipSpace()
    if (reader.pos >= content.length) break
    const before = reader.pos
    let value
    try {
      value = reader.parseValue()
    } catch {
      break
    }
    if (reader.pos === before) {
      reader.pos++
      continue
    }
    if (!(value && typeof value === 'object' && !Array.isArray(value) && 'keyword' in value)) {
      stack.push(value)
      if (stack.length > 64) stack.shift()
      continue
    }
    const operator = value.keyword
    operationCount++
    const args = stack.splice(0, stack.length)
    try {
      if (operator === 'BT') {
        lastY = undefined
        lastX = undefined
        lastEndX = undefined
      } else if (operator === 'Tf') {
        const size = args[args.length - 1]
        if (typeof size === 'number') lastSize = size
        currentFont = fontFor(nameOf(args[0]))
      } else if (operator === 'Tm') {
        const x = args[args.length - 2]
        const y = args[args.length - 1]
        if (typeof y === 'number' && typeof x === 'number') {
          if (lastY !== undefined && Math.abs(y - lastY) > Math.max(2, lastSize * 0.5)) newline()
          else if (lastX !== undefined && x < lastX - 1 && lastY !== undefined && Math.abs(y - lastY) <= Math.max(2, lastSize * 0.5)) {
            if (!/\s$/.test(current)) current += ' '
          }
          lastX = x
          lastY = y
        }
      } else if (operator === 'Td' || operator === 'TD') {
        const tx = typeof args[0] === 'number' ? args[0] : 0
        const ty = typeof args[1] === 'number' ? args[1] : 0
        if (Math.abs(ty) > Math.max(1, lastSize * 0.4)) newline()
        else if (ty === 0 && tx > 0) {
          if (current && !/\s$/.test(current) && lastEndX !== undefined) current += ' '
        }
        if (lastX !== undefined) lastX += tx
        if (lastY !== undefined) lastY += ty
      } else if (operator === 'T*' || operator === "'" || operator === '"') {
        newline()
        const textValue = operator === 'T*' ? undefined : args[args.length - 1]
        if (textValue instanceof Uint8Array) current += currentFont ? currentFont.decode(textValue) : Buffer.from(textValue).toString('latin1')
      } else if (operator === 'Tj') {
        const textValue = args[args.length - 1]
        if (textValue instanceof Uint8Array) {
          const text = currentFont ? currentFont.decode(textValue) : Buffer.from(textValue).toString('latin1')
          if (text && current && !/\s$/.test(current) && likelySpace(current, text)) current += ' '
          current += text
          lastEndX = lastX
        }
      } else if (operator === 'TJ') {
        const list = args[args.length - 1]
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item instanceof Uint8Array) {
              const text = currentFont ? currentFont.decode(item) : Buffer.from(item).toString('latin1')
              if (text && current && !/\s$/.test(current) && likelySpace(current, text)) current += ' '
              current += text
            } else if (typeof item === 'number' && item < -80 && current && !/\s$/.test(current)) {
              current += ' '
            }
          }
          lastEndX = lastX
        }
      } else if (operator === 'ET') {
        // Keep the run; a following BT usually starts a new line.
      }
    } catch {
      /* One broken operator must not lose the rest of the page. */
    }
  }
  newline()
  void operationCount
  return lines
    .join('\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim()
}

/**
 * Extract a PDF as one string per page.
 * @param bytes - complete PDF file bytes.
 * @returns per-page trimmed text; an empty string means that page had no text layer.
 */
export function extractPdfPages(bytes) {
  if (bytes.length < 8 || Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw new ExtractError('这个文件不是有效的 PDF', 'pdf-invalid')
  }
  const parser = new PdfParser(bytes).load()
  if (parser.text.includes('/Encrypt')) {
    const encrypt = [...parser.objects.values()].find(value => asDict(value)?.Filter !== undefined || false)
    void encrypt
  }
  const pages = parser.pages()
  if (pages.length === 0) throw new ExtractError('PDF 里找不到页面', 'pdf-empty')
  const result = []
  for (const page of pages) {
    try {
      result.push(extractPageText(parser, page))
    } catch {
      result.push('')
    }
  }
  return result
}

/* ------------------------------------------------------------------ */
/* ZIP (DOCX / XLSX)                                                   */
/* ------------------------------------------------------------------ */

/** Minimal ZIP reader: names plus stored or deflated entry bytes. */
function readZip(bytes) {
  const buffer = Buffer.from(bytes)
  const entries = new Map()
  let offset = 0
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8)
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const nameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8')
    const dataStart = offset + 30 + nameLength + extraLength
    let data = buffer.subarray(dataStart, dataStart + compressedSize)
    offset = dataStart + compressedSize
    if (compressedSize === 0 && name.endsWith('/')) continue
    try {
      if (method === 8) data = inflateRawSync(data)
      else if (method !== 0) continue
    } catch {
      continue
    }
    entries.set(name, data)
  }
  return entries
}

function xmlText(value) {
  return String(value || '')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:cr\b[^>]*\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

/** Split every paragraph, preserving explicit Word page breaks. */
function extractDocxPages(bytes) {
  const zip = readZip(bytes)
  const document = zip.get('word/document.xml')
  if (!document) throw new ExtractError('DOCX 里找不到正文', 'docx-invalid')
  const xml = Buffer.from(document).toString('utf8')
  const pages = []
  let page = []
  const flush = () => {
    pages.push(page.join('\n').trim())
    page = []
  }
  const paragraphs = xml.split(/<\/w:p>/)
  for (const paragraph of paragraphs) {
    const text = xmlText(paragraph)
    if (/<w:br[^>]*w:type="page"/.test(paragraph) || /<w:pageBreakBefore\b/.test(paragraph)) flush()
    if (!text.trim()) continue
    page.push(text.replace(/\s+$/g, ''))
    if (/<w:br[^>]*w:type="page"/.test(paragraph)) flush()
  }
  if (page.length > 0) flush()
  const compact = pages.filter((item, index) => item.length > 0 || index === 0)
  return compact.length > 0 ? compact : ['']
}

function extractXlsxSheets(bytes) {
  const zip = readZip(bytes)
  const shared = []
  const sharedBytes = zip.get('xl/sharedStrings.xml')
  if (sharedBytes) {
    const xml = Buffer.from(sharedBytes).toString('utf8')
    for (const item of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(xmlText(item[1]))
  }
  const workbook = Buffer.from(zip.get('xl/workbook.xml') || '').toString('utf8')
  const names = [...workbook.matchAll(/<sheet\b[^>]*name="([^"]+)"/g)].map(item => item[1].replace(/&amp;/g, '&'))
  const sheetFiles = [...zip.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort((left, right) => {
    const leftIndex = Number(/(\d+)\.xml$/.exec(left)?.[1] || 0)
    const rightIndex = Number(/(\d+)\.xml$/.exec(right)?.[1] || 0)
    return leftIndex - rightIndex
  })
  return sheetFiles.map((file, index) => {
    const xml = Buffer.from(zip.get(file)).toString('utf8')
    const rows = []
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = []
      for (const cell of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const type = /t="([^"]+)"/.exec(cell[1])?.[1]
        const raw = /<v>([\s\S]*?)<\/v>/.exec(cell[2])?.[1]
        const inline = /<is>([\s\S]*?)<\/is>/.exec(cell[2])?.[1]
        if (type === 's' && raw !== undefined) cells.push(shared[Number(raw)] ?? '')
        else if (inline !== undefined) cells.push(xmlText(inline))
        else if (raw !== undefined) cells.push(xmlText(raw))
      }
      if (cells.some(cell => cell.trim())) rows.push(cells.join('\t'))
    }
    return { name: names[index] || `Sheet${index + 1}`, text: rows.join('\n') }
  })
}

/* ------------------------------------------------------------------ */
/* Plain text and HTML                                                 */
/* ------------------------------------------------------------------ */

function splitTextPages(text) {
  const normalized = String(text || '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '')
  if (/\f/.test(normalized)) {
    return normalized.split(/\f/).map(page => page.trim())
  }
  return splitBySize(normalized)
}

/** Split long text into pages of at most {@link CHARS_PER_PAGE} characters at line boundaries. */
export function splitBySize(text) {
  const pages = []
  let current = ''
  for (const line of String(text).split('\n')) {
    if (current.length > 0 && current.length + line.length + 1 > CHARS_PER_PAGE) {
      pages.push(current.trim())
      current = ''
    }
    current += (current ? '\n' : '') + line
    if (current.length > CHARS_PER_PAGE * 2) {
      // One enormous line (minified data): hard split.
      while (current.length > CHARS_PER_PAGE) {
        pages.push(current.slice(0, CHARS_PER_PAGE).trim())
        current = current.slice(CHARS_PER_PAGE)
      }
    }
  }
  if (current.trim()) pages.push(current.trim())
  return pages.length > 0 ? pages : ['']
}

function htmlToText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/[ \t\u00a0]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export const SUPPORTED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'markdown', 'html', 'htm', 'csv', 'xlsx']

/**
 * Extract one uploaded file into page strings.
 * @param name - original file name, used for its extension.
 * @param bytes - raw file bytes.
 * @returns `{ kind, pages, notes }`: page strings and human notes about fidelity.
 */
export function extractPages(name, bytes) {
  const extension = (/\.([A-Za-z0-9]+)$/.exec(String(name || ''))?.[1] || '').toLowerCase()
  const notes = []
  if (!SUPPORTED_EXTENSIONS.includes(extension)) {
    throw new ExtractError(`暂不支持 ${extension || '这种'} 格式；可上传 PDF、DOCX、TXT、Markdown、HTML、CSV、XLSX`, 'unsupported')
  }
  if (extension === 'pdf') {
    const pages = extractPdfPages(bytes)
    const empty = pages.filter(page => !page.trim()).length
    if (empty === pages.length) {
      throw new ExtractError('这份 PDF 没有文字层（可能是扫描件），暂时读不出内容；请上传带文字层的 PDF 或 DOCX', 'pdf-no-text')
    }
    if (empty > 0) notes.push(`${empty} 页没有文字层（可能是扫描图），这些页无法引用`)
    return { kind: 'pdf', pages, notes }
  }
  if (extension === 'docx') {
    const pages = extractDocxPages(bytes)
    const noBreaks = pages.length === 1 && pages[0].length > CHARS_PER_PAGE * 1.5
    if (noBreaks) {
      const split = splitBySize(pages[0])
      notes.push('DOCX 没有分页标记，页码按字数估算（每页约' + CHARS_PER_PAGE + '字）')
      return { kind: 'docx', pages: split, notes }
    }
    notes.push('页码按文档中的分页符计算')
    return { kind: 'docx', pages, notes }
  }
  if (extension === 'xlsx') {
    const sheets = extractXlsxSheets(bytes)
    if (sheets.length === 0) throw new ExtractError('工作簿里没有可读的工作表', 'xlsx-empty')
    notes.push('每个工作表记为一页，页名即工作表名')
    return { kind: 'xlsx', pages: sheets.map(sheet => sheet.text), titles: sheets.map(sheet => sheet.name), notes }
  }
  const text = Buffer.from(bytes).toString('utf8')
  if (extension === 'html' || extension === 'htm') {
    const pages = splitTextPages(htmlToText(text))
    notes.push('HTML 没有分页，页码按字数估算')
    return { kind: 'html', pages, notes }
  }
  if (extension === 'csv') {
    const pages = splitTextPages(text)
    notes.push('CSV 没有分页，页码按字数估算')
    return { kind: 'csv', pages, notes }
  }
  const pages = splitTextPages(text)
  if (/(^|\n)\f/.test(text) === false && pages.length > 1) {
    notes.push('文本没有分页符，页码按字数估算（每页约' + CHARS_PER_PAGE + '字）')
  }
  return { kind: extension === 'md' || extension === 'markdown' ? 'md' : 'text', pages, notes }
}