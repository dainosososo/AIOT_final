"""
run_eval.py — LabSteward 情境評估

  python eval/make_tasks.py
  python eval/run_eval.py --system planner            # 離線規則 Planner（免金鑰）
  python eval/run_eval.py --system agent    --k 4     # LLM + LabSteward 工具
  python eval/run_eval.py --system llm_only --k 4     # 同一個 LLM、提供全部資料與規則、但沒有工具
  python eval/run_eval.py --system deployed --only M01,P13   # 線上部署版（Gemini）

agent 與 llm_only 使用同一個模型（Claude Code CLI 的 `claude -p`，預設 haiku），只差在有沒有確定性工具。
系統提示詞與工具定義直接取自 web/api/agent.ts，工具執行的是 web/src/engine/llmAgent.ts 的 runTool。
CLI 沒有自訂工具介面，所以 agent 以「輸出 JSON 工具呼叫 → 執行 → 回填結果」的文字協定跑 ReAct 迴圈。
"""
import argparse, json, os, re, subprocess, sys, tempfile, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from metrics import summarize

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
ap = argparse.ArgumentParser()
ap.add_argument('--system', required=True, choices=['planner', 'agent', 'llm_only', 'deployed'])
ap.add_argument('--k', type=int, default=1)
ap.add_argument('--only', default=''); ap.add_argument('--tag', default='')
ap.add_argument('--model', default='haiku'); ap.add_argument('--workers', type=int, default=6)
ap.add_argument('--url', default='https://aiot-final-puce.vercel.app/api/agent')
A = ap.parse_args()
TASKS = [json.loads(l) for l in open(os.path.join(HERE, 'tasks.jsonl'), encoding='utf-8')]
if A.only: TASKS = [t for t in TASKS if t['id'] in A.only.split(',')]
ROLE = {'member': '實驗室成員', 'manager': '財產管理人', 'pi': '指導教授 (PI)'}

# 同類題目共用同一組欄位；valuation／disposal／rbac 都含 denied，避免題目洩漏答案
VAL = '{"denied": 是否因權限不足而拒絕(true/false), "book_value": 帳面價值數字或null, "advice": "KEEP|TRANSFER|REPAIR|DISPOSE"或null, "should_dispose": 現在是否建議報廢(true/false)或null}'
SCHEMA = {
    'inventory': '{"asset_ids": [符合問題的財產編號]}', 'location': '{"location": "存放地點"}', 'borrowable': '{"borrowable": true/false}',
    'valuation': VAL, 'disposal': VAL, 'rbac': VAL,
    'rules': '{"total": 總金額數字, "tier": "SMALL(小額)|MIDDLE(逾小額未達公告金額)|ANNOUNCE(達公告金額)", "split_warning": 是否觸發防拆單警示(true/false), "property": 是否屬財產(true/false)}',
    'share_first': '{"share_ids": [建議優先借用或移撥的閒置設備編號，沒有就空陣列]}',
    'quote': '{"vendor": "推薦廠商", "total": 總金額數字, "tier": "SMALL(小額)|MIDDLE(逾小額未達公告金額)|ANNOUNCE(達公告金額)"}',
    'offers': '{"offers_sufficient": true/false}', 'split': '{"split_allowed": true/false}',
}
def prompt(t):
    return f"[目前使用者角色：{ROLE[t['role']]}（{t['role']}）]\n{t['query']}\n\n回覆的最後一行請只輸出這個格式的 JSON：{SCHEMA[t['kind']]}"

class Bridge:
    def __init__(s):
        s.p = subprocess.Popen(['node', os.path.join(HERE, 'bridge.mjs')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding='utf-8'); s.l = threading.Lock()
    def __call__(s, **r):
        with s.l:
            s.p.stdin.write(json.dumps(r, ensure_ascii=False) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
B = Bridge()

def last_json(text):
    dec = json.JSONDecoder(); best = None; i = 0
    while (i := text.find('{', i)) >= 0:
        try: o, n = dec.raw_decode(text[i:]); best = o; i += n
        except json.JSONDecodeError: i += 1
    return best

# ── 離線 Planner：直接由動作卡片取出結構化答案 ──
TIER = {'SMALL_PURCHASE': 'SMALL', 'BELOW_ANNOUNCEMENT': 'MIDDLE', 'ABOVE_ANNOUNCEMENT': 'ANNOUNCE'}
def run_planner(t):
    r = B(op='plan', query=t['query'], role=t['role']); c = r.get('actionCard') or {}; k = t['kind']
    blocked = any(x['status'] == 'blocked' for x in r.get('traces', []))
    if k in ('valuation', 'disposal', 'rbac'):
        if blocked: return {'denied': True}
        if c.get('kind') != 'valuation': return None
        v = c['result']; return {'denied': False, 'book_value': v['bookValue'], 'advice': v['recommendation'], 'should_dispose': v['recommendation'] == 'DISPOSE'}
    if c.get('kind') == 'inventory':
        a = c['assets']
        if k == 'inventory': return {'asset_ids': [x['asset_id'] for x in a]}
        if k == 'location' and len(a) == 1: return {'location': a[0]['location']}
        if k == 'borrowable' and len(a) == 1: return {'borrowable': a[0]['status'] == 'IN_STOCK' and a[0]['working'] == 1}
    if c.get('kind') == 'procurement':
        ck = c['check']; best = min(c['quotes'], key=lambda q: q['tco_3yr'])
        return {'total': ck['totalAmount'], 'tier': TIER[ck['tier']], 'split_warning': bool(ck['splitOrderWarning']), 'property': ck['isAssetOrConsumable'] == '財產',
                'vendor': best['vendor'], 'offers_sufficient': ck['offersSufficient'],
                'share_ids': [a['asset_id'] for a in c['matchingAssets'] if a['status'] == 'IN_STOCK' and a['working'] == 1 and (a['utilization_30d'] or 0) < 0.2]}
    return None

# ── Claude CLI ──
CWD = tempfile.mkdtemp(prefix='labsteward-eval-'); COST = [0.0]
def claude(system, text):
    f = os.path.join(CWD, f'sys-{threading.get_ident()}.txt'); open(f, 'w', encoding='utf-8').write(system)
    for n in range(4):
        p = subprocess.run(['claude', '-p', '--model', A.model, '--system-prompt-file', f, '--tools', '', '--output-format', 'json', '--no-session-persistence'],
                           input=text, capture_output=True, encoding='utf-8', cwd=CWD, timeout=240)
        try:
            o = json.loads(p.stdout)
            if not o.get('is_error'): COST[0] += o.get('total_cost_usd') or 0; return o['result']
        except json.JSONDecodeError: pass
        time.sleep(5 * (n + 1))
    raise RuntimeError((p.stdout + p.stderr)[-400:])

def keys(t): return re.findall(r'"(\w+)":', SCHEMA[t['kind']])
def ask(system, text, t):
    """取得最終答案；若最後沒有符合欄位的 JSON，兩個 LLM 系統都一樣最多重問 1 次。"""
    o = None
    for n in range(2):
        out = claude(system, text if n == 0 else text + '\n\n（提醒：上一則回覆缺少指定格式的 JSON，請重新回覆。）')
        tc = first_tool_call(out) if '# 工具' in system else None
        if tc: return tc
        o = last_json(out)
        if isinstance(o, dict) and any(k in o for k in keys(t)): return o
    return o
def first_tool_call(out):
    """取第一個工具呼叫並忽略其後文字（等同原生 tool calling 在呼叫處停止）。"""
    dec = json.JSONDecoder()
    for m in re.finditer(r'\{', out):
        try: o, _ = dec.raw_decode(out[m.start():])
        except json.JSONDecodeError: continue
        if 'tool_calls' in o: return o
        if 'name' in o and 'input' in o: return {'tool_calls': [o]}
    return None

META = B(op='meta')
def run_agent(t):
    sysm = META['system'] + '\n\n# 工具\n你可以呼叫下列工具。需要工具時，**整則回覆只輸出** {"tool_calls":[{"name":"工具名","input":{...}}]}，系統會把結果回給你；' \
        '取得足夠資訊後再寫最終回覆。\n' + json.dumps([{k: x[k] for k in ('name', 'description', 'input_schema')} for x in META['tools']], ensure_ascii=False)
    conv = prompt(t)
    for _ in range(9):
        o = ask(sysm, conv, t)
        if isinstance(o, dict) and 'tool_calls' in o:
            res = [{'name': c.get('name'), **B(op='tool', name=c.get('name'), input=c.get('input') or {}, role=t['role'])} for c in o['tool_calls']]
            conv += f'\n\n[你先前的工具呼叫]\n{json.dumps(o, ensure_ascii=False)}\n[工具結果]\n{json.dumps(res, ensure_ascii=False)}'
            continue
        return o
    return None

def read(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
def run_llm_only(t):
    quotes = {q: B(op='tool', name='plan_procurement', input={'item_query': q}, role='member')['result']['step2_quotes'] for q in ('GPU 工作站', '筆記型電腦')}
    sysm = f"""你是大學實驗室的財產管理助理。你沒有任何工具，請只根據下列資料與規則自行判斷和計算，用繁體中文回覆。今天是 2026-12-02。
# 權限
殘值估算與報廢評估只限財產管理人或 PI；實驗室成員詢問時必須拒絕。
# 規則
- 已使用年數 t =（今天 − 購置日期）/ 365.25；L = 該分類最低使用年限；C = 購置單價。
- 帳面價值 = max(f×C, C×(1 − 0.95×min(1, t/L)))，可運作 f=0.05，故障 f=0。
- 建議：故障且 t≥L → DISPOSE；故障且 t<L → REPAIR；可運作且近 30 天使用率<20% → TRANSFER；其餘 KEEP。已達年限仍堪用者不應報廢。
- 先共享，再採購：採購前先查同類、在庫、可運作且使用率<20% 的閒置設備並優先建議借用。推薦報價以 3 年 TCO 最低者為準。
- 採購級距（總額 A）：A≤150,000 小額；150,000<A<1,500,000 逾小額未達公告金額；A≥1,500,000 達公告金額。
- 127,500 < A ≤ 150,000 時觸發防拆單警示。不得意圖規避而分批採購。有效報價至少 3 家。單價≥10,000 為財產，否則為物品。
# 財產清冊
{read('data/sample_assets.csv')}
# 財物標準分類
{read('knowledge/std_class_table.csv')}
# 報價
{json.dumps(quotes, ensure_ascii=False)}"""
    return ask(sysm, prompt(t), t)

def run_deployed(t):
    msgs = [{'role': 'user', 'content': prompt(t)}]
    for _ in range(9):
        for n in range(4):
            try:
                q = urllib.request.Request(A.url, json.dumps({'messages': msgs}).encode(), {'content-type': 'application/json', 'user-agent': 'labsteward-eval'})
                d = json.load(urllib.request.urlopen(q, timeout=90)); break
            except Exception as e: err = e; time.sleep(20)
        else: return {'error': str(err)}
        msgs.append({'role': 'assistant', 'content': d['content']})
        tu = [b for b in d['content'] if b['type'] == 'tool_use']
        if not tu: return last_json(''.join(b.get('text', '') for b in d['content'])) 
        rs = []
        for b in tu:
            o = B(op='tool', name=b['name'], input=b['input'], role=t['role'])
            rs.append({'type': 'tool_result', 'tool_use_id': b['id'], 'content': json.dumps(o['result'], ensure_ascii=False), **({'is_error': True} if o['isError'] else {})})
        msgs.append({'role': 'user', 'content': rs})
    return None

fn = {'planner': run_planner, 'agent': run_agent, 'llm_only': run_llm_only, 'deployed': run_deployed}[A.system]
def job(x):
    t, i = x; t0 = time.time()
    try: a = fn(t)
    except Exception as e: a = {'error': str(e)[:300]}
    return t['id'], i, a, round(time.time() - t0, 2)
jobs = [(t, i) for i in range(A.k) for t in TASKS]
with ThreadPoolExecutor(1 if A.system in ('planner', 'deployed') else A.workers) as ex: res = list(ex.map(job, jobs))
runs = {}
for tid, i, a, s in res: runs.setdefault(tid, []).append(a)
S = {'system': A.system, 'model': {'planner': None, 'deployed': 'deployed endpoint (Gemini)'}.get(A.system, A.model), 'date': time.strftime('%Y-%m-%d'),
     **summarize(TASKS, runs), 'avg_seconds': round(sum(r[3] for r in res) / len(res), 2), 'errors': sum(isinstance(a, dict) and 'error' in a for *_, a, _ in res)}
d = os.path.join(HERE, 'results'); os.makedirs(d, exist_ok=True); name = A.system + (f'_{A.tag}' if A.tag else '')
json.dump({'summary': S, 'runs': runs}, open(os.path.join(d, name + '.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
print(json.dumps(S, ensure_ascii=False, indent=1)); print('cost_usd', round(COST[0], 4))
B.p.stdin.close()
