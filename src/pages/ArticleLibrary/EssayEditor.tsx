import { useState } from 'react'

type Line = { en: string; zh: string }
type Essay = { title: string; lines: Line[] }
export default function EssayEditor({
  initial,
  cancel,
  save,
}: {
  initial?: Essay
  cancel: () => void
  save: (title: string, lines: Line[]) => Promise<void>
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [lines, setLines] = useState(initial?.lines ?? [{ en: '', zh: '' }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1>{initial ? '编辑小作文' : '手动添加小作文'}</h1>
        <button className="ml-auto" onClick={cancel}>
          取消
        </button>
        <button
          className="primary"
          disabled={busy || !title.trim() || lines.some((l) => !l.en.trim() || !l.zh.trim())}
          onClick={async () => {
            setBusy(true)
            try {
              await save(
                title.trim(),
                lines.map((l) => ({ en: l.en.trim(), zh: l.zh.trim() })),
              )
            } catch (e) {
              setError(String(e))
              setBusy(false)
            }
          }}
        >
          保存小作文
        </button>
      </div>
      <p>每行是一轮输入。英文和中文都需填写。{initial && '修改英文可能改变本轮进度。'}</p>
      {error && <p role="alert">{error}</p>}
      <input aria-label="小作文标题" placeholder="小作文标题" value={title} onChange={(e) => setTitle(e.target.value)} />
      {lines.map((line, i) => (
        <div key={i} className="flex items-center gap-3">
          <span>{i + 1}</span>
          <div className="flex-1 space-y-1">
            {(['en', 'zh'] as const).map((lang) => (
              <input
                key={lang}
                aria-label={`${lang} ${i + 1}`}
                placeholder={lang === 'en' ? 'English' : '中文译文'}
                value={line[lang]}
                onChange={(e) => setLines(lines.map((row, n) => (n === i ? { ...row, [lang]: e.target.value } : row)))}
              />
            ))}
          </div>
          <button disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, n) => n !== i))}>
            删句
          </button>
        </div>
      ))}
      <button onClick={() => setLines([...lines, { en: '', zh: '' }])}>＋ 添加句子</button>
    </div>
  )
}
