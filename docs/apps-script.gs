/**
 * 冬日家庭之旅：讓網站讀寫這份 Google 試算表。
 *
 * 安裝：試算表「擴充功能 → Apps Script」，把這整個檔案貼上取代原本內容並存檔。
 * 密碼：左側齒輪「專案設定 → 指令碼屬性」，新增屬性 EDIT_PASSWORD，值填家人共用的密碼。
 * 部署：右上「部署 → 新增部署作業 → 類型選網頁應用程式」，
 *       執行身分選「我」，存取權選「所有人」，按部署後複製網頁應用程式網址。
 *
 * 分頁名稱必須是 places、days、itinerary，第一列是欄位名稱。
 */
const TABS = ['places', 'days', 'itinerary'];
const KEY_COLS = ['day', 'variant', 'type', 'time', 'place', 'title', 'mode', 'from', 'to', 'line', 'id', 'name'];

function doGet() {
  const ss = SpreadsheetApp.getActive();
  const out = { ok: true, data: {} };
  for (const tab of TABS) {
    const sh = ss.getSheetByName(tab);
    if (!sh) return json_({ ok: false, error: '找不到分頁 ' + tab });
    const v = sh.getDataRange().getDisplayValues();
    const head = (v[0] || []).map(h => String(h).trim().toLowerCase());
    out.data[tab] = v.slice(1).map((row, i) => {
      const o = { _r: i + 2 };
      head.forEach((h, j) => { if (h) o[h] = String(row[j] ?? '').trim(); });
      return o;
    }).filter(o => Object.keys(o).some(k => k !== '_r' && o[k] !== ''));
  }
  out.editable = !!PropertiesService.getScriptProperties().getProperty('EDIT_PASSWORD');
  return json_(out);
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '格式錯誤' }); }
  const pw = PropertiesService.getScriptProperties().getProperty('EDIT_PASSWORD');
  if (!pw) return json_({ ok: false, error: '試算表還沒設定 EDIT_PASSWORD' });
  if (req.pw !== pw) return json_({ ok: false, error: '密碼不對', code: 'pw' });
  if (req.action === 'check') return json_({ ok: true });
  if (req.action === 'geocode') {
    // 用 Apps Script 內建的 Google 地理編碼找地點座標，不需要 API 金鑰（一般帳號每天約 1,000 次）。
    const q = String(req.q || '').trim();
    if (!q) return json_({ ok: false, error: '請先輸入地點名稱或地址' });
    const res = Maps.newGeocoder().setLanguage('zh-TW').setRegion('jp').geocode(q);
    if (res.status !== 'OK' && res.status !== 'ZERO_RESULTS') return json_({ ok: false, error: 'Google 搜尋失敗：' + res.status });
    const results = (res.results || []).slice(0, 5).map(x => ({
      address: x.formatted_address,
      lat: Math.round(x.geometry.location.lat * 1e5) / 1e5,
      lng: Math.round(x.geometry.location.lng * 1e5) / 1e5,
      approx: x.geometry.location_type === 'APPROXIMATE'
    }));
    return json_({ ok: true, results: results });
  }
  if (TABS.indexOf(req.sheet) < 0) return json_({ ok: false, error: '分頁名稱不對' });

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(req.sheet);
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(h => String(h).trim().toLowerCase());
    const rowOf = values => head.map(h => (values && h in values) ? values[h] : '');
    const same = (r, expect) => {
      if (!expect) return true;
      const cur = sh.getRange(r, 1, 1, head.length).getDisplayValues()[0];
      return head.every((h, j) => KEY_COLS.indexOf(h) < 0 || !(h in expect) || String(cur[j]).trim() === String(expect[h]).trim());
    };
    const r = Number(req.r);
    switch (req.action) {
      case 'update': {
        if (!(r >= 2) || r > sh.getLastRow()) return json_({ ok: false, error: '找不到這一列' });
        if (!same(r, req.expect)) return json_({ ok: false, error: '這一列剛被別人改過，請重新整理再試', code: 'conflict' });
        const cur = sh.getRange(r, 1, 1, head.length).getValues()[0];
        const next = head.map((h, j) => (req.values && h in req.values) ? req.values[h] : cur[j]);
        sh.getRange(r, 1, 1, head.length).setNumberFormat('@').setValues([next]);
        return json_({ ok: true });
      }
      case 'insert': {
        const after = Math.max(1, Math.min(Number(req.after) || 1, sh.getLastRow()));
        if (req.expect && after >= 2 && !same(after, req.expect)) return json_({ ok: false, error: '行程剛被別人改過，請重新整理再試', code: 'conflict' });
        sh.insertRowAfter(after);
        sh.getRange(after + 1, 1, 1, head.length).setNumberFormat('@').setValues([rowOf(req.values)]);
        return json_({ ok: true, r: after + 1 });
      }
      case 'append': {
        sh.appendRow(rowOf(req.values));
        sh.getRange(sh.getLastRow(), 1, 1, head.length).setNumberFormat('@');
        return json_({ ok: true, r: sh.getLastRow() });
      }
      case 'swap': {
        // 上移／下移：交換同一天、同方案的兩列。整列一起換，自己加的欄位也會跟著走。
        const r2 = Number(req.r2), last = sh.getLastRow();
        if (req.sheet !== 'itinerary') return json_({ ok: false, error: '只有行程可以調整順序' });
        if (!(r >= 2) || r > last || !(r2 >= 2) || r2 > last || r === r2) return json_({ ok: false, error: '找不到這一列' });
        if (!req.expect || !req.expect2) return json_({ ok: false, error: '格式錯誤' });
        if (!same(r, req.expect) || !same(r2, req.expect2)) return json_({ ok: false, error: '行程剛被別人改過，請重新整理再試', code: 'conflict' });
        const range1 = sh.getRange(r, 1, 1, head.length), range2 = sh.getRange(r2, 1, 1, head.length);
        const v1 = range1.getDisplayValues(), v2 = range2.getDisplayValues();
        const cell = (v, name) => String(v[0][head.indexOf(name)] ?? '').trim().toUpperCase();
        if (cell(v1, 'day') !== cell(v2, 'day') || cell(v1, 'variant') !== cell(v2, 'variant') || cell(v1, 'type') === 'VARIANT' || cell(v2, 'type') === 'VARIANT')
          return json_({ ok: false, error: '只能和同一天、同方案的項目交換順序' });
        range1.setNumberFormat('@').setValues(v2);
        range2.setNumberFormat('@').setValues(v1);
        return json_({ ok: true });
      }
      case 'delete': {
        if (!(r >= 2) || r > sh.getLastRow()) return json_({ ok: false, error: '找不到這一列' });
        if (!same(r, req.expect)) return json_({ ok: false, error: '這一列剛被別人改過，請重新整理再試', code: 'conflict' });
        sh.deleteRow(r);
        return json_({ ok: true });
      }
      default:
        return json_({ ok: false, error: '不支援的動作' });
    }
  } finally {
    lock.releaseLock();
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
