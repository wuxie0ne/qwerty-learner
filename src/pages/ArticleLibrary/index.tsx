import ArticleWords from './ArticleWords'
import EssayEditor from './EssayEditor'
import Generator from './Generator'
import ImportDocument from './ImportDocument'
import styles from './library.module.css'
import {
  createDocument,
  exportLibrary,
  getMaterial,
  importLibrary,
  listDocuments,
  moveEssay,
  removeDocument,
  removeEssay,
  saveEssay,
} from './storage'
import { getArticleUrl } from '@/pages/Articles/articleState'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const number = (i: number) => String(i + 1).padStart(3, '0')
// Optional personal material supplied by this deployment, not part of the upstream catalog.
const packId = import.meta.env.VITE_STUDY_PACK_ID
const packLabel = import.meta.env.VITE_STUDY_PACK_LABEL
const positionKey = 'sonnet.position'
const lastKey = (docId: string) => `sonnet.last.${docId}`

function Essay({
  id,
  edit,
  play,
  move,
  remove,
  first,
  last,
}: {
  id: string
  edit: () => void
  play: () => void
  move: (by: number) => void
  remove: () => void
  first: boolean
  last: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const essay = useLiveQuery(() => getMaterial(id), [id])
  if (!essay) return null
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center gap-2">
        <button
          className="flex min-w-0 flex-1 items-center gap-3 text-left font-medium"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <span aria-hidden className={expanded ? 'rotate-90 text-indigo-500' : 'text-gray-400'}>
            ›
          </span>
          <span>
            {essay.title} · {essay.lines.length} 句
          </span>
        </button>
        <Menu.Root>
          <Menu.Trigger aria-label={essay.title + ' 操作'} className="text-xl leading-none">
            ⋯
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" sideOffset={4} className={styles.menu}>
              <Menu.Item onSelect={edit}>编辑</Menu.Item>
              <Menu.Item disabled={first} onSelect={() => move(-1)}>
                上移
              </Menu.Item>
              <Menu.Item disabled={last} onSelect={() => move(1)}>
                下移
              </Menu.Item>
              <Menu.Item className="text-red-500" onSelect={remove}>
                删除
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <button className="border border-indigo-200 text-indigo-700 dark:border-indigo-900 dark:text-indigo-300" onClick={play}>
          学习
        </button>
      </div>
      {expanded && (
        <div className="mt-2 border-t px-3 dark:border-gray-700">
          {essay.lines.map(({ en, zh }, i) => (
            <div key={i} className="my-3">
              <div className="text-lg">{en}</div>
              <p>{zh}</p>
            </div>
          ))}
          {essay.promptSnapshot && (
            <details>
              <summary>生成时的提示词</summary>
              <p className="whitespace-pre-wrap">{essay.promptSnapshot}</p>
            </details>
          )}
        </div>
      )}
    </div>
  )
}

export default function ArticleLibrary() {
  const documents = useLiveQuery(listDocuments, [])
  const navigate = useNavigate()
  const [position, setPosition] = useState(() => sessionStorage.getItem(positionKey) ?? '')
  const [docId, fragmentId] = position.split('/')
  const doc = documents?.find((d) => d.id === docId)
  const fragment = doc?.fragments.find((f) => f.id === fragmentId) ?? doc?.fragments[0]
  const source = doc && fragment ? doc.originalText.slice(fragment.start, fragment.end) : ''
  const sourceLink = doc && /^https?:\/\//i.test(doc.sourceUrl) ? doc.sourceUrl : ''
  const index = doc && fragment ? doc.fragments.indexOf(fragment) : 0
  const current = useRef<HTMLButtonElement>(null)
  const [importing, setImporting] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [filter, setFilter] = useState('')
  const [wordsOpen, setWordsOpen] = useState(false)
  const [preparedOnly, setPreparedOnly] = useState(false)
  const [editing, setEditing] = useState<{ id?: string; initial?: Awaited<ReturnType<typeof getMaterial>> }>()
  const [generator, setGenerator] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' })
  }, [fragment?.id, filter, preparedOnly, editing])
  function select(id = '', part = '') {
    if (docId !== id) {
      setFilter('')
      setPreparedOnly(false)
    }
    const next = `${id}/${part}`
    sessionStorage.setItem(positionKey, next)
    setPosition(next)
    setError('')
  }
  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (e) {
      setError(String(e))
    }
  }
  function play(article: string, parent: string) {
    localStorage.setItem(lastKey(parent), article)
    navigate(getArticleUrl(article))
  }
  async function installPack() {
    setInstalling(true)
    try {
      const response = await fetch(`./local-lessons/${encodeURIComponent(packId)}.json`)
      if (!response.ok) throw new Error('无法读取本机教材包')
      const pack = await response.json()
      if (pack.documents?.length !== 1 || pack.documents[0].id !== packId) throw new Error('教材包版本不匹配')
      await importLibrary(pack)
      select(packId)
    } finally {
      setInstalling(false)
    }
  }
  async function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await exportLibrary())], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'sonnet-library.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  const home = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto">文章库</h1>
        <button onClick={() => setGenerator('')}>提示词与模型</button>
        <button onClick={() => run(download)}>导出教材</button>
        <label className="cursor-pointer p-2">
          恢复教材
          <input
            hidden
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) run(async () => importLibrary(JSON.parse(await file.text())))
            }}
          />
        </label>
        <button className="primary" onClick={() => setImporting(true)}>
          ＋ 导入长文
        </button>
      </div>
      <p>教材保存在当前浏览器，请定期导出。教材文件不包含模型配置和 API Key。</p>
      {packId && documents && !documents.some((d) => d.id === packId) && (
        <div className="card flex items-center gap-4">
          <div className="space-y-2">
            <h2>{packLabel || '预备教材'}</h2>
            <p>载入当前浏览器即可练习，不需要 API Key。不会替换已有长文。</p>
          </div>
          <button className="primary ml-auto" disabled={installing} onClick={() => run(installPack)}>
            {installing ? '载入中…' : '载入教材'}
          </button>
        </div>
      )}
      {!packId && documents?.length === 0 && (
        <div className="card py-12 text-center">导入一篇英文长文，按段练习原文，或围绕某一段生成双语小作文。</div>
      )}
      {documents?.map((d) => {
        const recent = localStorage.getItem(lastKey(d.id))
        const at = d.fragments.find((f) => f.articleId === recent || f.essays.includes(recent ?? ''))
        return (
          <div key={d.id} className="card space-y-3">
            <h2>{d.title}</h2>
            <p>
              {d.fragments.length} 个片段 · {d.fragments.reduce((n, f) => n + f.essays.length, 0)} 篇小作文
            </p>
            <div className="flex flex-wrap">
              <button
                onClick={() => {
                  if (confirm(`删除《${d.title}》及其所有小作文？`)) run(() => removeDocument(d.id))
                }}
              >
                删除长文
              </button>
              <button className="primary ml-auto" onClick={() => select(d.id, at?.id)}>
                查看教材
              </button>
              {recent && at && (
                <button
                  onClick={() => {
                    select(d.id, at.id)
                    play(recent, d.id)
                  }}
                >
                  继续学习
                </button>
              )}
            </div>
          </div>
        )
      })}
    </>
  )
  return (
    <>
      <div className={`${styles.page} space-y-5 ${doc && !editing && !importing ? styles.reader : ''}`}>
        {error && <p role="alert">{error}</p>}
        {importing ? (
          <ImportDocument
            cancel={() => setImporting(false)}
            save={async (...args) => {
              const created = await createDocument(...args)
              select(created.id)
              setImporting(false)
            }}
          />
        ) : !doc || !fragment ? (
          home
        ) : editing ? (
          <EssayEditor
            initial={editing.initial}
            cancel={() => setEditing(undefined)}
            save={async (title, lines) => {
              await saveEssay(doc.id, fragment.id, title, lines, editing.id)
              setEditing(undefined)
            }}
          />
        ) : (
          <>
            <div className="flex items-center gap-3 border-b pb-4 dark:border-gray-700">
              <button onClick={() => select()}>← 文章库</button>
              <h1 className="min-w-0 truncate" title={doc.title}>
                {doc.title}
              </h1>
              {sourceLink && (
                <a
                  className="shrink-0 text-indigo-600 hover:underline dark:text-indigo-300"
                  title={sourceLink}
                  href={sourceLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  来源 ↗
                </a>
              )}
              <button className="ml-auto" onClick={() => setGenerator('')}>
                提示词与模型
              </button>
            </div>

            {wordsOpen && <ArticleWords doc={doc} fragment={fragment} close={() => setWordsOpen(false)} />}
            <div className="grid min-h-0 flex-1 grid-cols-[clamp(14rem,27%,23rem)_minmax(0,1fr)] gap-5 lg:gap-9">
              <div className="min-h-0 space-y-1 overflow-y-auto border-r pr-3 [scrollbar-width:thin] dark:border-gray-700">
                <div className="sticky top-0 space-y-2 bg-white pb-2 dark:bg-gray-900">
                  <div className="flex items-baseline justify-between">
                    <h2>片段目录</h2>
                    <span className="text-xs text-gray-500 dark:text-gray-400">共 {doc.fragments.length} 段</span>
                  </div>
                  <input type="search" placeholder="查编号或标题" value={filter} onChange={(e) => setFilter(e.target.value)} />
                  <button
                    className="w-full text-left text-xs text-indigo-600 dark:text-indigo-300"
                    aria-pressed={preparedOnly}
                    onClick={() => setPreparedOnly(!preparedOnly)}
                  >
                    {preparedOnly ? '显示所有片段' : '只看有小作文的片段'}
                  </button>
                </div>
                {doc.fragments.map(
                  (f, i) =>
                    (!preparedOnly || f.essays.length > 0) &&
                    `${number(i)} ${f.title}`.toLowerCase().includes(filter.trim().toLowerCase()) && (
                      <button
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2 text-left"
                        ref={fragment.id === f.id ? current : undefined}
                        aria-current={fragment.id === f.id}
                        key={f.id}
                        onClick={() => select(doc.id, f.id)}
                      >
                        <span className="whitespace-nowrap tabular-nums">{number(i)}</span>
                        <span className="line-clamp-2 min-w-0" title={f.title}>
                          {f.title}
                        </span>
                        <span className="text-xs opacity-80">{f.essays.length || ''}</span>
                      </button>
                    ),
                )}
              </div>
              <section className="min-w-0 space-y-3 overflow-y-auto pb-6 pr-2 [scrollbar-width:thin]" key={fragment.id}>
                <div className="flex items-center">
                  <h2 className="truncate" title={fragment.title}>
                    {number(index)} · {fragment.title}
                  </h2>
                  <button className="ml-auto" onClick={() => setWordsOpen(true)}>
                    练单词
                  </button>
                  <button className="primary" onClick={() => play(fragment.articleId, doc.id)}>
                    学习原文
                  </button>
                </div>
                <div lang="en-US" className="whitespace-pre-wrap py-2 text-[19px] leading-[1.85] dark:text-gray-100">
                  {source.trim()}
                </div>
                <div className="flex items-center justify-between border-b pb-4 text-sm dark:border-gray-700">
                  <button disabled={!index} onClick={() => select(doc.id, doc.fragments[index - 1].id)}>
                    ← 上一段
                  </button>
                  <span className="text-gray-500 dark:text-gray-400">{source.trim().split(/\s+/).length} 词</span>
                  <button disabled={index === doc.fragments.length - 1} onClick={() => select(doc.id, doc.fragments[index + 1].id)}>
                    下一段 →
                  </button>
                </div>
                <div className="flex flex-wrap items-center">
                  <h2 className="mr-auto">小作文 · {fragment.essays.length}</h2>
                  <button onClick={() => setEditing({})}>手动添加</button>
                  <button className="primary" onClick={() => setGenerator(source)}>
                    生成小作文
                  </button>
                </div>
                {fragment.essays.map((id, i) => (
                  <Essay
                    key={id}
                    id={id}
                    first={!i}
                    last={i === fragment.essays.length - 1}
                    play={() => play(id, doc.id)}
                    edit={() => run(async () => setEditing({ id, initial: await getMaterial(id) }))}
                    move={(by) => run(() => moveEssay(doc.id, fragment.id, id, by))}
                    remove={() => {
                      if (confirm('确定删除这篇小作文？')) run(() => removeEssay(doc.id, fragment.id, id))
                    }}
                  />
                ))}
              </section>
            </div>
          </>
        )}
      </div>
      {generator !== undefined && (
        <Generator
          source={generator}
          onClose={() => setGenerator(undefined)}
          onSave={async (title, lines, snapshot) => {
            if (!doc || !fragment) throw new Error('未选择片段')
            await saveEssay(doc.id, fragment.id, title, lines, undefined, snapshot)
          }}
        />
      )}
    </>
  )
}
