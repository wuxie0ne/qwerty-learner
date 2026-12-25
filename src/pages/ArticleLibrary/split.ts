export type FragmentRange = { start: number; end: number; title: string }

// Textareas expose LF offsets even when the file uses CRLF.
export function originalOffset(source: string, offset: number) {
  let end = offset
  for (let i = 0; i < end; i++) {
    if (source[i] === '\r' && source[i + 1] === '\n') end++
  }
  return end
}

export function makeRange(text: string, start: number, end: number): FragmentRange {
  const heading = text
    .slice(start, end)
    .trim()
    .split(/\r?\n/, 1)[0]
    .replace(/^#+\s*/, '')
  return { start, end, title: heading.slice(0, 54) + (heading.length > 54 ? '…' : '') }
}

// Separators belong to the preceding paragraph. Never rewrite the source to get offsets.
export function splitDocument(text: string): FragmentRange[] {
  const result: FragmentRange[] = []
  let start = 0
  for (const match of Array.from(text.matchAll(/(?:\r?\n[ \t]*){2,}|\r?\n(?=#{1,6} )/g))) {
    const end = (match.index ?? 0) + match[0].length
    const paragraph = text.slice(start, end).trim()
    if (!paragraph || /^#{1,6} [^\n]*$/.test(paragraph) || !text.slice(end).trim()) continue
    result.push(makeRange(text, start, end))
    start = end
  }
  if (text.trim()) result.push(makeRange(text, start, text.length))
  return result
}
