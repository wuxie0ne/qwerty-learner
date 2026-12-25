import type { Meaning } from '../Articles/meanings'

export type VocabularyEntry = Meaning & { count: number; forms: string[]; example: string }

// The built-in index sometimes lists a letter or chemical element before its everyday meaning.
const commonMeanings = new Map([
  ['a', 'art. 一个；一位（一类事物中的任意一个）'],
  ['I', 'pron. 我'],
  ['he', 'pron. 他'],
])

// Count surface forms first so a long document needs only one lookup per distinct spelling.
export async function vocabulary(source: string, lookup: (token: string) => Promise<Meaning | undefined>) {
  const forms = new Map<string, { count: number; example: string }>()
  for (const example of source.split(/\n+|(?<=[.!?])\s+/)) {
    const tokens = example.replace(/’/g, "'").match(/\b[a-z]+(?:'[a-z]+)*\b/gi) ?? []
    for (const token of tokens) {
      const key = token.toLowerCase()
      const previous = forms.get(key)
      if (previous) previous.count++
      else forms.set(key, { count: 1, example: example.trim() })
    }
  }
  const entries = new Map<string, VocabularyEntry>()
  const missing: string[] = []
  const matches = await Promise.all(Array.from(forms.keys(), lookup))
  let index = 0
  forms.forEach(({ count, example }, form) => {
    const meaning = matches[index++]
    if (!meaning) return missing.push(form)
    const name = meaning.word.name
    const entry = entries.get(name)
    if (entry) {
      entry.count += count
      entry.forms.push(form)
    } else {
      const common = commonMeanings.get(name)
      const word = common ? { ...meaning.word, trans: [common] } : meaning.word
      entries.set(name, { word, dict: meaning.dict, count, forms: [form], example })
    }
  })
  return { words: Array.from(entries.values()), missing }
}
