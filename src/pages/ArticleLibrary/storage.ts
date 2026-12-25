import { createProgress, editArticle, placeAt, toResults, touch } from '../Articles/article'
import { cleanText, countWords } from '../Articles/cleanText'
import { splitParts } from '../Articles/parts'
import type { ArticleLine, IArticleText, LessonDocument } from '@/utils/db/articles'
import { articleDB as db, lessonPrefix, parseArticles, saveUnsavedArticles, updateLibrary } from '@/utils/db/articles'
import { createId } from '@/utils/db/createId'

export type { LessonDocument }
type Fragment = LessonDocument['fragments'][number]
type Pair = { en: string; zh: string }
type Line = Omit<ArticleLine, 'id'>

const materialId = () => lessonPrefix + createId()
const idsOf = (fragment: Fragment) => [fragment.articleId, ...fragment.essays]
const named = (s: string) => typeof s === 'string' && !!s.trim()

function check(ok: unknown, message = '教材数据不完整或格式错误'): asserts ok {
  if (!ok) throw new Error(message)
}

function validate(doc: LessonDocument) {
  check(named(doc.id) && named(doc.title) && typeof doc.sourceUrl === 'string' && named(doc.originalText))
  check(Array.isArray(doc.fragments) && doc.fragments.length)
  const ids = new Set<string>()
  for (const { id, title, start, end, essays } of doc.fragments) {
    check(named(id) && !ids.has(id) && named(title) && Array.isArray(essays))
    check(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= doc.originalText.length)
    ids.add(id)
  }
}

function normalize(input: string) {
  const { lines, isCut } = cleanText(input)
  check(!isCut, '片段过长，请拆分后再保存')
  check(lines.length, '没有可供练习的英文内容')
  return lines
}

async function addMaterial(id: string, name: string, library: NonNullable<IArticleText['library']>, rows: Line[]) {
  const lines = rows.map((line, id) => ({ ...line, id }))
  await db.texts.add({ id, name, library, wordCount: countWords(lines), createdAt: Date.now() })
  await db.bodies.add({ id, lines })
  await db.progress.add(createProgress({ id, lines, starts: splitParts(lines) }))
}

export async function listDocuments(): Promise<LessonDocument[]> {
  return db.documents.reverse().toArray()
}

export async function createDocument(
  title: string,
  sourceUrl: string,
  text: string,
  fragments: Pick<Fragment, 'title' | 'start' | 'end'>[],
): Promise<LessonDocument> {
  const doc: LessonDocument = {
    id: createId(),
    title,
    sourceUrl,
    originalText: text,
    fragments: fragments.map((f) => ({ ...f, id: createId(), articleId: materialId(), essays: [] })),
  }
  validate(doc)
  return updateLibrary(async () => {
    await db.documents.add(doc)
    for (const f of doc.fragments) {
      await addMaterial(
        f.articleId,
        f.title,
        { documentId: doc.id, fragmentId: f.id, kind: 'original' },
        normalize(text.slice(f.start, f.end)),
      )
    }
    return doc
  })
}

async function findFragment(docId: string, fragmentId: string) {
  const doc = await db.documents.get(docId)
  const fragment = doc?.fragments.find((f) => f.id === fragmentId)
  check(doc && fragment, '片段不存在')
  return { doc, fragment }
}

export async function saveEssay(
  docId: string,
  fragmentId: string,
  title: string,
  lines: Pair[],
  existingId?: string,
  promptSnapshot?: string,
): Promise<void> {
  check(named(title) && lines.length)
  const rows = lines.map(({ en, zh }, paragraph) => {
    check(named(zh) && named(en))
    // A bilingual row is one prompt, even when a dialogue turn contains two sentences.
    const text = normalize(en)
      .map((line) => line.text)
      .join(' ')
    return { text, paragraph, zh }
  })
  await updateLibrary(async () => {
    const { doc, fragment } = await findFragment(docId, fragmentId)
    if (existingId === undefined) {
      const id = materialId()
      await addMaterial(id, title, { documentId: docId, fragmentId, kind: 'essay', promptSnapshot }, rows)
      fragment.essays.push(id)
      await db.documents.put(doc)
      return
    }
    const id = existingId
    check(fragment.essays.includes(id), '短文不属于该片段')
    const [text, body, progress] = await Promise.all([db.texts.get(id), db.bodies.get(id), db.progress.get(id)])
    check(text?.library && body && progress)
    if (promptSnapshot !== undefined) text.library.promptSnapshot = promptSnapshot
    const edited = editArticle({ id, text, lines: body.lines, starts: splitParts(body.lines) }, rows)
    const records = await db.records.where({ article: id, round: progress.round }).sortBy('id')
    const same = edited.lines.findIndex((line) => line.id === progress.line)
    const index = same < 0 ? Math.min(progress.index, rows.length - 1) : same
    await db.texts.put({ ...edited.text, name: title })
    await db.bodies.put({ id, lines: edited.lines.map((line, i) => ({ ...line, zh: rows[i].zh })) })
    await db.progress.put(touch({ ...progress, ...placeAt(edited, toResults(edited, records), index) }))
  })
}

async function removeMaterials(ids: string[]) {
  await db.texts.bulkDelete(ids)
  await db.bodies.bulkDelete(ids)
  await db.progress.bulkDelete(ids)
}

export async function moveEssay(docId: string, fragmentId: string, id: string, offset: number): Promise<void> {
  await updateLibrary(async () => {
    const { doc, fragment } = await findFragment(docId, fragmentId)
    const { essays } = fragment
    const index = essays.indexOf(id)
    check(index >= 0 && Number.isInteger(offset))
    const target = index + offset
    if (target < 0 || target >= essays.length || !offset) return
    essays.splice(index, 1)
    essays.splice(target, 0, id)
    await db.documents.put(doc)
  })
}

export async function removeEssay(docId: string, fragmentId: string, id: string) {
  await updateLibrary(async () => {
    const { doc, fragment } = await findFragment(docId, fragmentId)
    check(fragment.essays.includes(id), '短文不属于该片段')
    fragment.essays = fragment.essays.filter((other) => other !== id)
    await db.documents.put(doc)
    await removeMaterials([id])
  })
}

export async function removeDocument(docId: string) {
  await updateLibrary(async () => {
    const doc = await db.documents.get(docId)
    if (!doc) return
    await removeMaterials(doc.fragments.flatMap(idsOf))
    await db.documents.delete(docId)
  })
}

export async function getMaterial(id: string): Promise<{ title: string; lines: Pair[]; promptSnapshot?: string } | undefined> {
  const [text, body] = await Promise.all([db.texts.get(id), db.bodies.get(id)])
  if (!text?.library || !body) return
  return { title: text.name, promptSnapshot: text.library.promptSnapshot, lines: body.lines.map(({ text: en, zh = '' }) => ({ en, zh })) }
}

export async function exportLibrary(): Promise<unknown> {
  await saveUnsavedArticles()
  return db.transaction('r', db.tables, async () => {
    const documents = await listDocuments()
    const ids = documents.flatMap((doc) => doc.fragments.flatMap(idsOf))
    const texts = await db.texts.bulkGet(ids)
    const bodies = await db.bodies.bulkGet(ids)
    const progress = await db.progress.bulkGet(ids)
    const records = await db.records.where('article').anyOf(ids).toArray()
    return {
      version: 1,
      documents,
      progress,
      records,
      texts: texts.map((text, i) => {
        const body = bodies[i]
        check(text && body && progress[i])
        return { ...text, lines: body.lines }
      }),
    }
  })
}

export async function importLibrary(data: unknown): Promise<void> {
  const { texts, progress, records } = parseArticles(data, true)
  const { version, documents } = data as { version: unknown; documents: LessonDocument[] }
  check(version === 1 && Array.isArray(documents))
  const pending = new Map(texts.map((t) => [t.id, t]))
  check(pending.size === texts.length && progress.length === texts.length)
  const places = new Map(progress.map((p) => [p.id, p]))
  for (const doc of documents) {
    validate(doc)
    for (const f of doc.fragments) {
      for (const id of idsOf(f)) {
        const text = pending.get(id)
        const link = text?.library
        check(
          text &&
            link &&
            link.documentId === doc.id &&
            link.fragmentId === f.id &&
            link.kind === (id === f.articleId ? 'original' : 'essay'),
        )
        check(link.promptSnapshot === undefined || typeof link.promptSnapshot === 'string')
        const p = places.get(id)
        check(p && p.lineCount === text.lines.length && text.lines[p.index]?.id === p.line)
        check(text.lines.every((line) => Number.isSafeInteger(line.id) && Number.isSafeInteger(line.paragraph) && named(line.text)))
        pending.delete(id)
      }
    }
  }
  check(!pending.size && records.every((row) => places.has(row.article)) && new Set(records.map((row) => row.id)).size === records.length)
  // Use add, never put: a collision in any table rolls back the entire restore.
  await updateLibrary(async () => {
    await db.documents.bulkAdd(documents)
    await db.texts.bulkAdd(texts.map(({ id, name, wordCount, createdAt, library }) => ({ id, name, wordCount, createdAt, library })))
    await db.bodies.bulkAdd(texts.map(({ id, lines }) => ({ id, lines })))
    await db.progress.bulkAdd(progress)
    // Deletion keeps practice history. A matching record may already be here.
    const saved = await db.records.bulkGet(records.map((row) => row.id))
    await db.records.bulkAdd(
      records.filter((row, i) => {
        if (!saved[i]) return true
        check(JSON.stringify(saved[i]) === JSON.stringify(row), '练习记录 ID 冲突')
        return false
      }),
    )
  })
}
