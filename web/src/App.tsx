import React, { useMemo, useRef, useState } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import {
  BookMarked,
  BookOpen,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  MessageSquare,
  Scale,
  ShoppingCart,
  UserCheck,
} from 'lucide-react';
import { AgentChatView } from './components/AgentChatView';
import { AuditView } from './components/AuditView';
import { GuideView } from './components/GuideView';
import { InventoryView } from './components/InventoryView';
import { ProcurementView } from './components/ProcurementView';
import { ResearchView } from './components/ResearchView';
import { ValuationView } from './components/ValuationView';
import {
  INITIAL_APPROVALS,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_LENDINGS,
} from './data/seedData';
import { runPlannerAgent } from './engine/agentPlanner';
import { LlmUnavailableError, runLlmAgent } from './engine/llmAgent';
import { formatTwd, getRoleLabel } from './engine/labEngine';
import {
  ApprovalItem,
  Asset,
  AuditLogEntry,
  ChatMessage,
  LendingRecord,
  NavTab,
  UserRole,
} from './types';

function nowStr() {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('chat');
  const [role, setRole] = useState<UserRole>('manager');
  const [assets, setAssets] = useState<Asset[]>(INITIAL_ASSETS);
  const [lendings, setLendings] = useState<LendingRecord[]>(INITIAL_LENDINGS);
  const [approvals, setApprovals] = useState<ApprovalItem[]>(INITIAL_APPROVALS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [toast, setToast] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'agent',
      timestamp: '11:40',
      text: '您好！我是 **LabSteward 實驗室財產管理 AI Agent**。\n\n我可以協助您以自然語言查詢財產清冊、執行採購前「先共享再採購」庫存檢核、進行雙軌殘值估算，以及產出合規的採購／報廢草稿。\n\n請試著點擊上方的快速情境（例如 **Demo：準備深度學習工作站**），或直接輸入您的需求。',
    },
  ]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const pendingCount = useMemo(
    () => approvals.filter((a) => a.status === 'PENDING').length,
    [approvals]
  );

  const appendAudit = (entry: Omit<AuditLogEntry, 'log_id' | 'ts'>) => {
    const log_id = `AUD-2026-${String(auditLogs.length + 93).padStart(4, '0')}`;
    setAuditLogs((prev) => [{ log_id, ts: `2026-12-02 ${nowStr()}`, ...entry }, ...prev]);
  };

  // LLM 對話紀錄（含 tool_use / tool_result / thinking 區塊），與畫面上的 messages 分開保存
  const llmHistoryRef = useRef<Anthropic.Beta.BetaMessageParam[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [agentMode, setAgentMode] = useState<'llm' | 'offline' | 'unknown'>('unknown');

  const handleSendMessage = async (text: string) => {
    if (isThinking) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: nowStr(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsThinking(true);

    let reply: Omit<ChatMessage, 'id' | 'timestamp'>;
    try {
      const result = await runLlmAgent(text, { role, assets }, llmHistoryRef.current);
      llmHistoryRef.current = result.history;
      reply = result.reply;
      setAgentMode('llm');
    } catch (err) {
      // 沒有設定金鑰、離線或 LLM 錯誤時，退回原本的關鍵字規則模式，Demo 仍可運作
      const reason = err instanceof LlmUnavailableError ? err.message : String(err);
      const offline = runPlannerAgent(text, { role, assets });
      reply = {
        ...offline,
        traces: [
          {
            id: 'offline-0',
            phase: 'Guardrail',
            toolName: 'llm_fallback',
            detail: `LLM 無法使用（${reason}），改用離線關鍵字規則模式回覆。`,
            status: 'warn',
          },
          ...(offline.traces ?? []),
        ],
      };
      setAgentMode('offline');
    } finally {
      setIsThinking(false);
    }

    const agentMsg: ChatMessage = {
      id: `a-${Date.now()}`,
      timestamp: nowStr(),
      ...reply,
    };
    setMessages((prev) => [...prev, agentMsg]);
  };

  const handleBorrowAsset = (asset: Asset, borrower = 'USER005', endTs = '2026-12-30') => {
    const lendId = `LN-2026-${String(lendings.length + 2).padStart(3, '0')}`;
    const newLend: LendingRecord = {
      lend_id: lendId,
      asset_id: asset.asset_id,
      borrower,
      start_ts: '2026-12-02',
      end_ts: endTs,
      returned_ts: null,
      approved_by: role.toUpperCase(),
    };
    setLendings((prev) => [newLend, ...prev]);
    setAssets((prev) =>
      prev.map((a) => (a.asset_id === asset.asset_id ? { ...a, status: 'LENT', notes: `借用人 ${borrower}` } : a))
    );
    appendAudit({
      actor: borrower,
      role,
      intent: 'LEND',
      summary: `借用 ${asset.asset_id} ${asset.name}（歸還日 ${endTs}）`,
      evidence: [`lending#${lendId}`, '時段衝突檢查：通過'],
      decision: 'AUTO_RECORDED',
    });
    showToast(`已建立借用單 ${lendId}：${asset.asset_id} ${asset.name}`);
  };

  const handleReturnAsset = (lendId: string) => {
    const target = lendings.find((l) => l.lend_id === lendId);
    if (!target) return;
    setLendings((prev) =>
      prev.map((l) => (l.lend_id === lendId ? { ...l, returned_ts: '2026-12-02' } : l))
    );
    setAssets((prev) =>
      prev.map((a) => (a.asset_id === target.asset_id ? { ...a, status: 'IN_STOCK', notes: '已歸還在庫' } : a))
    );
    appendAudit({
      actor: role.toUpperCase(),
      role,
      intent: 'LEND',
      summary: `歸還設備 ${target.asset_id}（借用單 ${lendId}）`,
      evidence: [`lending#${lendId}`],
      decision: 'RETURNED',
    });
    showToast(`設備 ${target.asset_id} 已歸還入庫`);
  };

  const handleImportAsset = (newAsset: Omit<Asset, 'asset_id'>) => {
    const asset_id = `A${String(assets.length + 1).padStart(3, '0')}`;
    setAssets((prev) => [{ asset_id, ...newAsset }, ...prev]);
    appendAudit({
      actor: role.toUpperCase(),
      role,
      intent: 'IMPORT',
      summary: `M1 財產導入建檔：${asset_id} ${newAsset.name}（${formatTwd(newAsset.unit_price)}）`,
      evidence: [`std_class#${newAsset.category_code}`, 'OCR 發票擷取'],
      decision: 'COMMITTED',
    });
    showToast(`已導入新財產 ${asset_id} ${newAsset.name}`);
  };

  const handleSubmitProcurementApproval = (itemQuery: string, vendor: string, amount: number) => {
    const id = `APR-2026-${String(approvals.length + 15).padStart(3, '0')}`;
    const item: ApprovalItem = {
      id,
      type: 'purchase_commit',
      title: `採購申請：${itemQuery}`,
      requester: role === 'pi' ? 'PI001' : 'USER001',
      requesterRole: role,
      createdAt: `2026-12-02 ${nowStr()}`,
      amountTwd: amount,
      summary: `選定廠商：${vendor}｜預估金額 ${formatTwd(amount)}。已完成 P2 庫存查核與 P3 三家比價。`,
      ruleChecks: [
        amount <= 150000 ? '小額採購門檻（≤ NT$150,000）' : '逾小額採購（須附價格分析）',
        'P2 庫存查核已執行',
        'P3 有效報價 ≥ 3 筆',
      ],
      citations: ['knowledge/rules.yaml#procurement', '《政府採購法》第14條'],
      status: 'PENDING',
    };
    setApprovals((prev) => [item, ...prev]);
    appendAudit({
      actor: item.requester,
      role,
      intent: 'PROCURE',
      summary: `送出採購核准單 ${id}：${itemQuery}（${formatTwd(amount)}）`,
      evidence: [id, 'rules.yaml#procurement'],
      decision: 'PENDING_PI_APPROVAL',
    });
    showToast(`已送出採購核准單 ${id}，等待 PI 審核`);
  };

  const handleSubmitDisposalApproval = (asset: Asset) => {
    const id = `APR-2026-${String(approvals.length + 15).padStart(3, '0')}`;
    const item: ApprovalItem = {
      id,
      type: 'disposal_commit',
      title: `報廢申請草稿：${asset.name} (${asset.asset_id})`,
      requester: 'USER002',
      requesterRole: role,
      createdAt: `2026-12-02 ${nowStr()}`,
      assetId: asset.asset_id,
      summary: `申請報廢 ${asset.asset_id}（${asset.spec}），已通過 M3 雙軌殘值與 M4 法定最低年限檢核。`,
      ruleChecks: [
        `財物分類 ${asset.category_code} 年限檢核通過`,
        'FR-11 需 PI 人工核准方可變更帳務狀態',
      ],
      citations: [`knowledge/std_class_table.csv#${asset.category_code}`, '《國有公用財產管理手冊》第66點'],
      status: 'PENDING',
    };
    setApprovals((prev) => [item, ...prev]);
    setAssets((prev) =>
      prev.map((a) => (a.asset_id === asset.asset_id ? { ...a, status: 'PENDING_DISPOSAL' } : a))
    );
    appendAudit({
      actor: 'USER002',
      role,
      intent: 'DISPOSE',
      summary: `送出報廢核准單 ${id}：${asset.asset_id} ${asset.name}`,
      evidence: [id, `std_class#${asset.category_code}`],
      decision: 'PENDING_PI_APPROVAL',
    });
    showToast(`已送出報廢核准單 ${id}，等待 PI 審核`);
  };

  const handleDecideApproval = (id: string, decision: 'APPROVED' | 'REJECTED', note: string) => {
    const target = approvals.find((a) => a.id === id);
    if (!target) return;

    setApprovals((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              status: decision,
              reviewedBy: 'PI001',
              reviewedAt: `2026-12-02 ${nowStr()}`,
              reviewNote: note,
            }
          : a
      )
    );

    if (target.type === 'disposal_commit' && target.assetId) {
      setAssets((prev) =>
        prev.map((a) =>
          a.asset_id === target.assetId
            ? { ...a, status: decision === 'APPROVED' ? 'DISPOSED' : 'IN_STOCK' }
            : a
        )
      );
    }

    appendAudit({
      actor: 'PI001',
      role: 'pi',
      intent: 'APPROVAL',
      summary: `${decision === 'APPROVED' ? '核准' : '退回'} ${id}：${target.title}`,
      evidence: [id, `意見：${note}`],
      decision,
    });
    showToast(`${id} 已${decision === 'APPROVED' ? '核准生效' : '退回'}`);
  };

  const handleUploadMockInvoice = () => {
    handleSendMessage('請幫我查詢目前有哪些閒置設備？');
    showToast('提示：可至「財產清冊與借用 → M1 財產導入」進行發票 OCR 建檔');
  };

  const navItems: { id: NavTab; label: string; module: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'chat', label: 'Agent 對話工作台', module: '③ ReAct', icon: <MessageSquare size={16} /> },
    { id: 'inventory', label: '財產清冊與借用', module: 'M1 · M2', icon: <Boxes size={16} /> },
    { id: 'procurement', label: '採購與比價精靈', module: 'P1 – P4', icon: <ShoppingCart size={16} /> },
    { id: 'valuation', label: '殘值與報廢評估', module: 'M3 · M4', icon: <Scale size={16} /> },
    {
      id: 'audit',
      label: '人工核准與稽核',
      module: '⑦ · ⑧',
      icon: <ClipboardCheck size={16} />,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { id: 'research', label: '相關研究與技術路徑', module: 'Related Work', icon: <BookMarked size={16} /> },
    { id: 'guide', label: '使用說明與權限', module: 'Guide', icon: <BookOpen size={16} /> },
  ];

  const currentNav = navItems.find((n) => n.id === activeTab)!;

  return (
    <div className="app-shell">
      {/* Left Navigation Rail */}
      <aside className="nav-rail">
        <div>
          <div className="brand-header">
            <div className="brand-mark">
              <Cpu size={17} />
            </div>
            <div>
              <div className="brand-title">LabSteward</div>
              <div className="brand-sub">實驗室財產管理 AI Agent</div>
            </div>
          </div>

          <div className="nav-section-label">系統模組</div>
          <nav className="nav-list">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="nav-item-left">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined ? (
                  <span className="nav-badge">{item.badge}</span>
                ) : (
                  <span className="mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                    {item.module}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* RBAC Role Switcher */}
        <div className="role-panel">
          <div className="role-label">
            <span>RBAC 角色切換</span>
            <UserCheck size={12} />
          </div>
          <div className="role-buttons">
            {(['member', 'manager', 'pi'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`role-btn ${role === r ? 'active' : ''}`}
                onClick={() => setRole(r)}
              >
                <span>{getRoleLabel(r)}</span>
                <span className="role-tag">{r.toUpperCase()}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="main-column">
        <header className="top-bar">
          <div className="top-bar-title">
            <h1>{currentNav.label}</h1>
            <span className="module-chip">{currentNav.module}</span>
          </div>
          <div className="top-bar-actions">
            <span className="badge badge-neutral">
              目前身份：{getRoleLabel(role)}
            </span>
            {pendingCount > 0 && activeTab !== 'audit' && (
              <button type="button" className="btn btn-sm" onClick={() => setActiveTab('audit')}>
                待核准項目 ({pendingCount})
              </button>
            )}
          </div>
        </header>

        {activeTab === 'chat' ? (
          <AgentChatView
            role={role}
            messages={messages}
            isThinking={isThinking}
            agentMode={agentMode}
            onSendMessage={handleSendMessage}
            onBorrowAsset={(a) => handleBorrowAsset(a)}
            onSubmitProcurementApproval={handleSubmitProcurementApproval}
            onSubmitDisposalApproval={handleSubmitDisposalApproval}
            onUploadMockInvoice={handleUploadMockInvoice}
          />
        ) : (
          <div className="view-scroll">
            {activeTab === 'inventory' && (
              <InventoryView
                role={role}
                assets={assets}
                lendings={lendings}
                onBorrowAsset={handleBorrowAsset}
                onReturnAsset={handleReturnAsset}
                onImportAsset={handleImportAsset}
              />
            )}
            {activeTab === 'procurement' && (
              <ProcurementView
                role={role}
                assets={assets}
                onBorrowAsset={(a) => handleBorrowAsset(a)}
                onSubmitProcurementApproval={handleSubmitProcurementApproval}
              />
            )}
            {activeTab === 'valuation' && (
              <ValuationView
                role={role}
                assets={assets}
                onSubmitDisposalApproval={handleSubmitDisposalApproval}
              />
            )}
            {activeTab === 'audit' && (
              <AuditView
                role={role}
                approvals={approvals}
                auditLogs={auditLogs}
                onDecideApproval={handleDecideApproval}
              />
            )}
            {activeTab === 'research' && <ResearchView />}
            {activeTab === 'guide' && (
              <GuideView
                role={role}
                onSwitchRole={setRole}
                onNavigate={setActiveTab}
              />
            )}
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className="animate-in"
          style={{
            position: 'fixed',
            right: '24px',
            bottom: '24px',
            background: 'var(--ink-primary)',
            color: 'var(--ink-inverse)',
            padding: '10px 16px',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-popover)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            zIndex: 50,
          }}
        >
          <CheckCircle2 size={15} style={{ color: 'oklch(0.75 0.14 155)' }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
