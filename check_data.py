#!/usr/bin/env python3
"""驚喜製造機：上線前資料檢查
用法：python check_data.py [題庫.xlsx] [districts.geojson] [audio 資料夾]
需要：pip install pandas openpyxl"""
import sys, re, json, os, unicodedata, collections
import pandas as pd

xlsx = sys.argv[1] if len(sys.argv) > 1 else '驚喜製造機題庫.xlsx'
geo = sys.argv[2] if len(sys.argv) > 2 else 'districts.geojson'
audio = sys.argv[3] if len(sys.argv) > 3 else 'audio'
norm = lambda s: str(s).replace('台', '臺').strip()
issues = 0
def warn(msg):
    global issues; issues += 1; print('⚠️ ', msg)
def warn_group(title, items, show=5):   # 同一類問題只印一行摘要（最多列出前 show 筆）
    if items:
        more = f' …等共 {len(items)} 筆' if len(items) > show else ''
        warn(f'{title}（{len(items)} 筆）：' + '、'.join(items[:show]) + more)

# ---- 邊界檔 ----
feats = json.load(open(geo, encoding='utf-8'))['features']
towns = {(norm(f['properties']['COUNTYNAME']), norm(f['properties']['TOWNNAME'])) for f in feats}
counties = sorted({c for c, _ in towns})
print(f'邊界檔：{len(feats)} 個鄉鎮市區／{len(counties)} 個縣市：{"、".join(counties)}')

# ---- 題庫（發布規則與 Code.gs 相同）----
sheets = pd.read_excel(xlsx, sheet_name=None, dtype=str)
S = lambda n: sheets[n].fillna('').apply(lambda c: c.str.strip())
poi, fact, reg = S('questionsData'), S('TripFacts'), S('RegionFacts')
reg['name'] = reg['縣市'] + reg['鄉鎮市區'] + reg['主題']
live = reg[reg['狀態'].isin(['', '通過']) & (reg['主題'] != '') & (reg['破冰問句文本'] != '') & (reg['解答與冷知識文本'] != '')]
print(f'questionsData {len(poi)} 則｜TripFacts {len(fact)} 則｜RegionFacts 共 {len(reg)} 列，會發布 {len(live)} 列，待審 {int((reg["狀態"] == "待審").sum())} 列')
if len(reg) and (reg['狀態'] == '').all():
    print('ℹ️  RegionFacts 的「狀態」全為空白＝全部會發布（目前沒有待審機制在運作）')

warn_group('狀態欄只能是空白／通過／待審', [f'{r["name"]}（{r["狀態"]}）' for _, r in reg[~reg['狀態'].isin(['', '通過', '待審'])].iterrows()])

# 縣市、鄉鎮名稱必須對得上邊界檔（台/臺 不分）
bad = []
for _, r in reg.iterrows():
    c, t = norm(r['縣市']), norm(r['鄉鎮市區'])
    if t and not c: bad.append(f'縣市空白：{t}／{r["主題"]}')
    elif c and t and (c, t) not in towns: bad.append(f'{r["縣市"]}{r["鄉鎮市區"]}')
    elif c and not t and c not in counties: bad.append(f'縣市 {r["縣市"]}')
warn_group('縣市／鄉鎮對不上邊界檔', sorted(set(bad)))

# 每個鄉鎮至少 3 則已發布
cnt = collections.Counter((norm(r['縣市']), norm(r['鄉鎮市區'])) for _, r in live.iterrows())
for c in counties:
    ts = sorted(t for cc, t in towns if cc == c)
    low = [f'{t}({cnt[(c, t)]})' for t in ts if cnt[(c, t)] < 3]
    print(f'  {c}：{len(ts) - len(low)}/{len(ts)} 個鄉鎮已有 3 則以上')
    if low: warn(f'{c} 不足 3 則的鄉鎮：' + '、'.join(low))

# name 不可重複（已播紀錄與 MP3 檔名都用 name）；含待審列一併檢查
names = [n for n in list(poi.iloc[:, 0]) + list(fact['主題']) + list(reg['name']) if n]
dups = [n for n, k in collections.Counter(names).items() if k > 1]
if dups:
    same = int(reg.duplicated(subset=['name', '破冰問句文本', '解答與冷知識文本'], keep=False).sum())
    note = f'，其中 {same} 列內容完全相同（疑似重複貼上，刪除多的即可）' if same else ''
    warn_group('name 重複，請讓主題唯一或刪除重複列' + note, dups)
warn_group('name 含檔名不能用的字元', [n for n in names if re.search(r'[\\/:*?"<>|]', n) or n.endswith(('.', ' '))])

# 文字格式與長度（建議值，不是硬規定）
long_a = [f'{r["name"]}({len(r["解答與冷知識文本"])}字)' for _, r in live.iterrows() if not 60 <= len(r['解答與冷知識文本']) <= 160]
bad_q = [f'{r["name"]}({len(r["破冰問句文本"])}字)' for _, r in live.iterrows() if not 10 <= len(r['破冰問句文本']) <= 45]
no_ans = [r['name'] for _, r in live.iterrows() if not r['解答與冷知識文本'].startswith('答案是')]
warn_group('解答字數超出 60～160（建議 80～130；約 4.5 字/秒）', long_a)
warn_group('破冰問句字數超出 10～45', bad_q)
warn_group('解答未以「答案是」開頭', no_ans)

# MP3：{name}_q.mp3 與 {name}_a.mp3（以不重複的 name 計）
base = sorted({n for n in list(poi.iloc[:, 0]) + list(fact['主題']) + list(live['name']) if n})
need = [f'{n}_{p}.mp3' for n in base for p in 'qa']
if os.path.isdir(audio):
    have = {unicodedata.normalize('NFC', f) for f in os.listdir(audio)}
    sizes = {unicodedata.normalize('NFC', f): os.path.getsize(os.path.join(audio, f)) for f in os.listdir(audio)}
    miss = [f for f in need if unicodedata.normalize('NFC', f) not in have]
    empty = [f for f in need if sizes.get(unicodedata.normalize('NFC', f), 1 << 20) < 1024]   # 檔案存在，但是空檔或過小
    print(f'MP3：需要 {len(need)} 個，缺 {len(miss)} 個，空檔或小於 1 KB {len(empty)} 個')
    warn_group('缺少的 MP3', miss)
    warn_group('MP3 是空檔或小於 1 KB（等同缺檔，需刪除後重產）', empty)
    known = {unicodedata.normalize('NFC', f) for f in need}
    warn_group('audio/ 內沒有對應題庫項目的 MP3（舊檔或改名後遺留）', sorted(f for f in have if f.endswith('.mp3') and f not in known))
else:
    print(f'MP3：找不到「{audio}」資料夾，略過檢查（不重複的內容共 {len(base)} 則，需要 {len(need)} 個）')

print('\n✅ 全部通過' if not issues else f'\n共 {issues} 類問題需要處理')
