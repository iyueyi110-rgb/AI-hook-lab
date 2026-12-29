"use client";

export function AdoptionBanner({ text, original, wordLimit, onEdit, onRestore, onCancel, onAdvance }: {
  text: string; original: string; wordLimit: number; onEdit: (text: string) => void;
  onRestore: () => void; onCancel: () => void; onAdvance: () => void;
}) {
  return <section aria-label="当前定稿台" className="editorial-panel mb-4 border-l-[3px] border-l-[var(--color-success)] p-4">
    <h2 className="text-sm font-bold text-[var(--color-success)]">当前定稿台</h2>
    <textarea aria-label="微调定稿字句" className="control-base mt-2 min-h-24 w-full p-3 text-sm" value={text} onChange={(event) => onEdit(event.target.value)} />
    <p className={`text-xs tabular-nums ${[...text].length > wordLimit ? "text-[var(--color-warning)]" : "text-[var(--color-muted)]"}`}>{[...text].length}/{wordLimit} 字{[...text].length > wordLimit ? " · 超出字数上限" : ""}</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <button className="button-secondary" disabled={text === original} onClick={onRestore} type="button">恢复生成原句</button>
      <button className="button-secondary" onClick={() => void navigator.clipboard.writeText(text)} type="button">复制定稿</button>
      <button className="button-secondary" onClick={onCancel} type="button">取消定稿</button>
      <button className="button-primary" onClick={onAdvance} type="button">往下推进话题 →</button>
    </div>
  </section>;
}
