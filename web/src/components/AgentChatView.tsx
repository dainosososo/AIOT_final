import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileUp,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { Asset, ChatMessage, UserRole } from '../types';
import { formatTwd } from '../engine/labEngine';
import { downloadDisposalDoc, downloadProcurementDoc } from '../utils/docExport';

interface AgentChatViewProps {
  role: UserRole;
  messages: ChatMessage[];
  isThinking?: boolean;
  agentMode?: 'llm' | 'offline' | 'unknown';
  onSendMessage: (text: string) => void;
  onBorrowAsset: (asset: Asset) => void;
  onSubmitProcurementApproval: (itemQuery: string, quoteVendor: string, amount: number) => void;
  onSubmitDisposalApproval: (asset: Asset) => void;
  onUploadMockInvoice: () => void;
}

const QUICK_PROMPTS = [
  {
    label: 'Demo：準備深度學習工作站',
    prompt: '為新進學生準備一台深度學習工作站',
  },
  {
    label: '查詢可借用／閒置設備',
    prompt: '實驗室現在有哪些可借的設備？',
  },
  {
    label: '示波器 A004 雙軌殘值',
    prompt: '示波器 A004 現在還值多少？要修還是要換？',
  },
  {
    label: '印表機 A008 報廢檢核',
    prompt: '幫我檢查 A008 印表機可不可以報廢',
  },
];

export const AgentChatView: React.FC<AgentChatViewProps> = ({
  role,
  messages,
  isThinking = false,
  agentMode = 'unknown',
  onSendMessage,
  onBorrowAsset,
  onSubmitProcurementApproval,
  onSubmitDisposalApproval,
  onUploadMockInvoice,
}) => {
  const [input, setInput] = useState('');
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, isThinking]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isThinking) return;
    onSendMessage(input.trim());
    setInput('');
    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 60);
  };

  const toggleTrace = (msgId: string) => {
    setExpandedTraces((prev) => ({ ...prev, [msgId]: !(prev[msgId] ?? true) }));
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateRows: 'auto 1fr auto',
        height: 'calc(100vh - 54px)',
        background: 'var(--bg-canvas)',
      }}
    >
      {/* Quick Prompts Bar */}
      <div
        style={{
          padding: '10px 24px',
          borderBottom: '1px solid var(--border-hairline)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 600, marginRight: 4 }}>
          快速情境：
        </span>
        {QUICK_PROMPTS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="btn btn-sm"
            disabled={isThinking}
            onClick={() => onSendMessage(item.prompt)}
            style={{ background: 'var(--bg-canvas)' }}
          >
            <Sparkles size={12} style={{ color: 'var(--accent)' }} />
            {item.label}
          </button>
        ))}
      </div>

      {/* Messages Thread */}
      <div
        ref={scrollRef}
        style={{
          overflowY: 'auto',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          maxWidth: '980px',
          width: '100%',
          margin: '0 auto',
        }}
      >
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const traceOpen = expandedTraces[msg.id] ?? true;

          return (
            <div
              key={msg.id}
              className="animate-in"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isUser ? 'flex-end' : 'flex-start',
                gap: '8px',
              }}
            >
              {/* Message Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '11.5px',
                  color: 'var(--ink-muted)',
                }}
              >
                {!isUser && <Bot size={14} style={{ color: 'var(--accent)' }} />}
                <span style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  {isUser ? '使用者' : 'LabSteward Planner Agent'}
                </span>
                <span className="mono">{msg.timestamp}</span>
              </div>

              {/* Bubble */}
              <div
                style={{
                  maxWidth: isUser ? '72%' : '100%',
                  width: isUser ? 'auto' : '100%',
                  background: isUser ? 'var(--accent)' : 'var(--bg-surface)',
                  color: isUser ? 'var(--ink-inverse)' : 'var(--ink-primary)',
                  border: isUser ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '12px 16px',
                }}
              >
                {/* ReAct Trace */}
                {msg.traces && msg.traces.length > 0 && (
                  <div
                    style={{
                      marginBottom: '12px',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-canvas)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTrace(msg.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 11px',
                        background: 'var(--bg-subtle)',
                        border: 'none',
                        borderBottom: traceOpen ? '1px solid var(--border-hairline)' : 'none',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Cpu size={13} style={{ color: 'var(--accent)' }} />
                        ReAct 推理與工具呼叫軌跡（{msg.traces.length} 步）
                      </span>
                      {traceOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    {traceOpen && (
                      <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {msg.traces.map((t) => (
                          <div
                            key={t.id}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '92px 1fr',
                              gap: '8px',
                              fontSize: '12px',
                              alignItems: 'baseline',
                            }}
                          >
                            <span
                              className="mono"
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                color:
                                  t.status === 'blocked'
                                    ? 'var(--status-alert)'
                                    : t.status === 'warn'
                                      ? 'var(--status-warn)'
                                      : 'var(--accent-ink)',
                              }}
                            >
                              [{t.phase}]
                            </span>
                            <div style={{ color: 'var(--ink-secondary)' }}>
                              {t.toolName && (
                                <code
                                  className="mono"
                                  style={{
                                    background: 'var(--bg-subtle)',
                                    padding: '1px 5px',
                                    borderRadius: '3px',
                                    marginRight: '6px',
                                    fontSize: '11px',
                                    color: 'var(--ink-primary)',
                                  }}
                                >
                                  {t.toolName}
                                </code>
                              )}
                              <span>{t.detail}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Formatted Text */}
                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                  {msg.text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                      <strong key={idx}>{part.slice(2, -2)}</strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                </div>

                {/* Action Card: Inventory */}
                {msg.actionCard?.kind === 'inventory' && (
                  <div style={{ marginTop: '14px' }}>
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>編號</th>
                            <th>設備與規格</th>
                            <th>地點</th>
                            <th>30日使用率</th>
                            <th>狀態</th>
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {msg.actionCard.assets.map((a) => (
                            <tr key={a.asset_id}>
                              <td className="mono" style={{ fontWeight: 600 }}>{a.asset_id}</td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{a.name}</div>
                                <div style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>{a.spec}</div>
                              </td>
                              <td className="mono">{a.location}</td>
                              <td className="mono">
                                {a.utilization_30d !== null ? `${Math.round(a.utilization_30d * 100)}%` : '—'}
                              </td>
                              <td>
                                {a.status === 'IN_STOCK' && a.working === 1 ? (
                                  <span className="badge badge-ok">在庫可用</span>
                                ) : a.status === 'LENT' ? (
                                  <span className="badge badge-info">借出中</span>
                                ) : (
                                  <span className="badge badge-warn">{a.status}</span>
                                )}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={!(a.status === 'IN_STOCK' && a.working === 1)}
                                  onClick={() => onBorrowAsset(a)}
                                >
                                  借用
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Action Card: Valuation */}
                {msg.actionCard?.kind === 'valuation' && (() => {
                  const v = msg.actionCard.result;
                  return (
                    <div
                      style={{
                        marginTop: '14px',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 'var(--radius-md)',
                        padding: '14px',
                        background: 'var(--bg-canvas)',
                      }}
                    >
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          gap: '12px',
                          marginBottom: '12px',
                        }}
                      >
                        <div className="card" style={{ padding: '10px 12px' }}>
                          <div className="kpi-label">帳面價值（確定性計算）</div>
                          <div className="kpi-value mono" style={{ fontSize: '18px' }}>
                            {formatTwd(v.bookValue)}
                          </div>
                          <div className="kpi-meta">已使用 {v.ageYears} / {v.minLifeYears} 年</div>
                        </div>
                        <div className="card" style={{ padding: '10px 12px' }}>
                          <div className="kpi-label">二手市場估價區間</div>
                          <div className="kpi-value mono" style={{ fontSize: '18px', color: 'var(--accent)' }}>
                            {formatTwd(v.marketRange.median)}
                          </div>
                          <div className="kpi-meta mono">
                            {formatTwd(v.marketRange.low)} – {formatTwd(v.marketRange.high)}
                          </div>
                        </div>
                        <div className="card" style={{ padding: '10px 12px' }}>
                          <div className="kpi-label">建議處置方式</div>
                          <div style={{ marginTop: '6px' }}>
                            <span
                              className={`badge ${
                                v.recommendation === 'DISPOSE'
                                  ? 'badge-alert'
                                  : v.recommendation === 'TRANSFER'
                                    ? 'badge-warn'
                                    : 'badge-ok'
                              }`}
                            >
                              {v.recommendation}
                            </span>
                          </div>
                          <div className="kpi-meta" style={{ marginTop: '6px' }}>
                            {v.canDisposeLegally ? '符合報廢法定檢核條件' : '未達報廢條件'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => downloadDisposalDoc(v, role.toUpperCase())}
                        >
                          <Download size={13} />
                          匯出報廢評估／申請草稿 (.doc)
                        </button>
                        {v.canDisposeLegally && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={role !== 'manager'}
                            title={role !== 'manager' ? '僅財產管理人可送出報廢申請' : ''}
                            onClick={() => onSubmitDisposalApproval(v.asset)}
                          >
                            <ShieldCheck size={13} />
                            送交 PI 人工核准報廢
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Action Card: Procurement */}
                {msg.actionCard?.kind === 'procurement' && (() => {
                  const { quotes, check, matchingAssets, itemQuery } = msg.actionCard;
                  const best = [...quotes].sort((a, b) => a.tco_3yr - b.tco_3yr)[0];
                  return (
                    <div
                      style={{
                        marginTop: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      {matchingAssets.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '12px',
                            padding: '10px 14px',
                            borderRadius: 'var(--radius-md)',
                            background: 'var(--status-warn-bg)',
                            border: '1px solid var(--status-warn-border)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <AlertTriangle size={16} style={{ color: 'var(--status-warn)', flexShrink: 0 }} />
                            <div style={{ fontSize: '12.5px' }}>
                              <strong>P2 庫存比對命中：</strong>
                              {matchingAssets[0].asset_id} {matchingAssets[0].name}（{matchingAssets[0].spec}）目前在{' '}
                              {matchingAssets[0].location}，使用率僅{' '}
                              {Math.round((matchingAssets[0].utilization_30d ?? 0) * 100)}%。
                            </div>
                          </div>
                          {matchingAssets[0].status === 'IN_STOCK' && matchingAssets[0].working === 1 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => onBorrowAsset(matchingAssets[0])}
                            >
                              直接借用免採購
                              <ArrowRight size={12} />
                            </button>
                          )}
                        </div>
                      )}

                      <div className="data-table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>廠商 / 來源</th>
                              <th>正規化規格</th>
                              <th>單價</th>
                              <th>3 年 TCO</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quotes.map((q) => (
                              <tr key={q.quote_id}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{q.vendor}</div>
                                  <span className="badge badge-neutral" style={{ marginTop: 2 }}>
                                    {q.source}
                                  </span>
                                </td>
                                <td style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                                  {q.normalized_spec}
                                </td>
                                <td className="mono">{formatTwd(q.unit_price)}</td>
                                <td className="mono" style={{ fontWeight: 600, color: 'var(--accent-ink)' }}>
                                  {formatTwd(q.tco_3yr)}
                                  {q.quote_id === best.quote_id && (
                                    <span className="badge badge-ok" style={{ marginLeft: 6 }}>
                                      最佳 TCO
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span className="badge badge-info">{check.tierLabel}</span>
                          <span className="badge badge-neutral">{check.isAssetOrConsumable}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              downloadProcurementDoc(itemQuery, 1, best, quotes, check, role.toUpperCase())
                            }
                          >
                            <Download size={13} />
                            匯出 Word 採購清單 (.doc)
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() =>
                              onSubmitProcurementApproval(itemQuery, best.vendor, best.unit_price)
                            }
                          >
                            <CheckCircle2 size={13} />
                            送出採購核准單（FR-11）
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          );
        })}
        {isThinking && (
          <div
            className="animate-in"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--ink-muted)' }}
          >
            <Bot size={14} style={{ color: 'var(--accent)' }} />
            LabSteward 正在思考並呼叫工具…
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        style={{
          borderTop: '1px solid var(--border-hairline)',
          background: 'var(--bg-surface)',
          padding: '12px 24px',
        }}
      >
        <div
          style={{
            maxWidth: '980px',
            margin: '0 auto',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            className="btn"
            title="模擬上傳發票 PDF 或財產標籤照片（M1 OCR）"
            onClick={onUploadMockInvoice}
          >
            <FileUp size={15} />
            匯入發票 OCR
          </button>
          <input
            type="text"
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="輸入自然語言指令，例如：「為新進學生準備一台深度學習工作站」或「查詢閒置設備」..."
          />
          <button type="submit" className="btn btn-primary" disabled={!input.trim() || isThinking}>
            <Send size={14} />
            送出
          </button>
        </div>
        <div
          style={{
            maxWidth: '980px',
            margin: '6px auto 0',
            fontSize: '11px',
            color: 'var(--ink-muted)',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>
            <Wrench size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            確定性計算由規則引擎（rules.yaml）執行；所有帳務異動需經人工核准並寫入 Audit Log。
          </span>
          <span className="mono">
            {agentMode === 'llm'
              ? 'LLM 模式 · Claude tool calling'
              : agentMode === 'offline'
                ? '離線規則模式（LLM 未連線）'
                : 'Algorithm 1 · ReAct + Guardrail'}
          </span>
        </div>
      </form>
    </div>
  );
};
