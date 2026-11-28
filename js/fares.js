// 運賃(お客さま向け): 運賃計算・ワンマン区間の運賃表とダウンロード
import { D, stName, findStation, fareFor, yomiOf } from './core.js';
import { esc, $, $$, lineBadge, ensureStationDatalist, stationInput, toast, stNo, stNoList } from './ui.js';

// 全路線のキロ程による最短経路
let G = null;
function graph() {
  if (G) return G;
  G = new Map();
  for (const l of D.lines) {
    const km = D.lineKm[l.id];
    for (let i = 0; i + 1 < l.stations.length; i++) {
      const a = l.stations[i], b = l.stations[i + 1], d = Math.abs(km[i + 1] - km[i]);
      (G.get(a) || G.set(a, new Map()).get(a)).set(b, d);
      (G.get(b) || G.set(b, new Map()).get(b)).set(a, d);
    }
  }
  return G;
}
// 出発駅から全駅までの最短キロ
export function shortestFrom(a) {
  const g = graph(); const dist = new Map([[a, 0]]); const done = new Set();
  const heap = [[0, a]];
  while (heap.length) {
    heap.sort((x, y) => x[0] - y[0]);
    const [d, u] = heap.shift();
    if (done.has(u)) continue; done.add(u);
    for (const [v, w] of g.get(u) || []) if (d + w < (dist.get(v) ?? Infinity)) { dist.set(v, d + w); heap.push([d + w, v]); }
  }
  return dist;
}
export function shortestKm(a, b) {
  const g = graph(); const dist = new Map([[a, 0]]); const done = new Set();
  for (;;) {
    let u = -1, best = Infinity;
    for (const [k, v] of dist) if (!done.has(k) && v < best) { best = v; u = k; }
    if (u < 0) return null;
    if (u === b) return Math.round(best * 10) / 10;
    done.add(u);
    for (const [v, w] of g.get(u) || []) if (best + w < (dist.get(v) ?? Infinity)) dist.set(v, best + w);
  }
}

export function onemanAreas() { return D.oneman?.areas || []; }
// ワンマン列車: 特急以外の2両編成で、ワンマン区間の駅に停まる列車
let OM = null;
export function isOneman(tr) {
  if (!OM) { OM = new Set(); for (const a of onemanAreas()) for (const s of a.stations) OM.add(D.stationId[s.name]); }
  if (tr.kind === '特急') return false;
  // 機関車けん引の客車列車(8号線 天連湖〜夜越温泉など)は車掌が乗務する
  if ((D.opsByTrain[tr.n] || []).some((id) => D.opById[id]?.type === 'L')) return false;
  if (String(tr.cars).split('→')[0].trim() !== '2') return false;
  return tr.stops.some((s) => !s.b && OM.has(s.sid));
}

export function csvOf(area) {
  const st = area.stations;
  const rows = [['乗車駅＼降車駅', ...st.map((s) => s.name)]];
  st.forEach((s, i) => rows.push([s.name, ...st.map((_, j) => (i === j ? '' : area.fares[i][j]))]));
  return '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const xlsxName = (area) => `運賃表_${area.name.split(' ')[0]}.xlsx`;

// 印刷用(三角表)
export function printTriangle(area, title) {
  const st = area.stations;
  let t = '<table class="tri">';
  st.forEach((s, i) => {
    t += '<tr>' + st.slice(0, i).map((_, j) => `<td>${area.fares[i][j].toLocaleString()}</td>`).join('') + `<th>${esc(s.name)}</th></tr>`;
  });
  t += '</table>';
  const w = window.open('', '_blank');
  if (!w) { toast('ポップアップがブロックされました', 'err'); return; }
  w.document.write(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:'Noto Sans JP',sans-serif;margin:12mm;color:#1d2733} h1{font-size:16px;margin:0 0 4px} p{font-size:10px;margin:2px 0}
    .tri{border-collapse:collapse;margin-top:8px} .tri td,.tri th{border:1px solid #aaa;font-size:8px;width:26px;height:20px;text-align:center;padding:0}
    .tri th{background:#0e2a47;color:#fff;font-size:7px;writing-mode:vertical-rl;height:52px;letter-spacing:-.5px} .tri tr:nth-child(even) td{background:#f5f3ee}
    .fic{color:#c92a2a} @page{size:A4 portrait;margin:8mm}</style></head><body>
    <h1>${esc(title)}</h1><p>対象区間: ${esc(area.sections.join(' / '))}。ワンマン列車をご利用の際は、乗車時に整理券をお取りください。</p>
    <p>見方: 乗車駅と降車駅から、それぞれ左・上へたどって交わるところが運賃(円・大人)です。</p>
    <p class="fic">※ 早菜島軌道は架空の鉄道です。この運賃表は創作物で、実際に運賃が請求されることはありません。</p>${t}
    <script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}

export const pdfName = (area) => `運賃表_${area.name.split(' ')[0]}.pdf`;
export function pageFares(el, query) {
  const q = new URLSearchParams(query || '');
  const areas = onemanAreas();
  const from = q.get('from') || '';
  const fsid = findStation(from);
  const defLine = +(q.get('line') || (fsid >= 0 ? D.stationLines[fsid][0] : 1));
  el.innerHTML = `
  <div class="wrap">
    <h1 class="ph">運賃</h1>
    <div class="fiction small">早菜島軌道は架空の鉄道です。運賃・料金は創作物で、実際に請求されることはありません。</div>
    <form class="card search" id="ff">
      <h3>運賃を調べる</h3>
      <p class="small muted">出発駅と、行き先の路線を選ぶと、その路線の各駅までの運賃を一覧で表示します。</p>
      <div class="farefm">
        <label>出発駅<span>${stationInput('ffrom', fsid >= 0 ? stName(fsid) : from, '出発駅')}</span></label>
        <label>行き先の路線<select id="fline" class="inp">${D.lines.map((l) => `<option value="${l.id}" ${l.id === defLine ? 'selected' : ''}>${l.name} ${esc(l.sub)}</option>`).join('')}</select></label>
        <button class="btn primary">表示</button>
      </div>
      <div class="linepick">${D.lines.map((l) => `<button type="button" class="lp ${l.id === defLine ? 'on' : ''}" data-l="${l.id}" style="--lc:${l.color}">${lineBadge(l.id)}<span>${esc(l.sub)}</span></button>`).join('')}</div>
    </form>
    <div id="fres"></div>
    <section class="card">
      <div class="card-h"><h2>ワンマン運転区間の運賃表</h2></div>
      <p class="small">次の区間では一部の列車がワンマン運転です。<b>ワンマン列車では乗車時に整理券をお取りいただき、降車時に運賃表示器の整理券番号の運賃を運賃箱にお支払いください</b>(無人駅・駅員不在の時間帯)。</p>
      <div class="omgrid">${areas.map((a) => `<div class="omcard">
        <h3>${esc(a.name)}</h3><p class="small">${esc(a.sections.join(' / '))}<br><span class="muted">${a.stations.length}駅(整理券番号 ${a.stations[0].no}〜${a.stations.at(-1).no})</span></p>
        <div class="dlrow">
          ${(a.parts || [{ label: '', file: pdfName(a) }]).map((pt) => `<a class="btn primary" href="downloads/${encodeURIComponent(pt.file)}" target="_blank" rel="noopener">PDFで見る${pt.label && a.parts.length > 1 ? `<small>${esc(pt.label)}</small>` : ''}</a>`).join('')}
          <a class="btn" href="downloads/${encodeURIComponent(xlsxName(a))}" download>Excel</a>
          <button class="btn" data-csv="${a.id}">CSV</button>
        </div></div>`).join('')}</div>
    </section>
  </div>`;
  ensureStationDatalist();
  const go = () => {
    const p = new URLSearchParams({ from: $('#ffrom').value.trim(), line: $('#fline').value });
    if (location.hash !== '#/fares?' + p) location.hash = '#/fares?' + p; else show();
  };
  $('#ff').onsubmit = (e) => { e.preventDefault(); go(); };
  $$('.lp').forEach((b) => (b.onclick = () => { $('#fline').value = b.dataset.l; go(); }));
  $('#ffrom').addEventListener('change', () => { if (findStation($('#ffrom').value) >= 0) go(); });
  $$('[data-csv]').forEach((b) => (b.onclick = () => { const a = areas.find((x) => x.id === b.dataset.csv); download(`運賃表_${a.name.split(' ')[0]}.csv`, csvOf(a)); }));
  const omSet = new Set(areas.flatMap((a) => a.stations.map((s) => s.name)));
  function show() {
    const box = $('#fres');
    if (!from) { box.innerHTML = ''; return; }
    if (fsid < 0) { box.innerHTML = `<p class="err">「${esc(from)}」という駅は見つかりませんでした。</p>`; return; }
    const L = D.lineById[defLine]; const dist = shortestFrom(fsid);
    box.innerHTML = `<section class="card">
      <div class="card-h"><h2>${esc(stName(fsid))}${stNo(stName(fsid))} から ${lineBadge(L.id, true)} の各駅まで</h2><span class="muted small">大人・普通運賃</span></div>
      <table class="tbl farelist2"><thead><tr><th>駅番号</th><th>駅名</th><th>営業キロ</th><th>運賃</th><th></th></tr></thead><tbody>
      ${L.stations.map((sid) => {
        const name = stName(sid); const km = dist.get(sid); const self = sid === fsid;
        const no = stNoList(name).filter((n) => Math.floor(n / 100) === L.id).join('・');
        return `<tr class="${self ? 'here' : ''}"><td class="tnum"><span class="sno" style="--lc:${L.color}">${no}</span></td>
          <td><a href="#/timetable/${encodeURIComponent(name)}">${esc(name)}</a> <small class="muted">${esc(D.yomi[name] || '')}</small></td>
          <td class="tnum">${self ? '' : km == null ? '-' : km.toFixed(1) + 'km'}</td>
          <td class="tnum"><b>${self ? '出発駅' : km == null ? '-' : fareFor(km).toLocaleString() + '円'}</b></td>
          <td>${omSet.has(name) ? '<span class="oneman sm" title="ワンマン列車は整理券で乗車">ワンマン区間</span>' : ''}</td></tr>`;
      }).join('')}</tbody></table>
      <p class="small muted">運賃は最短経路の営業キロ(1km未満切り上げ)で計算しています。特急に乗る場合は別に特急料金が必要です。</p></section>`;
  }
  show();
}
export function staffLabel(s) {
  const m = { '〇': '<span class="pill ok">有人</span>', '△': '<span class="pill delay">時間帯有人</span>', '×': '<span class="muted">無人</span>', '?': '<span class="muted">−</span>' };
  return (m[s.staff] || esc(s.staff)) + (s.staff === '△' && s.staffNote ? ` <small class="muted">${esc(s.staffNote)}</small>` : '');
}
