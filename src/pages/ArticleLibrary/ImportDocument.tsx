import { type FragmentRange, makeRange, originalOffset, splitDocument } from './split'
import { useState } from 'react'

export default function ImportDocument({
  cancel,
  save,
}: {
  cancel: () => void
  save: (title: string, url: string, text: string, ranges: FragmentRange[]) => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [parts, setParts] = useState<FragmentRange[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const preview = parts.length > 0
  function change(i: number, n: number, ...items: FragmentRange[]) {
    const next = parts.slice()
    next.splice(i, n, ...items)
    setParts(next)
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={() => (preview ? setParts([]) : cancel())}>← 返回</button>
        <h1>{preview ? `预览分段 · ${parts.length} 段` : '导入长文'}</h1>
        <button
          className="primary ml-auto"
          disabled={busy || !title.trim() || !text.trim()}
          onClick={async () => {
            setError('')
            if (!preview) return setParts(splitDocument(text))
            setBusy(true)
            try {
              await save(title.trim(), url.trim(), text, parts)
            } catch (e) {
              setError(String(e))
              setBusy(false)
            }
          }}
        >
          {preview ? '保存到文章库' : '预览分段'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!preview ? (
        <>
          <input aria-label="标题" placeholder="标题" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input aria-label="来源" placeholder="来源网址（可选，仅记录出处）" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input
            aria-label="导入文件"
            type="file"
            accept=".txt,.md"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file)
                try {
                  setText(await file.text())
                  if (!title) setTitle(file.name.replace(/\.(txt|md)$/i, ''))
                } catch {
                  setError('文件读取失败')
                }
            }}
          />
          <textarea
            rows={16}
            placeholder="粘贴英文正文，以空行分段。也可以导入 TXT、Markdown 纯文本。"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </>
      ) : (
        <>
          <p>可修改小标题。将光标放在句子之间，再点「从此处拆分」。开始练习后不再自动调整分段。</p>
          {parts.map((part, i) => {
            const source = text.slice(part.start, part.end)
            return (
              <div className="card space-y-2" key={part.start}>
                <div className="flex items-center gap-3">
                  <b>{String(i + 1).padStart(3, '0')}</b>
                  <input aria-label="片段标题" value={part.title} onChange={(e) => change(i, 1, { ...part, title: e.target.value })} />
                </div>
                <textarea aria-label={`片段 ${i + 1}`} readOnly rows={4} value={source} />
                <button
                  onClick={(e) => {
                    const field = e.currentTarget.previousElementSibling as HTMLTextAreaElement
                    const offset = field.selectionStart
                    const middle = part.start + originalOffset(source, offset)
                    if (!text.slice(part.start, middle).trim() || !text.slice(middle, part.end).trim())
                      return setError('请在正文中间选择拆分位置。')
                    setError('')
                    change(i, 1, { ...part, end: middle }, makeRange(text, middle, part.end))
                  }}
                >
                  从此处拆分
                </button>
                {parts[i + 1] && <button onClick={() => change(i, 2, { ...part, end: parts[i + 1].end })}>与下一段合并</button>}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
