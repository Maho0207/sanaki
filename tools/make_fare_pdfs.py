#!/usr/bin/env python3
"""ワンマン区間の運賃表(三角表)を PDF にする → downloads/運賃表_<地区>.pdf

使い方: python3 tools/make_fare_pdfs.py
必要: pip install playwright && python3 -m playwright install chromium
(data/oneman.json を作り直したあとに実行してください)
"""
import asyncio, html, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda n: json.load(open(os.path.join(ROOT, 'data', n), encoding='utf-8'))
oneman, numbers = J('oneman.json'), J('station_numbers.json')
lines = {l['id']: l for l in J('network.json')['lines']}
CELL = 9  # mm

def page_html(area, part):
    idx = part['idx']
    st = [area['stations'][k] for k in idx]; n = len(st)
    fares = [[area['fares'][a][b] for b in idx] for a in idx]
    EXTRA = 9  # 駅名を書く右側の余白(マス数)
    rows = []
    for i, s in enumerate(st):
        cells = ''.join(f'<td class="{"a" if (i + j) % 2 else ""}">{fares[i][j]:,}</td>' for j in range(i))
        nos = ''.join(f'<i style="--c:{lines[x // 100]["color"]}">{x}</i>' for x in numbers.get(s['name'], []) if x // 100 in area['lines'])
        rows.append(f'<tr>{cells}<th>{s["no"]}</th><td class="nm" colspan="{n - i - 1 + EXTRA}"><b>{html.escape(s["name"])}</b>{nos}</td></tr>')
    w = max(297, (n + EXTRA) * CELL + 24); h = max(210, round(n * CELL * 1.06) + 80)
    return w, h, f'''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>
    @page {{ size: {w}mm {h}mm; margin: 10mm; }}
    body {{ font-family: 'Noto Sans CJK JP','Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif; color: #1d2733; margin: 0; }}
    h1 {{ font-size: 7mm; margin: 0 0 2mm; }} p {{ font-size: 3.2mm; margin: 0.6mm 0; }} .fic {{ color: #c92a2a; }}
    table {{ border-collapse: collapse; margin-top: 4mm; }}
    td, th {{ width: {CELL}mm; height: {CELL}mm; border: 0.2mm solid #9aa; text-align: center; padding: 0; font-size: 2.6mm; font-variant-numeric: tabular-nums; }}
    td.a {{ background: #f3f1ea; }}
    th {{ background: #f2b33d; color: #0e2a47; font-weight: 900; font-size: 3mm; }}
    td.nm {{ border: none; text-align: left; padding-left: 1.5mm; font-size: 3.3mm; white-space: nowrap; }}
    td.nm b {{ color: #0e2a47; }}
    td.nm i {{ font-style: normal; font-size: 2.4mm; border: 0.25mm solid var(--c); color: var(--c); border-radius: 0.8mm; padding: 0 0.6mm; margin-left: 1mm; }}
    .legend {{ position: absolute; right: 12mm; top: 30mm; width: 120mm; font-size: 3.4mm; border: 0.3mm solid #0e2a47; padding: 4mm; border-radius: 2mm; background: #fff; }}
    .legend b {{ color: #0e2a47; }}
    </style></head><body>
    <h1>早菜島軌道 {html.escape(area['name'])} 運賃表 {html.escape(part['label'])}(大人・普通運賃・円)</h1>
    <p>対象区間: {html.escape(' / '.join(area['sections']))}</p>
    <p>ワンマン列車をご利用の際は、乗車時に整理券をお取りください。降車時に、運賃表示器の整理券番号の運賃を運賃箱へお入れください。</p>
    <p class="fic">※ 早菜島軌道は架空の鉄道です。この運賃表は創作物で、実際に運賃が請求されることはありません。</p>
    <div class="legend"><b>見方</b><br>乗車駅と降車駅の行をさがし、上にある方の駅の黄色いマスから<b>真下</b>へ、下にある方の駅の行を<b>左</b>へたどって交わるマスが運賃です。<br>斜めの黄色いマスの数字は<b>整理券番号</b>、駅名の横の枠つき数字は<b>駅番号</b>です。</div>
    <table>{"".join(rows)}</table></body></html>'''

async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page()
        for f in os.listdir(os.path.join(ROOT, 'downloads')):
            if f.startswith('運賃表_') and f.endswith('.pdf'): os.remove(os.path.join(ROOT, 'downloads', f))
        for area in oneman['areas']:
          for part in area['parts']:
            w, h, doc = page_html(area, part)
            await pg.set_content(doc, wait_until='load')
            out = os.path.join(ROOT, 'downloads', part['file'])
            await pg.pdf(path=out, width=f'{w}mm', height=f'{h}mm', print_background=True)
            print('PDF:', part['file'], f'{len(part["idx"])}駅 {w}x{h}mm')
        await b.close()

asyncio.run(main())
