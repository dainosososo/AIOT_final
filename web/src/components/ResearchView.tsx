import React, { useState } from 'react';
import { BookMarked, Route, Wrench } from 'lucide-react';
import { ARTICLES, SUCCESS_PATHS, TECHNIQUES } from '../data/literature';

const STATUS_BADGE: Record<string, string> = {
  採用: 'badge badge-ok',
  規劃中: 'badge badge-warn',
  候選: 'badge badge-info',
  待評估: 'badge badge-warn',
};

/** 資訊圖表：AI 技術成功路徑 → 候選技術 → 對應系統模組 */
const Infographic: React.FC = () => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gap: 12,
    }}
  >
    {SUCCESS_PATHS.map((sp) => (
      <div
        key={sp.id}
        style={{
          border: '1px solid var(--border-hairline)',
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-surface)',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11, color: 'var(--accent-ink)' }}>
            {sp.id} · {sp.module}
          </span>
          <span className="badge badge-neutral">{sp.refs.map((r) => `[${r}]`).join('')}</span>
        </div>
        <strong style={{ fontSize: 13.5 }}>{sp.technique}</strong>
        <div style={{ fontSize: 12, background: 'var(--status-ok-bg)', borderRadius: 6, padding: '5px 8px' }}>
          <b>成功路徑</b>　{sp.successPath}
        </div>
        <div style={{ fontSize: 12, background: 'var(--status-alert-bg)', borderRadius: 6, padding: '5px 8px' }}>
          <b>失敗模式</b>　{sp.failureMode}
        </div>
        <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
          證據：{sp.evidence}
        </div>
        <div style={{ fontSize: 12, background: 'var(--accent-soft)', borderRadius: 6, padding: '5px 8px' }}>
          <b>LabSteward 採用</b>　{sp.ourUse}
        </div>
      </div>
    ))}
  </div>
);

export const ResearchView: React.FC = () => {
  const [kind, setKind] = useState<'all' | 'AI' | 'Domain'>('all');
  const rows = ARTICLES.filter((a) => kind === 'all' || a.kind === kind);

  return (
    <div className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Route size={16} style={{ color: 'var(--accent)' }} />
              AI 技術成功路徑（資訊圖表）
            </h3>
            <p className="card-subtitle">
              從相關研究歸納：哪些做法讓 AI 技術成功、哪些做法會失敗，以及 LabSteward 如何採用
            </p>
          </div>
        </div>
        <div style={{ padding: 16 }}>
          <Infographic />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wrench size={16} style={{ color: 'var(--accent)' }} />
              候選技術清單
            </h3>
            <p className="card-subtitle">「採用」已實作；「規劃中」已寫入設計但尚未實作；「候選」「待評估」需實驗或補充文獻後決定</p>
          </div>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>技術</th>
                <th>用途</th>
                <th>狀態</th>
                <th>依據</th>
              </tr>
            </thead>
            <tbody>
              {TECHNIQUES.map((t) => (
                <tr key={t.name}>
                  <td>{t.name}</td>
                  <td>{t.purpose}</td>
                  <td>
                    <span className={STATUS_BADGE[t.status]}>{t.status}</span>
                  </td>
                  <td className="mono">{t.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookMarked size={16} style={{ color: 'var(--accent)' }} />
              Article Summary Table
            </h3>
            <p className="card-subtitle">AI 技術 8 篇、領域知識 4 組，欄位依課程規定</p>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['all', 'AI', 'Domain'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm ${kind === k ? 'btn-primary' : ''}`}
                onClick={() => setKind(k)}
              >
                {k === 'all' ? '全部' : k === 'AI' ? 'AI Technology' : 'Domain Know-how'}
              </button>
            ))}
          </div>
        </div>
        <div className="data-table-wrap">
          <table className="data-table" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Ref.</th>
                <th>Year</th>
                <th>Problem</th>
                <th>AI Method</th>
                <th>Domain Knowledge</th>
                <th>Dataset</th>
                <th>Findings</th>
                <th>Limitation</th>
                <th>本專題用途</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.ref}>
                  <td className="mono">{a.ref}</td>
                  <td className="mono">{a.year}</td>
                  <td>{a.problem}</td>
                  <td>{a.aiMethod}</td>
                  <td>{a.domain}</td>
                  <td>{a.dataset}</td>
                  <td>{a.findings}</td>
                  <td>{a.limitation}</td>
                  <td>{a.use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', padding: '8px 16px' }}>
          * [11] 未標示出版年份，文中引用 2026 年資料。
        </p>
      </div>
    </div>
  );
};
