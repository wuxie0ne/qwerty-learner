import type { LessonDocument } from './storage'
import { cutoffs, extractWords, targetIds } from './wordRules'
import { useListPractice } from '@/hooks/useListPractice'
import { idDictionaryMap } from '@/resources/dictionary'
import { ARTICLE_WORDS_ID } from '@/store/wordBookAtom'
import { articleDB } from '@/utils/db/articles'
import { safeStorage } from '@/utils/safeStorage'
import * as Dialog from '@radix-ui/react-dialog'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'

type Props = { doc: LessonDocument; fragment: LessonDocument['fragments'][number]; close: () => void }
const button = 'rounded-lg border border-gray-300 px-3 py-2 hover:text-indigo-500 dark:border-gray-600'

export default function ArticleWords({ doc, fragment, close }: Props) {
  const [selected, setSelected] = useState(new Set([fragment.articleId]))
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState(() => targetIds.find((id) => id === safeStorage.getItem('articleWords.target')) ?? '')
  const [cutoff, setCutoff] = useState(() => cutoffs.find((n) => String(n) === safeStorage.getItem('articleWords.cutoff')) ?? 100)
  const essayIds = useMemo(() => doc.fragments.flatMap((f) => f.essays), [doc])
  const titles = useLiveQuery(async () => new Map((await articleDB.texts.bulkGet(essayIds)).map((t) => [t?.id, t?.name])), [essayIds])
  const rows = useMemo(
    () =>
      doc.fragments.flatMap((f, i) => {
        const prefix = String(i + 1).padStart(3, '0') + ' · '
        return [
          { id: f.articleId, label: prefix + '原文 · ' + f.title, original: f },
          ...f.essays.map((id) => ({ id, label: prefix + (titles?.get(id) ?? '小作文'), original: undefined })),
        ]
      }),
    [doc, titles],
  )
  const visible = rows.filter((row) => row.label.toLowerCase().includes(search.trim().toLowerCase()))
  const chosen = rows.filter((row) => selected.has(row.id))
  const ids = chosen.filter((row) => !row.original).map((row) => row.id)
  const bodies = useLiveQuery(
    async () => new Map((await articleDB.bodies.bulkGet(ids)).map((body) => [body?.id, body?.lines.map((l) => l.text).join('\n')])),
    [ids.join(',')],
  )
  const text = chosen.map(({ id, original }) => (original ? doc.originalText.slice(original.start, original.end) : bodies?.get(id)))
  const ready = !text.includes(undefined)
  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex h-[90vh] w-[94vw] max-w-[92rem] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-hidden rounded-2xl bg-white p-5 text-sm text-gray-800 shadow-2xl dark:bg-gray-900 dark:text-gray-200 lg:p-7">
          <div className="flex items-center justify-between">
            <div>
              <Dialog.Title className="text-xl font-semibold">文章词库</Dialog.Title>
              <Dialog.Description className="mt-1 text-gray-500 dark:text-gray-400">
                勾选材料后合并词形和词频，点击「原句」查看出处。
              </Dialog.Description>
            </div>
            <button className={button} onClick={close}>
              关闭
            </button>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(14rem,29%)_1fr] gap-4 border-t pt-4 dark:border-gray-700 lg:gap-7">
            <div className="flex min-h-0 flex-col gap-3 border-r pr-4 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <strong className="text-base">选择材料</strong>
                <span className="text-indigo-600 dark:text-indigo-300">已选 {chosen.length} 篇</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button className={button} onClick={() => setSelected(new Set([fragment.articleId, ...fragment.essays]))}>
                  本段全部
                </button>
                <button className={button} disabled={!essayIds.length} onClick={() => setSelected(new Set(essayIds))}>
                  全部小作文
                </button>
                <button className={button} onClick={() => setSelected(new Set(doc.fragments.map((f) => f.articleId)))}>
                  整篇原文
                </button>
                <button className={button} onClick={() => setSelected(new Set())}>
                  清空材料
                </button>
              </div>
              <input
                type="search"
                aria-label="筛选材料"
                placeholder="编号、标题或入门 / 高频…"
                className={button + ' bg-transparent'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search.trim() && (
                <button className={button} onClick={() => setSelected(new Set([...Array.from(selected), ...visible.map((r) => r.id)]))}>
                  追加匹配的 {visible.length} 篇
                </button>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-width:thin]">
                {visible.map((row) => (
                  <label
                    key={row.id}
                    className={`my-1 flex cursor-pointer items-baseline gap-2 rounded-lg px-2 py-2 leading-relaxed ${
                      selected.has(row.id)
                        ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200'
                        : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="shrink-0 accent-indigo-600"
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                    />
                    <span className="line-clamp-2 break-words" title={row.label}>
                      {row.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex min-h-0 min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
                <span className="mr-auto font-semibold">筛选词汇</span>
                <select
                  aria-label="目标词典"
                  className={button + ' bg-white dark:bg-gray-800'}
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value)
                    safeStorage.setItem('articleWords.target', e.target.value)
                  }}
                >
                  <option value="">全部本地词典</option>
                  {targetIds.map((id) => (
                    <option key={id} value={id}>
                      {idDictionaryMap[id].name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="排除基础词"
                  className={button + ' bg-white dark:bg-gray-800'}
                  value={cutoff}
                  onChange={(e) => {
                    setCutoff(Number(e.target.value))
                    safeStorage.setItem('articleWords.cutoff', e.target.value)
                  }}
                >
                  {cutoffs.map((n) => (
                    <option key={n} value={n}>
                      {n ? '排除 COCA 前 ' + n + ' 词' : '不排除基础词'}
                    </option>
                  ))}
                </select>
              </div>
              {!chosen.length ? (
                <p>请在左侧勾选原文片段或小作文。</p>
              ) : !ready ? (
                <p>正在读取材料…</p>
              ) : (
                <WordPicker
                  key={chosen.map((row) => row.id).join(',') + ':' + target + ':' + cutoff}
                  text={text.join('\n')}
                  target={target}
                  cutoff={cutoff}
                />
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function WordPicker({ text, target, cutoff }: { text: string; target: string; cutoff: number }) {
  const { start, isUnfinished, goOn } = useListPractice()
  const [result, setResult] = useState<Awaited<ReturnType<typeof extractWords>>>()
  const [frequency, setFrequency] = useState(false)
  const [selected, setSelected] = useState(new Set<string>())
  const [limit, setLimit] = useState(60)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    extractWords(text, target, cutoff)
      .then((data) => {
        if (cancelled) return
        setResult(data)
        setSelected(new Set(data.words.slice(0, 20).map((w) => w.word.name)))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [text, target, cutoff])
  const words = useMemo(() => (frequency ? result?.words.slice().sort((a, b) => b.count - a.count) : result?.words), [frequency, result])
  if (error) return <p role="alert">加载失败，请重新打开文章词库。</p>
  if (!result || !words) return <p role="status">正在查词…</p>
  const choose = (n: number) => setSelected(new Set(words.slice(0, n).map((w) => w.word.name)))
  const resume = isUnfinished(ARTICLE_WORDS_ID)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-gray-600 dark:text-gray-300">
          共 {words.length} 词 · 已排除 {result.excluded} 个基础词
        </span>
        <select
          aria-label="排序"
          className={`${button} bg-white dark:bg-gray-800`}
          value={frequency ? 'frequency' : 'order'}
          onChange={(e) => setFrequency(e.target.value === 'frequency')}
        >
          <option value="order">出现顺序</option>
          <option value="frequency">词频优先</option>
        </select>
        <button className={button} onClick={() => choose(20)}>
          选前 20
        </button>
        <button className={button} onClick={() => choose(words.length)}>
          全选
        </button>
        <button className={button} onClick={() => choose(0)}>
          清空
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto pr-2 [scrollbar-width:thin]">
        {!!result.missing.length && (
          <details className="mb-2 text-gray-600 dark:text-gray-400">
            <summary className="cursor-pointer">未匹配 {result.missing.length} 项，不计入练习</summary>
            {result.missing.join(', ')}
          </details>
        )}
        {!words.length && <p>当前条件下没有可练的词。试试多选几篇、换词典或降低排除数量。</p>}
        {words.slice(0, limit).map(({ word, forms, count, example }) => (
          <div key={word.name} className="border-b border-gray-100 px-2 py-3 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800">
            <label className="grid cursor-pointer grid-cols-[auto_minmax(6rem,22%)_1fr_auto] items-baseline gap-3">
              <input
                type="checkbox"
                className="accent-indigo-600"
                aria-label={word.name}
                checked={selected.has(word.name)}
                onChange={() => {
                  const next = new Set(selected)
                  if (next.has(word.name)) next.delete(word.name)
                  else next.add(word.name)
                  setSelected(next)
                }}
              />
              <strong className="break-words text-base">{word.name}</strong>
              <span className="break-words leading-relaxed text-gray-600 dark:text-gray-300">{word.trans.join('；')}</span>
              <span className="rounded bg-gray-100 px-2 py-0.5 text-xs tabular-nums dark:bg-gray-700">×{count}</span>
            </label>
            <details className="ml-6 mt-1 text-gray-600 dark:text-gray-400">
              <summary className="cursor-pointer">原句 · {forms.join(' / ')}</summary>
              {example}
            </details>
          </div>
        ))}
        {limit < words.length && (
          <button className={button} onClick={() => setLimit(limit + 60)}>
            显示更多
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3 dark:border-gray-700">
        <span className="mr-auto text-gray-500 dark:text-gray-400">
          已选 {selected.size} / {words.length} 词
        </span>
        {resume && (
          <button className={button} onClick={goOn}>
            继续上次词表
          </button>
        )}
        <button
          className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50"
          disabled={!selected.size}
          onClick={() => {
            if (resume && !confirm('开始新词表会替换上次文章词库的练习位置，继续吗？')) return
            start(
              ARTICLE_WORDS_ID,
              words
                .filter((w) => selected.has(w.word.name))
                .map(({ word, dict }) => ({ ...word, dict, language: 'en', languageCategory: 'en' })),
            )
          }}
        >
          开始练习（{selected.size}）
        </button>
      </div>
    </>
  )
}
