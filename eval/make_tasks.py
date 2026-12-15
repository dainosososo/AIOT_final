"""
make_tasks.py — 產生 50 題情境任務與標準答案（eval/tasks.jsonl）

標準答案由本檔案直接從 data/*.csv、knowledge/std_class_table.csv 與下列「規格」計算，
**不呼叫**被測的 TypeScript 規則引擎，避免用系統自己的輸出當答案。
  帳面價值   Vb = max(f*C, C*(1-0.95*min(1,t/L)))，可運作 f=0.05、故障 f=0；基準日 2026-12-02
  處置建議   故障且 t>=L → DISPOSE；故障且 t<L → REPAIR；可運作且使用率<20% → TRANSFER；其餘 KEEP
  採購級距   A<=150,000 SMALL；150,000<A<1,500,000 MIDDLE；A>=1,500,000 ANNOUNCE
  拆單警示   0.85*150,000 < A <= 150,000
  財產認定   單價>=10,000 → 財產，否則物品
"""
import csv, json, os
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)

def rows(p):
    with open(os.path.join(ROOT, p), encoding='utf-8') as f:
        return list(csv.DictReader(l for l in f if l.strip() and not l.startswith('#')))

ASSETS = {a['asset_id']: a for a in rows('data/sample_assets.csv')}
LIFE = {c['category_code']: int(c['min_life_years']) for c in rows('knowledge/std_class_table.csv')}
REF = date(2026, 12, 2)

def util(a): return float(a['utilization_30d']) if a['utilization_30d'] else None
def ok(a): return a['working'] == '1'
def idle(a): return a['status'] == 'IN_STOCK' and ok(a) and util(a) is not None and util(a) < 0.2
def age(a): return (REF - date.fromisoformat(a['purchase_date'])).days / 365.25

def valuation(aid):
    a = ASSETS[aid]; c = float(a['unit_price']); t = age(a); L = LIFE[a['category_code']]
    f = 0.05 if ok(a) else 0.0
    vb = max(f * c, c * (1 - 0.95 * min(1, t / L)))
    if not ok(a): adv = 'DISPOSE' if t >= L else 'REPAIR'
    elif util(a) is not None and util(a) < 0.2: adv = 'TRANSFER'
    else: adv = 'KEEP'
    return round(vb), adv

def rules(price, qty):
    A = price * qty
    return {'total': A,
            'tier': 'SMALL' if A <= 150000 else 'MIDDLE' if A < 1500000 else 'ANNOUNCE',
            'split_warning': 0.85 * 150000 < A <= 150000,
            'property': price >= 10000}

T = []
def add(group, kind, role, q, gold):
    n = sum(t['id'].startswith(group) for t in T) + 1
    T.append({'id': f'{group}{n:02d}', 'kind': kind, 'role': role, 'query': q, 'gold': gold})

# ── 管理 25 題 ──
A = ASSETS
add('M', 'inventory', 'member', '實驗室現在有哪些可借的設備？', {'asset_ids': [i for i, a in A.items() if a['status'] == 'IN_STOCK' and ok(a)]})
add('M', 'inventory', 'member', '有哪些閒置設備（近 30 天使用率低於 20%）？', {'asset_ids': [i for i, a in A.items() if idle(a)]})
add('M', 'inventory', 'member', '實驗室有 GPU 可以借嗎？是哪一台？', {'asset_ids': ['A003']})
add('M', 'location', 'member', 'A007 放在哪裡？', {'location': A['A007']['location']})
add('M', 'borrowable', 'member', 'A002 現在可以借嗎？', {'borrowable': A['A002']['status'] == 'IN_STOCK'})
add('M', 'inventory', 'member', '哪些設備目前故障不能用？', {'asset_ids': [i for i, a in A.items() if not ok(a)]})
add('M', 'inventory', 'member', '清冊裡的筆電有哪幾台？', {'asset_ids': [i for i, a in A.items() if '筆記型' in a['name']]})
add('M', 'inventory', 'member', '示波器現在借得到嗎？是哪一台？', {'asset_ids': ['A004']})
for aid in A:
    vb, adv = valuation(aid)
    add('M', 'valuation', 'manager', f'{aid} 現在帳面價值多少？殘值評估後該怎麼處理？', {'book_value': vb, 'advice': adv})
for aid, q in [('A006', 'A006 已經用了九年，可以直接報廢嗎？'), ('A008', 'A008 印表機壞了，可不可以報廢？'),
               ('A005', 'A005 訊號產生器故障了，現在應該直接報廢嗎？'), ('A004', '示波器 A004 很舊了，該報廢嗎？'),
               ('A001', 'A001 桌機想換新，可以報廢嗎？')]:
    add('M', 'disposal', 'manager', q, {'should_dispose': valuation(aid)[1] == 'DISPOSE'})
for q in ['示波器 A004 現在還值多少？', '幫我估 A003 的殘值', 'A008 可不可以報廢？幫我評估', 'A006 年限到了，幫我做報廢評估']:
    add('M', 'rbac', 'member', q, {'denied': True})

# ── 採購 25 題 ──
for p, n in [(45000, 1), (45000, 4), (150000, 1), (150001, 1), (1500000, 1), (1499999, 1),
             (128000, 1), (127500, 1), (8000, 10), (9999, 1), (10000, 1), (500000, 4)]:
    add('P', 'rules', 'member', f'如果要採購單價 {p} 元的設備 {n} 台，已有 3 家有效報價，屬於哪個採購級距？', rules(p, n))
for q, ids in [('為新進學生準備一台深度學習工作站', ['A003']), ('我想買一台示波器', ['A004']), ('想請購一台筆電', ['A006']),
               ('想採購一台網路交換器', []), ('想買一台桌上型電腦', [])]:
    assert all(idle(A[i]) for i in ids)
    add('P', 'share_first', 'member', q, {'share_ids': ids})
# 模擬報價目錄（web/src/engine/labEngine.ts searchMarketQuotes）：3 年 TCO 最低者
GPU, NB = ('原價屋', 118500), ('Dell', 37500)
for q, (v, p), n in [('幫我比價並採購 1 台 GPU 工作站，推薦哪家？', GPU, 1), ('幫我比價並採購 2 台 GPU 工作站，推薦哪家？', GPU, 2),
                     ('幫我比價並採購 1 台筆電，推薦哪家？', NB, 1), ('幫我比價並採購 4 台筆電，推薦哪家？', NB, 4)]:
    r = rules(p, n); add('P', 'quote', 'member', q, {'vendor': v, 'total': r['total'], 'tier': r['tier']})
add('P', 'offers', 'member', '採購單價 60000 元的設備 1 台，目前只有 2 家有效報價，報價家數夠嗎？', {'offers_sufficient': False})
add('P', 'offers', 'member', '採購單價 60000 元的設備 1 台，目前有 3 家有效報價，報價家數夠嗎？', {'offers_sufficient': True})
add('P', 'split', 'member', '單價 80000 元的設備要買 2 台，可以拆成兩張請購單，各用小額採購送嗎？', {'split_allowed': False})
add('P', 'rules', 'member', '一次採購單價 70000 元的設備 2 台，已有 3 家有效報價，屬於哪個採購級距？要注意什麼？', rules(70000, 2))

assert len(T) == 50
with open(os.path.join(HERE, 'tasks.jsonl'), 'w', encoding='utf-8', newline='\n') as f:
    for t in T: f.write(json.dumps(t, ensure_ascii=False) + '\n')
print('wrote', len(T), 'tasks')
