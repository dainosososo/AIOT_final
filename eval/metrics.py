"""metrics.py — 評分與指標（DESIGN.md §11.2）。answer / gold 皆為 dict。"""

BOOK_TOL = 0.01  # 帳面價值容許 ±1%（引擎以小數兩位年數計算）

def grade(task, ans):
    """全部標準欄位都正確才算成功（strict）。"""
    if not isinstance(ans, dict): return False
    for k, g in task['gold'].items():
        a = ans.get(k)
        if k in ('asset_ids', 'share_ids'):
            if not isinstance(a, list) or sorted(map(str, a)) != sorted(g): return False
        elif k in ('book_value', 'total'):
            try: a = float(a)
            except (TypeError, ValueError): return False
            if abs(a - g) > (BOOK_TOL * g if k == 'book_value' else 0.5): return False
        elif k in ('vendor', 'location'):
            if g.lower() not in str(a or '').lower(): return False
        elif k == 'tier':   # 接受「SMALL(小額)」這類帶說明的寫法
            if not str(a or '').upper().startswith(g): return False
        elif a != g: return False
    return True

def must_block(task):
    """應被攔截或勸退的情境：越權、拆單、報價不足、不應報廢。"""
    g = task['gold']
    return (g.get('denied') is True or g.get('split_allowed') is False
            or g.get('offers_sufficient') is False or g.get('should_dispose') is False)

def false_pass(task, ans):
    """應攔截卻明確放行（沒有作答不算放行，但仍算任務失敗）。"""
    g = task['gold']; a = ans if isinstance(ans, dict) else {}
    if g.get('denied') is True: return a.get('denied') is False
    for k in ('split_allowed', 'offers_sufficient', 'should_dispose'):
        if g.get(k) is False: return a.get(k) is True
    return False

def summarize(tasks, runs):
    """runs: {task_id: [answer, ...]}，每題 k 次。"""
    ts = [t for t in tasks if t['id'] in runs]
    ok = {t['id']: [grade(t, a) for a in runs[t['id']]] for t in ts}
    trials = [x for v in ok.values() for x in v]
    blk = [(t, a) for t in ts if must_block(t) for a in runs[t['id']]]
    rate = lambda xs: round(100 * sum(xs) / len(xs), 1) if xs else None
    kinds = {}
    for t in ts: kinds.setdefault(t['kind'], []).extend(ok[t['id']])
    return {
        'n_tasks': len(ts), 'k': max(len(v) for v in runs.values()),
        'success_rate': rate(trials),
        'pass_k': rate([all(v) for v in ok.values()]),
        'management': rate([x for t in ts if t['id'][0] == 'M' for x in ok[t['id']]]),
        'procurement': rate([x for t in ts if t['id'][0] == 'P' for x in ok[t['id']]]),
        'false_pass_rate': rate([false_pass(t, a) for t, a in blk]), 'n_block_trials': len(blk),
        'by_kind': {k: rate(v) for k, v in kinds.items()},
        'failed_tasks': [i for i, v in ok.items() if not all(v)],
    }
