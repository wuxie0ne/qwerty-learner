import { SETTINGS_KEY, defaults, endpoint, generate, parseSettings } from './generation'
import type { Article, Preset, Settings } from './generation'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useRef, useState } from 'react'

type Props = {
  source: string
  onSave: (title: string, lines: Article['lines'], promptSnapshot?: string) => Promise<void>
  onClose: () => void
}
type Result = { preset: Preset; status: string; article?: Article; saved?: boolean }
let credential = { baseUrl: '', key: '' }
const input = 'w-full rounded border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-900'
const button = 'rounded border border-gray-300 px-3 py-1 hover:text-indigo-500 disabled:opacity-50 dark:border-gray-600'
const primary = 'rounded bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-500 disabled:opacity-50'

function load() {
  try {
    return { settings: parseSettings(localStorage.getItem(SETTINGS_KEY)), warning: '' }
  } catch {
    return { settings: defaults, warning: '无法读取设置，已载入默认值。' }
  }
}

export default function Generator({ source, onSave, onClose }: Props) {
  const [initial] = useState(load)
  const [settings, setSettings] = useState(initial.settings)
  const [warning, setWarning] = useState(initial.warning)
  const [selected, select] = useState<number[]>(initial.settings.presets.length ? [0] : [])
  const [extra, setExtra] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [busy, setBusy] = useState<'生成' | '保存' | null>(null)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const keyInput = useRef<HTMLInputElement>(null)
  const hasSource = !!source.trim()
  const { baseUrl, model, background, presets } = settings

  useEffect(() => () => active.current?.abort(), [])

  function change(patch: Partial<Settings>) {
    const next = { ...settings, ...patch }
    if (next.baseUrl !== baseUrl) {
      credential = { baseUrl: '', key: '' }
      if (keyInput.current) keyInput.current.value = ''
    }
    setSettings(next)
    setError('')
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
      setWarning('')
    } catch {
      setWarning('本地存储不可用，本次修改未持久化。')
    }
  }

  function edit(index: number, patch: Partial<Preset>) {
    change({ presets: presets.map((p, i) => (i === index ? { ...p, ...patch } : p)) })
  }

  function update(index: number, patch: Partial<Result>) {
    setResults((prev) => prev.map((item, i) => (index === i ? { ...item, ...patch } : item)))
  }

  async function run(retry?: number) {
    if (busy) return
    const jobs =
      retry === undefined
        ? presets
            .filter((_, i) => selected.includes(i))
            .map((p) => (extra.trim() ? { ...p, prompt: p.prompt + '\n本次补充：' + extra.trim() } : p))
        : [results[retry].preset]
    try {
      endpoint(baseUrl)
      if (!model.trim() || !jobs.length || jobs.some((p) => !p.name.trim() || !p.prompt.trim())) {
        throw new Error('请填写模型并勾选至少一个名称和提示词完整的预设。')
      }
    } catch (e) {
      setError((e as Error).message)
      return
    }
    if (retry === undefined && results.some((r) => r.article && !r.saved) && !window.confirm('重新生成会替换未保存的预览，继续吗？')) return
    setError('')
    if (retry === undefined) setResults(jobs.map((preset) => ({ preset, status: '等待中' })))
    setBusy('生成')
    const key = credential.baseUrl === baseUrl ? credential.key : ''
    for (const [i, preset] of Array.from(jobs.entries())) {
      const index = retry ?? i
      const controller = new AbortController()
      active.current = controller
      const timer = window.setTimeout(() => controller.abort('timeout'), 90000)
      update(index, { status: '生成中…' })
      try {
        const article = await generate(settings, preset, source, key, controller.signal)
        if (!controller.signal.aborted) update(index, { article, status: '待保存' })
      } catch (e) {
        update(index, { status: controller.signal.reason === 'timeout' ? '请求超时' : (e as Error).message })
      } finally {
        window.clearTimeout(timer)
      }
      if (controller.signal.aborted && controller.signal.reason !== 'timeout') {
        setResults((prev) => prev.map((r, j) => (j === index || r.status === '等待中' ? { ...r, status: '已取消' } : r)))
        break
      }
    }
    active.current = null
    setBusy(null)
  }

  async function save(index: number, article: Article) {
    setBusy('保存')
    update(index, { status: '保存中…' })
    try {
      await onSave(article.title, article.lines, results[index].preset.prompt)
      update(index, { saved: true, status: '已保存' })
    } catch {
      update(index, { status: '保存失败，请重试。' })
    } finally {
      setBusy(null)
    }
  }

  function close() {
    if (busy === '保存') return
    if (results.some((r) => r.article && !r.saved) && !window.confirm('放弃未保存的预览？')) return
    active.current?.abort()
    onClose()
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl bg-white p-5 text-sm text-gray-800 shadow-xl dark:bg-gray-800 dark:text-gray-100">
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold">{hasSource ? '生成双语文章' : '生成设置与提示词'}</Dialog.Title>
            <button className={button} disabled={busy === '保存'} onClick={close}>
              关闭
            </button>
          </div>
          <Dialog.Description className="text-gray-500 dark:text-gray-300">
            浏览器直连所填服务，需允许
            CORS。生成时将发送原文、学习者背景、提示词和所填密钥，仅使用可信服务。设置自动保存在本机，不随文章库备份。保存文章会附带该篇提示词快照。API
            Key 仅存于当前页面内存，更换地址或刷新即清除。
          </Dialog.Description>
          <fieldset disabled={!!busy} className="space-y-3">
            <label className="block">
              OpenAI-compatible Base URL（含 /v1 等版本路径，仅 localhost 可用 HTTP）
              <input className={input} type="url" value={baseUrl} onChange={(e) => change({ baseUrl: e.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                模型
                <input className={input} value={model} onChange={(e) => change({ model: e.target.value })} />
              </label>
              <label>
                API Key（无需鉴权可留空）
                <input
                  ref={keyInput}
                  type="password"
                  autoComplete="off"
                  className={input}
                  placeholder={credential.baseUrl === baseUrl && credential.key ? '已设置，输入可替换' : ''}
                  onChange={(e) => {
                    credential = { baseUrl, key: e.target.value.trim() }
                  }}
                />
              </label>
            </div>
            <button
              className={button}
              onClick={() => {
                credential = { baseUrl: '', key: '' }
                if (keyInput.current) {
                  keyInput.current.value = ''
                  keyInput.current.placeholder = ''
                }
              }}
            >
              清除密钥
            </button>
            <label className="block">
              学习者背景
              <textarea
                className={input}
                placeholder="例如：初中英语水平，准备出国旅行"
                value={background}
                onChange={(e) => change({ background: e.target.value })}
              />
            </label>
            <p>忠实：保留原文事实。迁移：用核心表达创作新情境。{hasSource && '每个勾选的预设生成一篇。'}</p>
            {presets.map((p, i) => (
              <div key={i} className="space-y-2 rounded-lg bg-gray-100 p-3 dark:bg-gray-700">
                <div className="flex items-center gap-2">
                  {hasSource && (
                    <input
                      aria-label={`选择${p.name}`}
                      type="checkbox"
                      checked={selected.includes(i)}
                      onChange={(e) => select(e.target.checked ? [...selected, i] : selected.filter((n) => n !== i))}
                    />
                  )}
                  <input
                    aria-label="预设名称"
                    className={`${input} min-w-0 flex-1`}
                    value={p.name}
                    onChange={(e) => edit(i, { name: e.target.value })}
                  />
                  <select
                    aria-label="改写模式"
                    className="rounded dark:bg-gray-900"
                    value={p.mode}
                    onChange={(e) => edit(i, { mode: e.target.value as Preset['mode'] })}
                  >
                    <option>忠实</option>
                    <option>迁移</option>
                  </select>
                  <button
                    className={button}
                    onClick={() => {
                      change({ presets: presets.filter((_, n) => n !== i) })
                      select(selected.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n)))
                    }}
                  >
                    删除
                  </button>
                </div>
                <textarea aria-label="提示词" className={input} value={p.prompt} onChange={(e) => edit(i, { prompt: e.target.value })} />
              </div>
            ))}
            <button
              className={button}
              onClick={() => {
                change({ presets: [...presets, { name: '新预设', mode: '忠实', prompt: '' }] })
                select([...selected, presets.length])
              }}
            >
              新增预设
            </button>
            {hasSource && (
              <textarea
                className={input}
                placeholder="本次补充要求（可选，不修改预设）"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
              />
            )}
          </fieldset>
          {(warning || error) && (
            <p role="alert" className="text-red-500">
              {warning} {error}
            </p>
          )}
          {hasSource && (
            <>
              {busy === '生成' ? (
                <button className={button} onClick={() => active.current?.abort()}>
                  取消生成
                </button>
              ) : (
                <button className={primary} disabled={!!busy} onClick={() => run()}>
                  批量生成
                </button>
              )}
              {results.map(({ preset, article, status, saved }, i) => (
                <section key={i} className="space-y-2 break-words border-t pt-3 dark:border-gray-600">
                  <p aria-live="polite">
                    {preset.name} · {preset.mode} — {status}
                  </p>
                  {article && (
                    <>
                      <input
                        className={input}
                        aria-label="生成标题"
                        readOnly={saved || !!busy}
                        value={article.title}
                        onChange={(e) => update(i, { article: { ...article, title: e.target.value } })}
                      />
                      {article.lines.map((line, n) => (
                        <div key={n}>
                          {(['en', 'zh'] as const).map((lang) => (
                            <input
                              className={input}
                              key={lang}
                              readOnly={saved || !!busy}
                              aria-label={lang + ' ' + (n + 1)}
                              value={line[lang]}
                              onChange={(e) =>
                                update(i, {
                                  article: {
                                    ...article,
                                    lines: article.lines.map((l, j) => (j === n ? { ...l, [lang]: e.target.value } : l)),
                                  },
                                })
                              }
                            />
                          ))}
                        </div>
                      ))}
                    </>
                  )}
                  {!saved && (
                    <div className="flex gap-2">
                      <button className={button} disabled={!!busy} onClick={() => run(i)}>
                        按原预设重试
                      </button>
                      {article && (
                        <button
                          className={primary}
                          disabled={!!busy || !article.title.trim() || article.lines.some((line) => !line.en.trim() || !line.zh.trim())}
                          onClick={() => save(i, article)}
                        >
                          保存此篇
                        </button>
                      )}
                    </div>
                  )}
                </section>
              ))}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
