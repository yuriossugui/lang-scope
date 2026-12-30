/**
 * Presentation layer for LLM-generated answers.
 *
 * Converts raw model output (including LangChain/AIMessage string reprs) into
 * clean human-readable text and structured display blocks. The backend already
 * normalizes responses; this layer keeps the UI resilient to older/raw payloads
 * and handles typographic formatting.
 */

const TEXT_FIELD_RE = /'text'\s*:\s*'((?:\\.|[^'\\])*)'/
const REPR_MARKERS = [
  /content\s*=\s*\[/,
  /AIMessage\(/,
  /additional_kwargs\s*=/,
  /response_metadata\s*=/,
]

function unescapePythonString(value) {
  return value.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (match, seq) => {
    switch (seq) {
      case 'n':
        return '\n'
      case 'r':
        return '\r'
      case 't':
        return '\t'
      case "'":
        return "'"
      case '"':
        return '"'
      case '\\':
        return '\\'
      default:
        if (seq.startsWith('u')) return String.fromCharCode(parseInt(seq.slice(1), 16))
        if (seq.startsWith('x')) return String.fromCharCode(parseInt(seq.slice(1), 16))
        return match
    }
  })
}

/** Normalize a raw API answer into plain human text. */
export function normalizeAnswerText(raw) {
  if (raw == null) return ''
  if (Array.isArray(raw)) {
    return raw
      .map((block) =>
        typeof block === 'string' ? block : block && block.text ? block.text : '',
      )
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  if (typeof raw !== 'string') return String(raw).trim()

  const text = raw.trim()
  if (!REPR_MARKERS.some((re) => re.test(text))) return text

  const match = text.match(TEXT_FIELD_RE)
  if (!match) return text
  return unescapePythonString(match[1]).trim() || text
}

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatBrl(value) {
  // pt-BR currency uses a non-breaking space after "R$"; use a regular space
  // so displayed/copied text reads naturally.
  return BRL_FORMATTER.format(value).replace(/\u00A0/g, ' ')
}

/**
 * Format monetary amounts commonly found in bank statements (OFX/CSV/PDF).
 * Examples:
 *   "-640.00 DEBIT"  -> "R$ 640,00 DÉBITO"
 *   "2000.00"        -> "R$ 2.000,00"
 *   "-15,90"         -> "-R$ 15,90"
 */
export function formatCurrencyText(text) {
  if (!text || typeof text !== 'string') return text || ''

  // Amount with optional sign and optional DEBIT/CREDIT label.
  const formatted = text.replace(
    /(?<![A-Za-z0-9_/])([+-]?)(\d{1,3}(?:\.\d{3})+|\d+)[.,](\d{2})(?![A-Za-z0-9_/])(\s*(?:DEBITO|D[ÉE]BITO|CREDITO|CR[ÉE]DITO|DEBIT|CREDIT))?/gi,
    (match, sign, intPart, decPart, typeRaw) => {
      const digits = String(intPart).replace(/[.\s]/g, '')
      if (digits.length > 12) return match // avoid mangling long IDs
      const value = Number(`${digits}.${decPart}`)
      if (!Number.isFinite(value)) return match

      const type = (typeRaw || '').trim().toUpperCase()
      const isDebit = /D[ÉE]BIT/.test(type)
      const isCredit = /CR[ÉE]DIT/.test(type)
      const isNegative = sign === '-'

      // When the label already conveys direction, show absolute value + label.
      if (isDebit || isCredit) {
        const label = isDebit ? 'DÉBITO' : 'CRÉDITO'
        const abs = formatBrl(Math.abs(value))
        return `${abs} ${label}`
      }

      if (isNegative) return `-${formatBrl(Math.abs(value))}`
      return formatBrl(value)
    },
  )

  // Translate standalone English statement labels even when not adjacent to a value.
  return formatted
    .replace(/\b(DEBITO|DEBIT)\b/gi, 'DÉBITO')
    .replace(/\b(CREDITO|CREDIT)\b/gi, 'CRÉDITO')
}

function cleanInline(text) {
  return formatCurrencyText(
    text
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim(),
  )
}

/**
 * Split human text into display blocks:
 * { type: 'paragraph' | 'heading' | 'list', text | items }
 */
export function formatAnswerBlocks(raw) {
  const lines = normalizeAnswerText(raw).replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let paragraph = []
  let list = []

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join(' ').trim() })
      paragraph = []
    }
  }
  const flushList = () => {
    if (list.length) {
      blocks.push({ type: 'list', items: list })
      list = []
    }
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      flushParagraph()
      flushList()
      continue
    }

    const bullet = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
    if (bullet) {
      flushParagraph()
      list.push(cleanInline(bullet[1]))
      continue
    }

    flushList()
    // A short line ending in ':' (optionally bold) introduces a section,
    // e.g. "Fontes utilizadas:" or "**Fontes utilizadas:**".
    const boldHeading = trimmed.match(/^(?:\*\*|__)([^*_]{1,60})(?:\*\*|__)$/)
    if (boldHeading) {
      flushParagraph()
      const label = cleanInline(boldHeading[1])
      blocks.push({ type: 'heading', text: label.endsWith(':') ? label : `${label}:` })
      continue
    }
    if (cleanInline(trimmed).length <= 60 && cleanInline(trimmed).endsWith(':')) {
      flushParagraph()
      blocks.push({ type: 'heading', text: cleanInline(trimmed) })
      continue
    }

    const cleaned = cleanInline(trimmed)
    if (paragraph.length) paragraph.push(cleaned)
    else paragraph = [cleaned]
  }

  flushParagraph()
  flushList()
  return blocks
}
