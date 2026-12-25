import { vocabulary } from './vocabulary'
import { getForms, lookUp } from '@/pages/Articles/meanings'
import { idDictionaryMap } from '@/resources/dictionary'
import type { Word } from '@/typings'
import { wordListFetcher } from '@/utils/wordListFetcher'

export const targetIds = ['english-2818', 'Oxford3000', 'Oxford5000', 'zhongkaohexin', 'gaokao3500', 'cet4', 'cet6', 'ielts']
export const cutoffs = [0, 100, 300, 500, 1000]
const indexes = new Map<string, Promise<Map<string, Word>>>()

function loadIndex(id: string) {
  const saved = indexes.get(id)
  if (saved) return saved
  const loading = wordListFetcher(idDictionaryMap[id].url)
    .then((words) => {
      const index = new Map<string, Word>()
      for (const word of words) {
        const key = word.name.trim().toLowerCase()
        // The COCA list repeats spellings for different parts of speech. Keep their first rank.
        if (!index.has(key)) index.set(key, word)
      }
      return index
    })
    .catch((error) => {
      indexes.delete(id)
      throw error
    })
  indexes.set(id, loading)
  return loading
}

export async function extractWords(text: string, target: string, cutoff: number) {
  const [index, ranked] = await Promise.all([target ? loadIndex(target) : undefined, cutoff ? loadIndex('coca_20000') : undefined])
  const basic = new Set(ranked ? Array.from(ranked.keys()).slice(0, cutoff) : [])
  const result = await vocabulary(
    text,
    index
      ? async (token) => {
          for (const form of getForms(token)) {
            const word = index.get(form)
            if (word) return { word, dict: target }
          }
        }
      : lookUp,
  )
  const words = result.words.filter(({ word }) => !basic.has(word.name.toLowerCase()))
  return { words, missing: result.missing, excluded: result.words.length - words.length }
}
