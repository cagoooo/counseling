// 輔導紀錄小幫手：自動回歸測試
// Gemini API 全部以模擬回應取代：不需要金鑰、不花額度，並可檢查送出的內容有沒有外洩姓名。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const API = 'https://generativelanguage.googleapis.com/**';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const DEFAULT_REPLY = { key_points: '甲生與乙生發生衝突。', contact: '甲生與乙生在走廊搶球，教師引導甲生向乙生道歉。' };

// 模擬 Gemini：回傳 calls 陣列（每次 generateContent 的請求內容）
async function mockGemini(page, reply) {
  const calls = [];
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'GET') {
      return route.fulfill({ headers: CORS, json: { models: [{ name: 'models/gemini-3.5-flash-lite', displayName: 'Flash Lite', supportedGenerationMethods: ['generateContent'] }] } });
    }
    const body = req.postDataJSON();
    calls.push({ system: body.systemInstruction.parts[0].text, user: body.contents[0].parts[0].text });
    const r = typeof reply === 'function' ? reply(calls.at(-1), calls.length) : (reply || DEFAULT_REPLY);
    if (r.status) return route.fulfill({ status: r.status, headers: CORS, json: { error: { message: r.message || 'error' } } });
    return route.fulfill({ headers: CORS, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] } });
  });
  return calls;
}

// 已看過說明、已設定（假的）金鑰
async function ready(page, { key = true, onboarded = true, storage = {} } = {}) {
  await page.addInitScript(({ key, onboarded, storage }) => {
    if (sessionStorage.getItem('__init')) return; // 只在第一次載入時設定，重新整理不覆蓋
    sessionStorage.setItem('__init', '1');
    if (onboarded) localStorage.setItem('crh.onboarded', '1');
    if (key) { sessionStorage.setItem('crh.apiKey', 'TEST-KEY'); localStorage.setItem('crh.model', 'gemini-3.5-flash-lite'); }
    Object.entries(storage).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)));
  }, { key, onboarded, storage });
}

async function generate(page) {
  await page.click('#btnGenerate');
  try {
    await expect(page.locator('#status')).toContainText(/完成|失敗/, { timeout: 10000 });
  } catch (e) {
    console.log('DEBUG', JSON.stringify(await page.evaluate(() => ({ status: document.querySelector('#status').textContent, toast: document.querySelector('#toast').textContent, dialogs: [...document.querySelectorAll('dialog[open]')].map((d) => d.id), key: sessionStorage.getItem('crh.apiKey'), ev: document.querySelector('#event').value, busy: document.querySelector('#btnGenerate').disabled }))));
    throw e;
  }
}

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

// ---------------------------------------------------------------------------
test('載入沒有錯誤，五處版本號一致，頁尾署名正確', async ({ page }) => {
  const errors = trackErrors(page);
  await ready(page);
  await page.goto('/');
  const ver = JSON.parse(readFileSync('version.json', 'utf8')).version;
  await expect(page.locator('#appVersion')).toHaveText(`v${ver}`);
  expect(readFileSync('sw.js', 'utf8')).toContain(`const BUILD_VERSION = '${ver}'`);
  expect(readFileSync('app.js', 'utf8')).toContain(`const APP_VERSION = '${ver}'`);
  const html = readFileSync('index.html', 'utf8');
  const vs = [...html.matchAll(/\?v=([0-9.\-]+)/g)].map((m) => m[1]);
  expect(vs.length).toBeGreaterThanOrEqual(5);
  expect(new Set(vs)).toEqual(new Set([ver]));
  const credit = page.locator('.site-credit__author');
  await expect(credit).toHaveText('阿凱老師');
  await expect(credit).toHaveAttribute('href', 'https://cagoooo.github.io/Akai/');
  await expect(page.locator('.footer-school')).toContainText('石門國民小學');
  expect(html).not.toContain('新明');
  expect(errors).toEqual([]);
});

test('第一次開啟顯示使用說明，第二次不再自動跳出', async ({ page }) => {
  await ready(page, { onboarded: false });
  await page.goto('/');
  await expect(page.locator('#helpDialog')).toBeVisible();
  await page.click('#helpDialog .btn.primary[data-close]');
  await page.reload();
  await page.waitForTimeout(800);
  await expect(page.locator('#helpDialog')).toBeHidden();
  await page.click('#btnHelp');
  await expect(page.locator('#helpDialog')).toBeVisible();
});

test('個別產生：送出時姓名、電話、名冊同學都去識別化，結果預設換回真實姓名', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page, { storage: { 'crh.roster': { 1: '王小明', 2: '李大同', 3: '陳美美' } } });
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.fill('#event', '小明跟李大同搶球推人，陳美美在旁邊哭了，媽媽電話0912-345-678，身分證A123456789。');
  await generate(page);
  const sent = calls[0].system + calls[0].user;
  for (const leak of ['王小明', '小明', '李大同', '大同', '陳美美', '美美', '0912', 'A123456789']) expect(sent).not.toContain(leak);
  expect(calls[0].user).toContain('甲生跟乙生搶球推人，丙生在旁邊哭了');
  expect(calls[0].user).toContain('[電話已遮蔽]');
  expect(calls[0].system).toContain('第一次提到時寫「甲生」');
  await expect(page.locator('#keyPoints')).toHaveValue('王小明與李大同發生衝突。');
  await expect(page.locator('#contact')).toHaveValue(/王小明向李大同道歉/);
});

test('一鍵改寫會重新去識別化，並可復原', async ({ page }) => {
  const calls = await mockGemini(page, (c, n) => ({ key_points: `版本${n}：甲生與乙生衝突。`, contact: `版本${n}：甲生向乙生道歉。` }));
  await ready(page);
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.fill('#otherNames', '李大同');
  await page.fill('#event', '小明推了李大同');
  await generate(page);
  await expect(page.locator('#keyPoints')).toHaveValue('版本1：王小明與李大同衝突。');
  await page.click('[data-rewrite="gentle"]');
  await expect(page.locator('#keyPoints')).toHaveValue(/版本2/);
  expect(calls[1].user).toContain('改寫');
  expect(calls[1].user).not.toMatch(/李大同|王小明/); // 畫面上是真名，送出前一樣換回代號
  await page.click('#btnUndo');
  await expect(page.locator('#keyPoints')).toHaveValue(/版本1/);
});

test('標籤：點狀況自動勾類別、勾聯絡家長自動改對象、敏感標籤顯示通報提醒', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await page.click('#singleTagLib [data-tag="同儕衝突"]');
  await expect(page.locator('#categories input[value="人際關係"]')).toBeChecked();
  await expect(page.locator('#eventReq')).toHaveText('可只寫補充');
  await page.click('#singleTagLib [data-tag="疑似霸凌"]');
  await expect(page.locator('#reportNotice')).toBeVisible();
  await page.click('#singleActions [data-action="聯絡家長"]');
  await expect(page.locator('input[name=target][value=both]')).toBeChecked();
});

test('品質檢查：標出診斷字眼、補造細節、內部用語，並可選取該段文字', async ({ page }) => {
  await mockGemini(page, { key_points: '該生疑似過動，上課干擾。', contact: '教師透過電話聯繫家長，家長表示會配合，該生未說明原因。' });
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '上課一直講話干擾同學');
  await generate(page);
  const panel = page.locator('#qcPanel');
  await expect(panel).toHaveClass(/has-issues/);
  await expect(page.locator('#qcList li')).toHaveCount(4); // 過動、電話、家長表示、未說明
  await expect(page.locator('#qcList')).toContainText('過動');
  await expect(page.locator('#qcList')).toContainText('電話');
  await page.locator('#qcList [data-qc]').nth(1).click();
  const sel = await page.evaluate(() => { const t = document.querySelector('#contact'); return t.value.slice(t.selectionStart, t.selectionEnd); });
  expect(sel).toBe('電話');
  // 老師自己寫了「電話」就不算補造
  await page.fill('#handling', '打電話給家長');
  await page.locator('#contact').press('End');
  await page.locator('#contact').pressSequentially(' ');
  await expect(page.locator('#qcList')).not.toContainText('「電話」沒有出現');
  // 改成乾淨的內容 → 通過
  await page.fill('#keyPoints', '該生上課時常與同學講話。');
  await page.fill('#contact', '教師與該生個別晤談，約定上課專心聽講。');
  await expect(panel).not.toHaveClass(/has-issues/);
  await expect(page.locator('#qcTitle')).toContainText('沒有發現常見問題');
});

test('學校格式：自訂欄位名稱與字數上限，提示詞、計數、貼回拆段都跟著改', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.click('#btnSettings');
  await page.fill('#fmtKpLabel', '輔導概要'); await page.locator('#fmtKpLabel').press('Tab');
  await page.fill('#fmtKpMax', '20'); await page.locator('#fmtKpMax').press('Tab');
  await page.fill('#fmtCtLabel', '處理情形'); await page.locator('#fmtCtLabel').press('Tab');
  await page.click('#settingsDialog [data-close]');
  await expect(page.locator('label[for="keyPoints"]')).toHaveText('輔導概要');
  await expect(page.locator('label[for="contact"]')).toHaveText('處理情形');
  await page.fill('#event', '搶球推人');
  await generate(page);
  expect(calls[0].system).toContain('「輔導概要」');
  expect(calls[0].system).toContain('不超過 20 字');
  await page.fill('#keyPoints', '一二三四五六七八九十一二三四五六七八九十多');
  await expect(page.locator('#kpCount')).toHaveClass(/over/);
  await page.click('#pasteBack summary');
  await page.fill('#pasteText', '輔導概要：該生與同學爭執。\n處理情形：教師個別晤談。');
  await page.click('#btnParse');
  await expect(page.locator('#keyPoints')).toHaveValue('該生與同學爭執。');
  await expect(page.locator('#contact')).toHaveValue('教師個別晤談。');
});

test('追蹤輔導：有過去紀錄時可勾選，並把前次紀錄（去識別化）一起送出', async ({ page }) => {
  const calls = await mockGemini(page);
  const prev = { id: 'p1', savedAt: '2026-09-15T08:00:00.000Z', form: { studentName: '王小明', otherNames: '李大同', date: '2026-09-15', method: '個別晤談', categories: ['人際關係'], details: [], actions: [] }, keyPoints: '該生與李大同搶球推人。', contact: '教師引導該生道歉，約定生氣時先深呼吸。' };
  await ready(page, { storage: { 'crh.history': [prev] } });
  await page.goto('/');
  await page.fill('#studentName', '林小華');
  await expect(page.locator('#followupBox')).toBeHidden();
  await page.fill('#studentName', '王小明');
  await expect(page.locator('#followupTitle')).toContainText('1 筆過去紀錄');
  await page.check('#followupOn');
  await page.fill('#event', '這次和大同起衝突，但有先深呼吸');
  await generate(page);
  expect(calls[0].user).toContain('前次輔導紀錄');
  expect(calls[0].user).toContain('約定生氣時先深呼吸');
  expect(calls[0].system).toContain('本次為追蹤輔導');
  expect(calls[0].user).not.toMatch(/李大同|大同/);
});

test('班級名冊：支援 Excel 貼上，看不懂的行會提示', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await page.click('.btn-roster >> nth=0');
  await page.fill('#rosterText', '1\t王小明\t男\n2\t李大同\t男\n05. 林小華\n12號,張志明\n亂打一行123');
  await expect(page.locator('#rosterPreview')).toContainText('已辨識 4 位');
  await expect(page.locator('#rosterPreview')).toContainText('1 行看不懂');
  page.once('dialog', (d) => d.accept());
  await page.click('#btnSaveRoster');
  const roster = await page.evaluate(() => JSON.parse(localStorage.getItem('crh.roster')));
  expect(roster).toEqual({ 1: '王小明', 2: '李大同', 5: '林小華', 12: '張志明' });
  await expect(page.locator('#rosterList option')).toHaveCount(4);
});

test('批次補登：產生、顯示名冊姓名、品質檢查、標記已登錄與下一位', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page, { storage: { 'crh.roster': { 1: '王小明', 2: '李大同' } } });
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="1"]');
  await page.click('#batchTagLib [data-tag="同儕衝突"]');
  await page.fill('#bNote', '王小明下課和李大同搶球');
  await page.click('.seat[data-seat="2"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成（2 位');
  expect(calls).toHaveLength(2);
  expect(calls.map((c) => c.user).join()).not.toMatch(/王小明|李大同|小明|大同/);
  await expect(page.locator('.batch-card[data-seat="1"] .seat-name')).toHaveText('王小明');
  await expect(page.locator('.batch-card[data-seat="1"] [data-field="contact"]')).toHaveValue(/王小明與李大同在走廊搶球/);
  await expect(page.locator('.batch-card[data-seat="1"] .qc-mini')).toBeVisible();
  await expect(page.locator('#enteredCount')).toHaveText('已登錄 0 / 2 位');
  await page.click('#btnNextEntry');
  await expect(page.locator('.batch-card[data-seat="1"]')).toHaveClass(/flash/);
  await page.click('.batch-card[data-seat="1"] [data-bact="entered"]');
  await expect(page.locator('#enteredCount')).toHaveText('已登錄 1 / 2 位');
  await expect(page.locator('.seat[data-seat="1"]')).toHaveClass(/entered/);
  await page.click('.batch-card[data-seat="2"] [data-bact="entered"]');
  await expect(page.locator('#btnNextEntry')).toBeHidden();
  await page.click('#btnBatchSaveAll');
  const names = await page.evaluate(() => JSON.parse(localStorage.getItem('crh.history')).map((r) => r.form.studentName));
  expect(names.sort()).toEqual(['1 號 王小明', '2 號 李大同']);
});

test('備份與還原：下載備份檔，清空後可完整還原紀錄與名冊，重複的會略過', async ({ page }) => {
  const rec = (id) => ({ id, savedAt: '2026-10-01T08:00:00.000Z', form: { studentName: '王小明', date: '2026-10-01' }, keyPoints: '重點', contact: '內容' });
  await ready(page, { storage: { 'crh.history': [rec('a'), rec('b')], 'crh.roster': { 1: '王小明' } } });
  await page.goto('/');
  await page.click('#btnHistory');
  await expect(page.locator('#backupHint')).toContainText('還沒備份過');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackup')]);
  const path = await download.path();
  const data = JSON.parse(readFileSync(path, 'utf8'));
  expect(data.type).toBe('counseling-record-helper-backup');
  expect(data.records).toHaveLength(2);
  await expect(page.locator('#backupHint')).toContainText('目前都已備份');
  await page.evaluate(() => { localStorage.removeItem('crh.history'); localStorage.removeItem('crh.roster'); });
  await page.reload();
  await page.click('#btnHistory');
  await page.setInputFiles('#restoreFile', path);
  await expect(page.locator('#toast')).toContainText('已還原 2 筆紀錄，並還原班級名冊');
  await page.setInputFiles('#restoreFile', path);
  await expect(page.locator('#toast')).toContainText('略過 2 筆');
  await page.setInputFiles('#restoreFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.locator('#toast')).toContainText('不是輔導紀錄小幫手的備份檔');
});

test('紀錄本：依學生彙整成時間軸、日期篩選、匯出目前篩選的 CSV', async ({ page }) => {
  const mk = (id, name, date, cat) => ({ id, savedAt: `${date}T08:00:00.000Z`, form: { studentName: name, date, method: '個別晤談', categories: [cat] }, keyPoints: `${name}${date}`, contact: '內容' });
  await ready(page, { storage: { 'crh.history': [mk('1', '王小明', '2026-10-06', '學習適應'), mk('2', '3 號 陳美美', '2026-10-10', '情緒困擾'), mk('3', '王小明', '2026-09-15', '人際關係'), mk('4', '陳美美', '2026-08-30', '情緒困擾')] } });
  await page.goto('/');
  await page.click('#btnHistory');
  await expect(page.locator('#historyStudent option')).toHaveCount(3); // 全部＋王小明＋陳美美（座號前綴合併）
  await page.selectOption('#historyStudent', '王小明');
  await expect(page.locator('#historySummary')).toContainText('王小明：共 2 筆，2026-09-15 ～ 2026-10-06');
  await expect(page.locator('.history-item .tl-no').first()).toHaveText('第 1 次');
  await expect(page.locator('.history-preview').first()).toHaveText('王小明2026-09-15');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExportCsv')]);
  const csv = readFileSync(await dl.path(), 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff); // Excel 開啟中文不亂碼
  expect(csv.trim().split('\r\n')).toHaveLength(3);
  await page.click('#btnClearFilter');
  await page.fill('#historyFrom', '2026-10-01');
  await page.locator('#historyFrom').dispatchEvent('change');
  await expect(page.locator('#historySummary')).toHaveText('符合條件：2 筆');
});

test('公用電腦模式：資料只存在分頁，新分頁看不到；關閉後資料搬回', async ({ page, context }) => {
  await ready(page, { storage: { 'crh.history': [{ id: 'a', savedAt: '2026-10-01T00:00:00Z', form: { studentName: '王小明' }, keyPoints: 'k', contact: 'c' }] } });
  await page.goto('/');
  await page.click('#btnSettings');
  page.once('dialog', (d) => d.accept());
  await page.check('#publicMode');
  await expect(page.locator('#publicBanner')).toBeVisible();
  expect(await page.evaluate(() => [localStorage.getItem('crh.history'), !!sessionStorage.getItem('crh.history')])).toEqual([null, true]);
  await expect(page.locator('#rememberKey')).toBeDisabled();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('#historyCount')).toHaveText('0');
  await expect(other.locator('#publicBanner')).toBeVisible();
  await page.click('#settingsDialog [data-close]');
  page.once('dialog', (d) => d.accept());
  await page.click('#btnPublicOff');
  await expect(page.locator('#publicBanner')).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.history')).length)).toBe(1);
});

test('不用金鑰：複製提示詞並開啟 Gemini，貼回回覆可自動拆段', async ({ page, context }) => {
  await ready(page, { key: false });
  await context.route('https://gemini.google.com/**', (r) => r.fulfill({ body: 'gemini' }));
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.fill('#event', '小明下課推人');
  const [popup] = await Promise.all([context.waitForEvent('page'), page.click('#btnCopyPrompt')]);
  expect(popup.url()).toContain('gemini.google.com');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('### 輔導資料');
  expect(clip).not.toContain('小明');
  await page.fill('#pasteText', '**輔導內容重點：** 甲生下課推人。\n\n**聯繫內容：** 教師引導甲生道歉。');
  await page.click('#btnParse');
  await expect(page.locator('#keyPoints')).toHaveValue('王小明下課推人。');
});

test('錯誤處理：金鑰無效顯示中文說明；伺服器忙碌會自動重試成功', async ({ page }) => {
  let mode = 'bad';
  await mockGemini(page, (c, n) => {
    if (mode === 'bad') return { status: 400, message: 'API key not valid. Please pass a valid API key.' };
    return n === 2 ? { status: 503, message: 'busy' } : DEFAULT_REPLY;
  });
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '推人');
  await generate(page);
  await expect(page.locator('#toast')).toContainText('金鑰無效');
  mode = 'busy';
  await page.click('#btnGenerate');
  await expect(page.locator('#status')).toContainText('完成', { timeout: 15000 });
});

test('列印：只印出紀錄內容並套用欄位名稱', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await page.evaluate(() => { window.print = () => { window.__printed = document.querySelector('#printArea').innerText; }; });
  await page.fill('#studentName', '王小明');
  await page.fill('#keyPoints', '重點內容');
  await page.fill('#contact', '聯繫內容文字');
  await page.click('#btnPrint');
  const printed = await page.evaluate(() => window.__printed);
  expect(printed).toContain('學生輔導紀錄');
  expect(printed).toContain('王小明');
  expect(printed).toContain('聯繫內容文字');
});

test('本機開發不註冊 Service Worker（避免快取干擾修改）', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await page.waitForTimeout(800);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('第一次開啟（Service Worker 首次接管頁面）不會自動重新整理', async ({ page }) => {
  await ready(page);
  let loads = 0;
  page.on('load', () => { loads += 1; });
  await page.goto('/?sw=1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  expect(loads).toBe(1);
});

for (const vp of [{ name: '手機', width: 375, height: 812, minFont: 14 }, { name: '電腦', width: 1440, height: 900, minFont: 15 }]) {
  test(`版面（${vp.name} ${vp.width}）：無水平捲動、頁首不重疊、最小字級達標`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await ready(page, { storage: { 'crh.history': Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, savedAt: '2026-10-01T00:00:00Z', form: { studentName: 'x' }, keyPoints: 'k', contact: 'c' })) } });
    await page.goto('/');
    for (const tab of ['#tabSingle', '#tabBatch']) {
      await page.click(tab);
      const m = await page.evaluate(() => {
        const els = [...document.querySelectorAll('body *')].filter((el) => !el.closest('dialog,#printArea') && el.getBoundingClientRect().width
          && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
        const h1 = document.querySelector('.brand h1').getBoundingClientRect();
        const act = document.querySelector('.top-actions').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          overlap: h1.right > act.left,
          minFont: Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize))),
        };
      });
      expect(m.overflow, `${tab} 水平溢出`).toBeLessThanOrEqual(0);
      expect(m.overlap, `${tab} 頁首重疊`).toBe(false);
      expect(m.minFont, `${tab} 最小字級`).toBeGreaterThanOrEqual(vp.minFont);
    }
  });
}

// ---------------------------------------------------------------------------
// 逐步引導：選完自動帶到下一步、產生後自動跳到結果（電腦與手機都要）
const topOf = (page, sel) => page.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
const inView = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return r.top >= 0 && r.top < innerHeight - 40;
}, sel);

for (const vp of [{ name: '電腦', width: 1440, height: 900 }, { name: '手機', width: 375, height: 812 }]) {
  test(`逐步引導（${vp.name}）：單選題選完自動前進，選好語氣帶到產生按鈕，按下產生跳到結果`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await mockGemini(page);
    await ready(page);
    await page.goto('/');
    // 步驟 2：選「輔導對象」→ 輔導方式欄位被帶進畫面並閃一下
    await page.locator('input[name=target][value=parent] + span').click();
    await expect.poll(() => inView(page, '#method')).toBe(true);
    // 選完「晤談地點」→ 自動帶到步驟 3 標題（停在步驟條下方）
    await page.selectOption('#location', '輔導室');
    await expect.poll(async () => {
      const t = await topOf(page, '#step3');
      const limit = await page.evaluate(() => document.querySelector('.topbar').offsetHeight + document.querySelector('#stepper').offsetHeight);
      return t >= limit - 2 && t <= limit + 40;
    }).toBe(true);
    // 步驟條標示目前在第 3 步
    await expect(page.locator('#stepper button[data-step="3"]')).toHaveClass(/current/);
    // 「下一步」按鈕帶到步驟 4
    await page.click('.next-step[data-next="4"]');
    await expect.poll(() => inView(page, '#event')).toBe(true);
    await page.fill('#event', '下課推人');
    // 步驟 5：選語氣 → 產生按鈕進入畫面並發光提醒
    await page.locator('input[name=tone][value=warm] + span').click();
    await expect(page.locator('#btnGenerate')).toHaveClass(/pulse-cta/);
    await expect.poll(() => inView(page, '#btnGenerate')).toBe(true);
    // 按下產生 → 自動跳到結果區
    await page.click('#btnGenerate');
    await expect(page.locator('#status')).toContainText('完成', { timeout: 10000 });
    await expect.poll(() => inView(page, '#outputCard')).toBe(true);
    await expect.poll(() => topOf(page, '#outputCard')).toBeLessThan(260);
    await expect(page.locator('#stepper button[data-step="6"]')).toHaveClass(/done/);
  });
}

test('逐步引導：沒寫事件就按產生，會帶回步驟 4；套用範例後直接帶到輸出設定', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.locator('#btnGenerate').scrollIntoViewIfNeeded();
  await page.click('#btnGenerate');
  await expect.poll(() => inView(page, '#step4')).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('.tpl >> nth=0');
  await expect.poll(() => inView(page, '#step5')).toBe(true);
});

test('逐步引導（手機批次）：點座號帶到勾選區，按開始產生帶到結果區', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="4"]');
  await expect.poll(() => inView(page, '.seat-editor')).toBe(true);
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnSeatDone');
  await expect.poll(() => inView(page, '.seat-card')).toBe(true);
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成');
  await expect.poll(() => inView(page, '.batch-results')).toBe(true);
});

// ---------------------------------------------------------------------------
const WISH = 'https://cagoooo.github.io/Akai/wish/';
const overlaps = (page, a, b) => page.evaluate(([x, y]) => {
  const r1 = document.querySelector(x).getBoundingClientRect();
  const r2 = document.querySelector(y).getBoundingClientRect();
  return !(r1.right <= r2.left || r2.right <= r1.left || r1.bottom <= r2.top || r2.bottom <= r1.top);
}, [a, b]);

test('給建議按鈕：右下角、連到許願池、另開分頁，頁尾與說明也有入口', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  const fab = page.locator('#feedbackFab');
  await expect(fab).toBeVisible();
  await expect(fab).toHaveAttribute('href', WISH);
  await expect(fab).toHaveAttribute('target', '_blank');
  await expect(fab).toHaveAttribute('rel', /noopener/);
  await page.waitForTimeout(1800); // 等進場動畫結束
  const box = await fab.boundingBox();
  expect(box.x + box.width).toBeGreaterThan(1440 - 60); // 扣掉捲軸與邊距
  expect(box.y + box.height).toBeGreaterThan(900 - 60);
  await expect(page.locator(`.footer-link[href="${WISH}"]`)).toHaveCount(1);
  await expect(page.locator('#helpDialog .help-tips')).toContainText('給建議');
  // 頁尾連結按鈕仍然正常（沒被新加的連結弄壞）
  await page.click('.footer-link[data-footer="btnHelp"]');
  await expect(page.locator('#helpDialog')).toBeVisible();
});

for (const vp of [{ name: '電腦', width: 1440, height: 900 }, { name: '手機', width: 375, height: 812 }]) {
  test(`給建議按鈕（${vp.name}）：批次模式不擋住「開始批次產生」`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await ready(page);
    await page.goto('/');
    await page.click('#tabBatch');
    await page.waitForTimeout(300);
    expect(await overlaps(page, '#feedbackFab', '#btnBatchGenerate')).toBe(false);
    expect(await overlaps(page, '#feedbackFab', '#btnBatchCopyPrompt')).toBe(false);
    await page.click('#tabSingle');
    await page.waitForTimeout(300);
    const box = await page.locator('#feedbackFab').boundingBox();
    expect(box.y + box.height).toBeGreaterThan(vp.height - 40); // 回到個別模式時按鈕降回底部
  });
}


test('姓名：可切換「全部用代號」，產生後切換會即時把結果換過去', async ({ page }) => {
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await expect(page.locator('input[name=nameMode][value=real]')).toBeChecked(); // 預設顯示真實姓名
  await page.fill('#studentName', '王小明');
  await page.fill('#otherNames', '李大同');
  await page.fill('#event', '小明推了李大同');
  await page.locator('input[name=nameMode][value=code] + span').click();
  await generate(page);
  await expect(page.locator('#keyPoints')).toHaveValue('該生與乙生發生衝突。');
  // 切回顯示真實姓名 → 第一次提到的「該生」換回名字、乙生換回同學名字
  await page.locator('input[name=nameMode][value=real] + span').click();
  await expect(page.locator('#keyPoints')).toHaveValue('王小明與李大同發生衝突。');
  await expect(page.locator('#contact')).toHaveValue(/王小明與李大同在走廊搶球/);
  // 再切成代號 → 全部換回代號
  await page.locator('input[name=nameMode][value=code] + span').click();
  await expect(page.locator('#keyPoints')).toHaveValue('該生與乙生發生衝突。');
  await expect(page.locator('#contact')).not.toHaveValue(/王小明|李大同/);
});

test('姓名（批次）：選「全部用代號」時卡片不出現名冊姓名', async ({ page }) => {
  await mockGemini(page);
  await ready(page, { storage: { 'crh.roster': { 1: '王小明', 2: '李大同' } } });
  await page.goto('/');
  await page.click('#tabBatch');
  await page.locator('input[name=bNameMode][value=code] + span').click();
  await page.click('.seat[data-seat="1"]');
  await page.click('#batchTagLib [data-tag="同儕衝突"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成');
  await expect(page.locator('.batch-card[data-seat="1"] [data-field="contact"]')).toHaveValue(/該生與乙生/);
});

// ---------------------------------------------------------------------------
test('草稿日期過期：自動改成今天並提示，可一鍵改回原日期（個別與批次）', async ({ page }) => {
  await ready(page, { storage: {
    'crh.draft': { form: { date: '2026-01-05', event: '舊草稿' }, keyPoints: '', contact: '' },
    'crh.batch': { seats: {}, active: null, results: {}, common: { date: '2026-01-05', target: 'student', method: '個別晤談', length: 'short', tone: 'neutral', nameMode: 'real' } },
  } });
  await page.goto('/');
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await expect(page.locator('#date')).toHaveValue(today);
  await expect(page.locator('#dateNote')).toBeVisible();
  await expect(page.locator('#dateNote')).toContainText('改回 115/1/5');
  await expect(page.locator('#event')).toHaveValue('舊草稿'); // 其他草稿內容保留
  await page.click('#dateNote button');
  await expect(page.locator('#date')).toHaveValue('2026-01-05');
  await expect(page.locator('#dateNote')).toBeHidden();
  await page.click('#tabBatch');
  await expect(page.locator('#bDate')).toHaveValue(today);
  await expect(page.locator('#bDateNote')).toBeVisible();
});

test('草稿日期是今天就不提示', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await expect(page.locator('#dateNote')).toBeHidden();
});

test('寬螢幕：往下填寫時結果卡片黏在畫面上；手機版不黏', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  // 捲到「產生按鈕」在畫面下方的位置（老師準備按產生的時候），以及捲到步驟 3 中段，結果卡片都要完整在畫面內
  for (const target of ['#btnGenerate', '#step3']) {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      window.scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight + 160);
    }, target);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const b = document.querySelector('#outputCard').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight }; });
    expect(r.top, `${target} 時卡片頂端`).toBeGreaterThanOrEqual(0);
    expect(r.top, `${target} 時卡片頂端`).toBeLessThan(150);
    expect(r.bottom, `${target} 時卡片底部`).toBeLessThanOrEqual(r.vh + 1); // 整張卡片都在畫面內（太高時卡片內捲動）
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#outputCard')).position)).not.toBe('sticky');
});

// ---------------------------------------------------------------------------
test('先看範例：沒有金鑰也能看到完整示範結果，可切換代號，修改後提示消失', async ({ page }) => {
  await ready(page, { key: false });
  await page.goto('/');
  await page.click('#btnDemo');
  await expect(page.locator('#demoNote')).toBeVisible();
  await expect(page.locator('#studentName')).toHaveValue('林小安');
  await expect(page.locator('#keyPoints')).toHaveValue(/^林小安於下課時/);
  await expect(page.locator('#contact')).toHaveValue(/主動向陳大寶道歉/);
  await expect(page.locator('#qcTitle')).toContainText('沒有發現常見問題');
  await expect.poll(() => inView(page, '#outputCard')).toBe(true);
  await page.locator('input[name=nameMode][value=code] + span').click();
  await expect(page.locator('#keyPoints')).toHaveValue(/^該生於下課時因搶球與乙生/);
  await page.locator('#contact').click();
  await page.locator('#contact').press('End');
  await page.locator('#contact').pressSequentially('。');
  await expect(page.locator('#demoNote')).toBeHidden();
  // 已有內容時會先確認
  page.once('dialog', (d) => { expect(d.message()).toContain('範例'); d.dismiss(); });
  await page.click('#btnDemo');
  await expect(page.locator('#demoNote')).toBeHidden();
  // 使用說明裡也有入口
  await page.click('#btnHelp');
  page.once('dialog', (d) => d.accept());
  await page.click('#btnHelpDemo');
  await expect(page.locator('#demoNote')).toBeVisible();
});

const RATE = (sec) => ({ status: 429, message: 'Resource has been exhausted (e.g. check quota).', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: `${sec}s` }] });
async function mockGeminiRaw(page, handler) {
  let n = 0;
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    n += 1;
    const r = handler(n);
    if (r.status) return route.fulfill({ status: r.status, headers: CORS, json: { error: { code: r.status, message: r.message, details: r.details || [] } } });
    return route.fulfill({ headers: CORS, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] } });
  });
}

test('批次：撞到每分鐘額度會倒數後自動繼續完成', async ({ page }) => {
  test.setTimeout(60000);
  await mockGeminiRaw(page, (n) => (n === 1 ? RATE(12) : DEFAULT_REPLY));
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="2"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('秒後自動繼續');
  await expect(page.locator('#btnBatchStop')).toBeVisible();
  await expect(page.locator('#batchProgressText')).toContainText('全部完成', { timeout: 25000 });
  await expect(page.locator('#btnBatchStop')).toBeHidden();
  await expect(page.locator('.batch-card[data-seat="2"] [data-field="contact"]')).not.toHaveValue('');
});

test('批次：倒數中可按停止；每日額度用完會直接停並說明', async ({ page }) => {
  test.setTimeout(60000);
  let mode = 'minute';
  await mockGeminiRaw(page, () => (mode === 'minute' ? RATE(30)
    : { status: 429, message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] }));
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="2"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('秒後自動繼續');
  await page.click('#btnBatchStop');
  await expect(page.locator('#batchProgressText')).toContainText('已停止', { timeout: 5000 });
  await expect(page.locator('#btnBatchGenerate')).toBeEnabled();
  mode = 'daily';
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#toast')).toContainText('今天的免費額度已經用完', { timeout: 10000 });
});

// 模擬：一般產生回長文；收到「精簡到」指示時回短文
async function mockLongShort(page) {
  const calls = [];
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const user = req.postDataJSON().contents[0].parts[0].text;
    calls.push(user);
    const out = user.includes('精簡到')
      ? { key_points: '甲生下課時與乙生搶球推擠。', contact: '這一欄就算被 AI 改了也不採用' }
      : { key_points: '甲生下課時與乙生在走廊因搶球發生嚴重推擠衝突事件。', contact: '原本的聯繫內容不應被改動。' };
    return route.fulfill({ headers: CORS, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] } });
  });
  return calls;
}

test('字數上限：產生後若超過上限會自動精簡，只改超過的那一欄', async ({ page }) => {
  const calls = await mockLongShort(page);
  await ready(page, { storage: { 'crh.format': { kpLabel: '輔導內容重點', kpMax: 20, ctLabel: '聯繫內容', ctMax: 0 } } });
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.fill('#event', '下課推人');
  await page.click('#btnGenerate');
  await expect(page.locator('#status')).toContainText('已自動把「輔導內容重點」精簡到', { timeout: 15000 });
  await expect(page.locator('#kpCount')).not.toHaveClass(/over/);
  await expect(page.locator('#contact')).toHaveValue('原本的聯繫內容不應被改動。');
  expect(calls).toHaveLength(2);
  // 名字換回真名會變長：給 AI 的上限要先扣掉（王小明 3 字 vs 甲生 2 字）
  expect(calls[1]).toMatch(/精簡到 1\d 字以內/);
});

test('字數上限：事後才設定上限時，可一鍵「精簡到上限內」並復原', async ({ page }) => {
  await mockLongShort(page);
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '下課推人');
  await generate(page);
  await expect(page.locator('#kpCount')).not.toHaveClass(/over/); // 還沒設上限
  await page.click('#btnSettings');
  await page.fill('#fmtKpMax', '20');
  await page.locator('#fmtKpMax').press('Tab');
  await page.click('#settingsDialog [data-close]');
  await expect(page.locator('#kpCount')).toHaveClass(/over/);
  await page.click('[data-shorten="keyPoints"]');
  await expect(page.locator('#status')).toContainText('精簡到');
  await expect(page.locator('#kpCount')).not.toHaveClass(/over/);
  await expect(page.locator('#contact')).toHaveValue('原本的聯繫內容不應被改動。');
  await page.click('#btnUndo');
  await expect(page.locator('#kpCount')).toHaveClass(/over/);
});

test('字數上限（批次）：產生後超過上限自動精簡', async ({ page }) => {
  await mockLongShort(page);
  await ready(page, { storage: { 'crh.format': { kpLabel: '輔導內容重點', kpMax: 20, ctLabel: '聯繫內容', ctMax: 0 } } });
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="2"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成', { timeout: 15000 });
  await expect(page.locator('.batch-card[data-seat="2"] [data-count="keyPoints"]')).not.toHaveClass(/over/);
});

// ---------------------------------------------------------------------------
test('學期統計：依學期彙整人次、類別、聯繫家長與各月人次，可複製不含姓名的摘要並點學生看紀錄', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-27T09:00:00+08:00'));
  const mk = (id, name, date, form) => ({ id, savedAt: `${date}T08:00:00.000Z`, form: { studentName: name, date, method: '個別晤談', target: 'student', categories: [], details: [], actions: [], ...form }, keyPoints: `${name}${date}`, contact: '內容' });
  await ready(page, { storage: { 'crh.history': [
    mk('1', '王小明', '2026-09-10', { categories: ['人際關係'], details: ['同儕衝突'], actions: ['傾聽與同理'] }),
    mk('2', '王小明', '2026-10-05', { categories: ['情緒困擾'], details: ['情緒低落'], actions: ['聯絡家長'], target: 'both', method: '電話聯繫' }),
    mk('3', '3 號 陳美美', '2026-10-20', { categories: ['人際關係', '學習適應'], details: ['疑似霸凌'], actions: ['轉介輔導室'], target: 'parent' }),
    mk('4', '李大同', '2026-03-02', { categories: ['學習適應'] }),
  ] } });
  await page.goto('/');
  await page.click('#btnHistory');
  await page.click('#histTabStats');
  await expect(page.locator('#histListPane')).toBeHidden();
  await expect(page.locator('#statsPeriod option')).toHaveText(['115 學年度上學期（本學期）', '114 學年度下學期', '115 學年度（全學年）', '114 學年度（全學年）', '全部紀錄']);
  await expect(page.locator('#statsRange')).toHaveText('統計期間：115/8/1 ～ 116/1/31，共 3 筆紀錄');
  const tiles = page.locator('.stat-tile');
  await expect(tiles).toHaveCount(5); // 人次、學生、聯繫家長、轉介、通報提醒
  await expect(tiles.nth(0)).toContainText('3次');
  await expect(tiles.nth(1)).toContainText('2位');
  await expect(tiles.nth(2)).toContainText('2次');
  await expect(tiles.nth(3)).toContainText('1次');
  await expect(page.locator('.month-col')).toHaveCount(6);
  await expect(page.locator('.month-col').nth(2)).toContainText('2'); // 10 月 2 次
  await page.click('#btnCopyStats');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('【115 學年度上學期 輔導紀錄統計】');
  expect(clip).toContain('輔導類別：人際關係 2 次、情緒困擾 1 次、學習適應 1 次');
  expect(clip).toContain('聯繫家長：2 次｜轉介輔導室：1 次');
  expect(clip).toContain('輔導對象：學生本人 1 次、家長 1 次、學生＋家長 1 次');
  expect(clip).not.toMatch(/王小明|陳美美/);
  // 點學生 → 回到紀錄列表，只看這位學生在本學期的紀錄
  await page.click('.stat-student[data-student="王小明"]');
  await expect(page.locator('#histListPane')).toBeVisible();
  await expect(page.locator('#historySummary')).toContainText('王小明：共 2 筆');
  await expect(page.locator('#historyFrom')).toHaveValue('2026-08-01');
  // 切到上學期
  await page.click('#histTabStats');
  await page.selectOption('#statsPeriod', 's:114:2');
  await expect(page.locator('#statsRange')).toContainText('共 1 筆紀錄');
  await expect(page.locator('.stat-tile')).toHaveCount(4);
});

test('學期統計：沒有紀錄時顯示空白提示，複製按鈕停用', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await page.click('#btnHistory');
  await page.click('#histTabStats');
  await expect(page.locator('#statsBody')).toContainText('這段期間還沒有輔導紀錄');
  await expect(page.locator('#btnCopyStats')).toBeDisabled();
});

test('沒有網路：顯示提示、按產生不會送出，恢復連線後提示消失', async ({ page, context }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await expect(page.locator('#offlineBanner')).toBeHidden();
  await context.setOffline(true);
  await expect(page.locator('#offlineBanner')).toBeVisible();
  await page.fill('#event', '下課推人');
  await page.click('#btnGenerate');
  await expect(page.locator('#toast')).toContainText('目前沒有網路');
  expect(calls).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.locator('#offlineBanner')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('網路恢復了');
  await generate(page);
  await expect(page.locator('#status')).toContainText('完成');
});

test('批次：產生途中斷線會等網路恢復後自動繼續', async ({ page, context }) => {
  test.setTimeout(60000);
  let n = 0;
  await page.route(API, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    n += 1;
    if (n === 1) {
      await context.setOffline(true);
      return route.abort('internetdisconnected');
    }
    return route.fulfill({ headers: CORS, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(DEFAULT_REPLY) }] } }] } });
  });
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="2"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('網路中斷了');
  await expect(page.locator('#btnBatchStop')).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('#batchProgressText')).toContainText('全部完成', { timeout: 15000 });
  await expect(page.locator('.batch-card[data-seat="2"] [data-field="contact"]')).not.toHaveValue('');
});

// ---------------------------------------------------------------------------
// 姓名外洩防護、儲存、換模型、取消、匿名統計（2026-12-25）
const priorRecord = { id: 'p1', savedAt: '2026-12-01T00:00:00Z', form: { studentName: '王小明', otherNames: '李大同', date: '2026-12-01', method: '個別晤談' }, keyPoints: '王小明與李大同衝突。', contact: '王小明向李大同道歉。' };

test('追蹤輔導後改寫：前次紀錄的同學真名不會送出，重新整理後也一樣', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page, { storage: { 'crh.history': [priorRecord] } });
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.check('#followupOn');
  await page.fill('#event', '今天又吵架');
  await generate(page);
  await expect(page.locator('#keyPoints')).toHaveValue('王小明與李大同發生衝突。');
  await page.click('[data-rewrite="gentle"]');
  await expect(page.locator('#status')).toContainText('已改寫');
  // 取消勾選追蹤、重新整理之後，畫面上仍有李大同，改寫一樣要遮
  await page.uncheck('#followupOn');
  await page.reload();
  await page.click('[data-rewrite="gentle"]');
  await expect(page.locator('#status')).toContainText('已改寫');
  expect(calls).toHaveLength(3);
  for (const c of calls) expect(c.user).not.toMatch(/李大同|大同|王小明/);
  await expect(page.locator('#keyPoints')).toHaveValue('王小明與李大同發生衝突。');
});

test('沒填姓名直接寫在經過裡：送出前先問，確認後換成代號', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '下課時張志豪推了黃雅婷一把');
  await page.click('#btnGenerate');
  await expect(page.locator('#nameDialog')).toBeVisible();
  await expect(page.locator('#nameRows li')).toHaveCount(2);
  expect(calls).toHaveLength(0);
  await page.click('#nameDialog [data-close] >> nth=1'); // 返回修改：什麼都不送
  await expect(page.locator('#nameDialog')).toBeHidden();
  expect(calls).toHaveLength(0);
  await page.click('#btnGenerate');
  await page.click('#btnNameOk');
  await expect(page.locator('#status')).toContainText('完成');
  expect(calls[0].user).toContain('甲生推了乙生一把');
  await expect(page.locator('#studentName')).toHaveValue('張志豪');
  await expect(page.locator('#otherNames')).toHaveValue('黃雅婷');
  await expect(page.locator('#keyPoints')).toHaveValue('張志豪與黃雅婷發生衝突。');
});

test('選「不是姓名」就照原文送出，之後不再問；一般敘述與內建範例不會誤問', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '同學陪江玉珊瑚去看展');
  await page.fill('#event', '下課時張志豪在操場');
  await page.click('#btnGenerate');
  await page.selectOption('#nameRows select', 'none');
  await page.click('#btnNameOk');
  await expect(page.locator('#status')).toContainText('完成');
  await page.click('#btnRegenerate');
  await expect.poll(() => calls.length).toBe(2);
  page.on('dialog', (d) => d.accept());
  for (let i = 0; i < 6; i += 1) {
    await page.click(`#templates .tpl >> nth=${i}`);
    await page.click('#btnGenerate');
    await expect.poll(() => calls.length).toBe(3 + i);
    await expect(page.locator('#btnGenerate')).toBeEnabled();
  }
});

test('名字裡有「有、和、學」等常用字也抓得到，稱謂不會誤問', async ({ page }) => {
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '林有志推了陳和平，後來李學文去找王老師和林同學');
  await page.click('#btnGenerate');
  await expect(page.locator('#nameRows strong')).toHaveText(['林有志', '陳和平', '李學文']);
});

test('四個字的姓名只寫後兩個字也會遮', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.fill('#studentName', '歐陽小安');
  await page.fill('#event', '小安今天遲到');
  await generate(page);
  expect(calls[0].user).toContain('甲生今天遲到');
  expect(calls[0].user).not.toContain('小安');
});

test('批次：補充說明裡的姓名會先問，確認後換代號', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="5"]');
  await page.fill('#bNote', '張志豪和黃雅婷搶球');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#nameRows li')).toHaveCount(2);
  await page.click('#btnNameOk');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成');
  expect(calls[0].user).toContain('甲生和乙生搶球');
  await expect(page.locator('.batch-card [data-field="keyPoints"]')).toHaveValue('張志豪與黃雅婷發生衝突。');
});

test('存不進紀錄本時明確說沒有存，不會顯示已存入', async ({ page }) => {
  await mockGemini(page);
  await ready(page);
  await page.addInitScript(() => {
    const o = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'crh.history') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); };
  });
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await generate(page);
  await page.click('#btnSave');
  await expect(page.locator('#toast')).toContainText('沒有存進紀錄本');
  await expect(page.locator('#historyCount')).toHaveText('0');
});

test('AI 回覆斷在一半：自動再要一次，仍不完整就保留原本內容並說明', async ({ page }) => {
  const calls = await mockGemini(page, (c, n) => (n === 1 ? DEFAULT_REPLY : { key_points: '只有一半', contact: '' }));
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await generate(page);
  const before = await page.inputValue('#contact');
  await page.click('#btnRegenerate');
  await expect(page.locator('#status')).toHaveText('產生失敗');
  await expect(page.locator('#toast')).toContainText('原本的內容已保留');
  expect(calls).toHaveLength(3);
  await expect(page.locator('#contact')).toHaveValue(before);
});

// 依模型決定回應；list 是 ListModels 回傳的模型
async function mockModels(page, list, byModel) {
  const used = [];
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'GET') return route.fulfill({ headers: CORS, json: { models: list.map((id) => ({ name: `models/${id}`, displayName: id, supportedGenerationMethods: ['generateContent'] })) } });
    const id = req.url().match(/models\/([^:]+)/)[1];
    used.push(id);
    const err = byModel[id];
    if (err) return route.fulfill({ status: err.status, headers: CORS, json: { error: { message: 'x', details: err.details || [] } } });
    return route.fulfill({ headers: CORS, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(DEFAULT_REPLY) }] } }] } });
  });
  return used;
}

test('模型停用：按一次就自動換下一個並記住；不會換到 Pro 或 2.x', async ({ page }) => {
  const used = await mockModels(page, ['gemini-9.9-flash-lite', 'gemini-2.5-flash-lite', 'gemini-9.9-pro', 'gemini-3.5-flash'], { 'gemini-9.9-flash-lite': { status: 404 } });
  await ready(page, { storage: { 'crh.model': 'gemini-9.9-flash-lite' } });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('crh.model', 'gemini-9.9-flash-lite'));
  await page.fill('#event', '今天遲到');
  await generate(page);
  await expect(page.locator('#status')).toContainText('完成 ✓（gemini-3.5-flash）');
  expect(used).toEqual(['gemini-9.9-flash-lite', 'gemini-3.5-flash']);
  expect(await page.evaluate(() => localStorage.getItem('crh.model'))).toBe('gemini-3.5-flash');
});

test('每日額度用完：自動換下一個模型，下一次直接用可以用的，原本選的模型不變', async ({ page }) => {
  const daily = { status: 429, details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] }] };
  const used = await mockModels(page, ['gemini-3.5-flash-lite', 'gemini-3.5-flash'], { 'gemini-3.5-flash-lite': daily });
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await generate(page);
  await page.click('#btnRegenerate');
  await expect.poll(() => used.length).toBe(3);
  expect(used).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-flash']);
  expect(await page.evaluate(() => localStorage.getItem('crh.model'))).toBe('gemini-3.5-flash-lite');
});

test('重複儲存只算一筆；換一天另存新的；事件改寫過會先問', async ({ page }) => {
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('crh.history')).length);
  await page.fill('#studentName', '王小明');
  await page.fill('#event', '今天遲到');
  await generate(page);
  await page.click('#btnSave');
  await page.fill('#contact', '老師手動改過的內容');
  await page.click('#btnSave');
  await expect(page.locator('#toast')).toContainText('已更新');
  expect(await count()).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.history'))[0].contact)).toBe('老師手動改過的內容');
  await page.fill('#event', '另一件事');
  page.once('dialog', (d) => d.dismiss()); // 取消＝另存新的一筆
  await page.click('#btnSave');
  expect(await count()).toBe(2);
  await page.fill('#date', '2026-01-05');
  await page.click('#btnSave');
  expect(await count()).toBe(3);
});

test('重複儲存（批次）：全部存入按兩次不會重複', async ({ page }) => {
  await mockGemini(page);
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="3"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#batchProgressText')).toContainText('全部完成');
  await page.click('#btnBatchSaveAll');
  await page.click('#btnBatchSaveAll');
  await expect(page.locator('#toast')).toContainText('更新原本那筆');
  await page.click('.batch-card [data-bact="save"]');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.history')).length)).toBe(1);
});

test('卡住時可以取消；60 秒沒回應會自動停止，內容都保留', async ({ page }) => {
  await page.clock.install();
  await page.route(API, () => {}); // 永遠不回應
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await page.fill('#contact', '原本的內容');
  await page.click('#btnGenerate');
  await expect(page.locator('#btnCancelAi')).toBeVisible();
  await page.click('#btnCancelAi');
  await expect(page.locator('#status')).toContainText('已取消');
  await expect(page.locator('#btnGenerate')).toBeEnabled();
  await page.click('#btnGenerate');
  await expect(page.locator('#btnCancelAi')).toBeVisible();
  await page.clock.fastForward(61000);
  await expect(page.locator('#status')).toHaveText('產生失敗');
  await expect(page.locator('#toast')).toContainText('60 秒');
  await expect(page.locator('#contact')).toHaveValue('原本的內容');
});

const STATS = 'http://localhost:5180/__stats';
async function collectStats(page) {
  const sent = [];
  await page.addInitScript((u) => { window.__crhStatsUrl = u; navigator.sendBeacon = (url, body) => { fetch(url, { method: 'POST', body }); return true; }; }, STATS);
  await page.route(STATS, (route) => { sent.push(route.request().postData()); return route.fulfill({ status: 204 }); });
  return sent;
}

test('匿名統計：只送次數與代碼，不含姓名、內容、金鑰；失敗三次算卡住一次', async ({ page }) => {
  const sent = await collectStats(page);
  await mockGemini(page, (c, n) => (n <= 4 ? { status: 400, message: 'API key not valid' } : DEFAULT_REPLY));
  await ready(page);
  await page.goto('/');
  await page.fill('#studentName', '王小明');
  await page.fill('#event', '小明今天遲到');
  for (let i = 0; i < 4; i += 1) {
    await page.click('#btnGenerate');
    await expect(page.locator('#btnGenerate')).toBeEnabled();
    await expect(page.locator('#status')).toHaveText('產生失敗');
  }
  await generate(page);
  await expect.poll(() => sent.map((x) => JSON.parse(x).counts.genOk || 0).reduce((a, b) => a + b, 0), { timeout: 9000 }).toBe(1);
  const total = {};
  sent.forEach((x) => {
    const d = JSON.parse(x);
    expect(Object.keys(d).sort()).toEqual(['codes', 'counts', 'device', 'source', 'tool', 'version']);
    Object.entries({ ...d.counts, ...d.codes }).forEach(([k, v]) => { total[k] = (total[k] || 0) + v; });
  });
  expect(total).toEqual({ firstOpen: 1, dayOpen: 1, open: 1, genFail: 4, stuck: 1, genOk: 1, 400: 4 });
  expect(sent.join()).not.toMatch(/小明|遲到|TEST-KEY|key not valid/);
});

test('匿名統計：設定可關閉，關閉後完全不送；說明寫在設定與使用說明', async ({ page }) => {
  const sent = await collectStats(page);
  await ready(page, { storage: { 'crh.noStats': '1' } });
  await page.goto('/');
  await page.waitForTimeout(4500);
  expect(sent).toHaveLength(0);
  await page.click('#btnSettings');
  await expect(page.locator('#statsOn')).not.toBeChecked();
  await expect(page.locator('.stats-privacy')).toContainText('不會送出');
  await page.check('#statsOn');
  expect(await page.evaluate(() => localStorage.getItem('crh.noStats'))).toBeNull();
});

for (const [name, ua, href] of [
  ['Threads（Android）', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/129.0 Mobile Safari/537.36 Barcelona 350.0.0', /^intent:.*com\.android\.chrome/],
  ['LINE', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.0', /openExternalBrowser=1/],
  ['臉書（iPhone）', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]', null],
]) {
  test(`App 內建瀏覽器：${name} 顯示提醒，可以先在這裡用`, async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 375, height: 740 } });
    const page = await ctx.newPage();
    await ready(page);
    await page.goto('http://localhost:5180/');
    await expect(page.locator('#inAppBanner')).toBeVisible();
    if (href) await expect(page.locator('#inAppOpen')).toHaveAttribute('href', href);
    else await expect(page.locator('#inAppOpen')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.click('#inAppClose');
    await expect(page.locator('#inAppBanner')).toBeHidden();
    await ctx.close();
  });
}

test('一般瀏覽器不顯示內建瀏覽器提醒', async ({ page }) => {
  await ready(page);
  await page.goto('/');
  await expect(page.locator('#inAppBanner')).toBeHidden();
});

test('手機版：按下產生後，「取消」鈕在畫面內看得到', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.route(API, () => {});
  await ready(page);
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await page.click('#btnGenerate');
  await expect(page.locator('#btnCancelAi')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(900); // 等自動捲動停下來
  await expect(page.locator('#btnCancelAi')).toBeInViewport({ ratio: 1 });
});

// ---------------------------------------------------------------------------
// 手機第一個畫面、把網址傳到電腦
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
async function phonePage(browser, { ua = PHONE_UA, height = 667, ...opts } = {}) {
  const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 375, height }, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await ready(page, { key: false, onboarded: false, ...opts });
  await page.goto('http://localhost:5180/');
  return { ctx, page };
}

test('手機第一次打開：精簡歡迎畫面一次看完，按範例直接看到結果；第二次不再跳出', async ({ browser }) => {
  const { ctx, page } = await phonePage(browser);
  await expect(page.locator('#welcomeDialog')).toBeVisible();
  await expect(page.locator('#helpDialog')).toBeHidden();
  // 小手機也不用捲動，最下面的按鈕看得到
  await expect(page.locator('#welcomeDialog .welcome-foot [data-close]')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => { const d = document.querySelector('#welcomeDialog'); return d.scrollHeight <= d.clientHeight && document.documentElement.scrollWidth <= innerWidth; })).toBe(true);
  await page.click('#btnWelcomeDemo');
  await expect(page.locator('#keyPoints')).toHaveValue(/林小安/);
  await expect(page.locator('#demoNote [data-open-send]')).toBeVisible();
  await page.reload();
  await page.waitForTimeout(900);
  await expect(page.locator('#welcomeDialog')).toBeHidden();
  await ctx.close();
});

test('手機：傳到電腦只傳乾淨網址，LINE、寄信、複製都正確', async ({ browser }) => {
  const { ctx, page } = await phonePage(browser, { onboarded: true });
  await page.fill('#event', '王小明今天遲到');
  await page.click('#pcTip [data-open-send]');
  const dlg = page.locator('#sendDialog');
  await expect(dlg).toBeVisible();
  const line = decodeURIComponent(await dlg.locator('[data-send="line"]').getAttribute('href'));
  const mail = decodeURIComponent(await dlg.locator('[data-send="mail"]').getAttribute('href'));
  expect(line).toMatch(/^https:\/\/line\.me\/R\/share\?text=[^]*https:\/\/cagoooo\.github\.io\/counseling\/$/);
  expect(mail).toMatch(/^mailto:\?subject=.*&body=https:\/\/cagoooo\.github\.io\/counseling\/$/);
  expect(line + mail).not.toMatch(/王小明|遲到/);
  await dlg.locator('[data-send="copy"]').click();
  await expect(page.locator('#toast')).toContainText('已複製網址');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://cagoooo.github.io/counseling/');
  await ctx.close();
});

test('手機：傳到電腦提示關掉後不再出現；已設定金鑰或在內建瀏覽器時不重複顯示', async ({ browser }) => {
  const a = await phonePage(browser, { onboarded: true });
  await a.page.click('#pcTipClose');
  await a.page.reload();
  await expect(a.page.locator('#pcTip')).toBeHidden();
  await a.ctx.close();
  const b = await phonePage(browser, { onboarded: true, key: true });
  await expect(b.page.locator('#pcTip')).toBeHidden();
  await b.ctx.close();
  const c = await phonePage(browser, { onboarded: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Barcelona 350.0' });
  await expect(c.page.locator('#pcTip')).toBeHidden();
  await c.page.click('#inAppBanner [data-open-send]');
  await expect(c.page.locator('#sendDialog')).toBeVisible();
  await c.ctx.close();
});

test('手機：從歡迎畫面看金鑰申請教學；電腦第一次仍是完整說明、沒有傳到電腦提示', async ({ browser, page }) => {
  const { ctx, page: phone } = await phonePage(browser);
  await phone.click('#btnWelcomeHelp');
  await expect(phone.locator('#keyDialog')).toBeVisible();
  await expect(phone.locator('#btnKeyPage')).toBeInViewport();
  await ctx.close();
  await ready(page, { key: false, onboarded: false });
  await page.goto('/');
  await expect(page.locator('#helpDialog')).toBeVisible();
  await expect(page.locator('#pcTip')).toBeHidden();
});

// ---------------------------------------------------------------------------
// 金鑰一步一步設定
const AQ_KEY = `AQ.${'Ab8_test-fake'.repeat(4)}`; // 測試用假金鑰
const OLD_KEY = `AIza${'x'.repeat(35)}`;

test('金鑰引導：沒有金鑰按產生會開引導；一鍵貼上新格式金鑰，自動檢查、儲存並關閉', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockGemini(page);
  await ready(page, { key: false });
  await page.goto('/');
  await page.fill('#event', '今天遲到');
  await page.click('#btnGenerate');
  await expect(page.locator('#keyDialog')).toBeVisible();
  await expect(page.locator('#keyHint')).toContainText('複製提示詞');
  await expect(page.locator('#btnKeyPage')).toHaveAttribute('href', 'https://aistudio.google.com/apikey');
  await page.evaluate((k) => navigator.clipboard.writeText(`  "${k}"\n`), AQ_KEY);
  await page.click('#btnKeyPaste');
  await expect(page.locator('#keyStatus')).toContainText('設定完成');
  await expect(page.locator('#keyDialog')).toBeHidden();
  // 沒勾「記住」：只留在這個分頁
  expect(await page.evaluate(() => [sessionStorage.getItem('crh.apiKey'), localStorage.getItem('crh.apiKey'), localStorage.getItem('crh.model')])).toEqual([AQ_KEY, null, 'gemini-3.5-flash-lite']);
  await generate(page);
  await expect(page.locator('#keyPoints')).not.toHaveValue('');
});

test('金鑰引導：貼錯東西當場說明，不會送去 Google；舊格式與被換行切斷的金鑰也收', async ({ page }) => {
  let asked = 0;
  await page.route(API, (route) => { if (route.request().method() === 'GET') asked += 1; return route.fulfill({ status: 400, headers: CORS, json: { error: { message: 'API key not valid', details: [{ '@type': 'x/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } } }); });
  await ready(page, { key: false });
  await page.goto('/');
  await page.click('#btnSettings');
  await page.click('#btnSettingsGuide');
  for (const [text, why] of [
    ['', '還沒有貼上'], ['https://aistudio.google.com/apikey', '網址'], ['AIzaSyAbc123', '少了一段'], ['AQ.Ab8', '少了一段'],
    ['AIza...x9Qk', '縮短顯示'], ['teacher@example.com', '信箱'], ['gen-lang-client-0123456789', '專案編號'], ['sk-abcdefghijklmnopqrstuvwx', '其他 AI'], ['今天下課搶球', '不像金鑰'],
  ]) {
    await page.fill('#keyInput', text);
    await page.click('#btnKeySave');
    await expect(page.locator('#keyStatus'), text).toContainText(why);
  }
  expect(asked).toBe(0);
  await page.fill('#keyInput', `${OLD_KEY.slice(0, 20)} ${OLD_KEY.slice(20)}`);
  await page.click('#btnKeySave');
  await expect(page.locator('#keyStatus')).toContainText('金鑰無效');
  expect(asked).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem('crh.apiKey'))).toBe(null); // 沒通過就不存
});

test('金鑰引導：手機一樣能用、沒有水平捲動；內建瀏覽器會先提醒不能登入 Google', async ({ browser }) => {
  const { ctx, page } = await phonePage(browser, { onboarded: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Barcelona 350.0' });
  await page.click('#btnSettings');
  await page.click('#btnSettingsGuide');
  await expect(page.locator('#keyInApp')).toBeVisible();
  const m = await page.evaluate(() => { const d = document.querySelector('#keyDialog'); return { over: d.scrollWidth - d.clientWidth, font: Math.min(...[...d.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().width && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))) }; });
  expect(m.over).toBeLessThanOrEqual(0);
  expect(m.font).toBeGreaterThanOrEqual(14);
  await ctx.close();
});

test('過期模型：選單沒有 2.x；以前存過 2.x 直接改用新的，不會先撞一次', async ({ page }) => {
  const used = await mockModels(page, ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'], {});
  await ready(page, { storage: { 'crh.model': 'gemini-2.5-flash' } });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('crh.model', 'gemini-2.5-flash'));
  await page.fill('#event', '今天遲到');
  await generate(page);
  expect(used).toEqual(['gemini-3.5-flash-lite']);
  await page.click('#btnSettings');
  await page.click('#btnFetchModels');
  await expect(page.locator('#settingsStatus')).toContainText('找到 3 個');
  expect((await page.locator('#modelSelect option').evaluateAll((o) => o.map((x) => x.value))).filter((v) => /-[12]\./.test(v))).toEqual([]);
});

test('過期模型：金鑰只剩 2.x 時直接說明原因，不去試', async ({ page }) => {
  const used = await mockModels(page, ['gemini-2.5-flash', 'gemini-2.0-flash'], {});
  await ready(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('crh.model'));
  await page.fill('#event', '今天遲到');
  await page.click('#btnGenerate');
  await expect(page.locator('body')).toContainText('舊模型已經停用');
  expect(used).toEqual([]);
});

// ---------------------------------------------------------------------------
// 更新通知：開著舊版網頁時網站換新版（用獨立的小伺服器，中途把版本號換掉）
async function versionServer() {
  const real = JSON.parse(readFileSync('version.json', 'utf8')).version;
  const state = { version: real };
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
    try {
      const body = readFileSync(`.${path}`);
      const ext = extname(path);
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); // 和 GitHub Pages 一樣會快取 10 分鐘
      res.end(types[ext] ? body.toString('utf8').replaceAll(real, state.version) : body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => { server.listen(0, ok); });
  return { state, real, url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}

for (const vp of [{ name: '電腦', width: 1280, height: 800 }, { name: '手機', width: 375, height: 667 }]) {
  test(`更新通知（${vp.name}）：開著舊版時換新版會跳通知，按下去換成新版、草稿還在`, async ({ page }) => {
    const srv = await versionServer();
    try {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await ready(page);
      await page.goto(`${srv.url}?sw=1`);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 });
      await page.fill('#event', '更新前寫的草稿');
      await page.waitForTimeout(1200);
      await expect(page.locator('#sw-update-bar')).toHaveCount(0); // 還沒有新版，不能亂跳
      srv.state.version = '2099.01.01-1';
      await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // 老師切回這個分頁
      await expect(page.locator('#sw-update-bar')).toContainText('有新版本');
      await expect(page.locator('#sw-go')).toBeInViewport({ ratio: 1 });
      await page.click('#sw-go');
      await expect(page.locator('#appVersion')).toHaveText('v2099.01.01-1', { timeout: 10000 });
      await expect(page.locator('#event')).toHaveValue('更新前寫的草稿');
      await page.waitForTimeout(1500);
      await expect(page.locator('#sw-update-bar')).toHaveCount(0); // 換好就不再跳
    } finally { srv.close(); }
  });
}

test('更新通知（App 內建瀏覽器沒有 Service Worker）：一樣會跳通知並換成新版', async ({ page }) => {
  const srv = await versionServer();
  try {
    await page.addInitScript(() => { delete Navigator.prototype.serviceWorker; });
    await ready(page);
    await page.goto(srv.url);
    expect(await page.evaluate(() => 'serviceWorker' in navigator)).toBe(false);
    srv.state.version = '2099.01.01-1';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('#sw-update-bar')).toContainText('有新版本');
    await page.click('#sw-go');
    await expect(page.locator('#appVersion')).toHaveText('v2099.01.01-1', { timeout: 10000 });
  } finally { srv.close(); }
});

// ---------------------------------------------------------------------------
// 舊版網頁快取配到新版程式：自動自癒、不報錯、不無限重整、不混搭離線快取
async function mismatchServer({ staleHtmlCount = 1 } = {}) {
  const real = JSON.parse(readFileSync('version.json', 'utf8')).version;
  const oldVer = '2026.11.17-1';
  const freshHtml = readFileSync('index.html', 'utf8');
  // 模擬 2026.11.17-1 的舊網頁：版本號是舊的，且沒有後來才加的 #inAppBanner
  const staleHtml = freshHtml
    .replaceAll(`?v=${real}`, `?v=${oldVer}`)
    .replace(/<div class="inapp-banner[\s\S]*?<\/div>\s*<\/div>/, '');
  let htmlHits = 0;
  let staleLeft = staleHtmlCount;
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
    if (path === '/index.html') {
      htmlHits += 1;
      const useStale = staleLeft > 0;
      if (staleLeft > 0) staleLeft -= 1;
      res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'max-age=600' });
      res.end(useStale ? staleHtml : freshHtml);
      return;
    }
    try {
      const body = readFileSync(`.${path}`);
      const ext = extname(path);
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => { server.listen(0, ok); });
  return {
    real,
    oldVer,
    url: `http://localhost:${server.address().port}/`,
    getHtmlHits: () => htmlHits,
    setStaleLeft: (n) => { staleLeft = n; },
    close: () => server.close(),
  };
}

test('版本錯位自癒：舊版網頁配到新版程式時自動重抓新版、不報錯、不送假錯誤統計、草稿保留', async ({ page }) => {
  const srv = await mismatchServer({ staleHtmlCount: 1 });
  try {
    const errors = trackErrors(page);
    const sent = await collectStats(page);
    await ready(page, { storage: { 'crh.draft': { form: { event: '舊快取重抓前的草稿' } } } });
    await page.goto(srv.url);
    // 自動重抓後，頁面上應已換成新版 HTML（有 #inAppBanner 且版本符合）
    await expect(page.locator('#inAppBanner')).toBeAttached({ timeout: 10000 });
    const scriptSrc = await page.locator('script[src*="app.js"]').getAttribute('src');
    expect(scriptSrc).toContain(`v=${srv.real}`);
    await expect(page.locator('#event')).toHaveValue('舊快取重抓前的草稿');
    await page.click('#btnSettings');
    await expect(page.locator('#settingsDialog')).toBeVisible();
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
    const hasJsErr = sent.some((x) => { const d = JSON.parse(x); return (d.counts && d.counts.jsError) || Object.keys(d.codes || {}).some((k) => k.startsWith('js:')); });
    expect(hasJsErr).toBe(false);
  } finally { srv.close(); }
});

test('版本錯位自癒：若重試仍拿到舊網頁不陷入無限重整，顯示友善更新條且手動點擊可恢復', async ({ page }) => {
  const srv = await mismatchServer({ staleHtmlCount: 99 });
  try {
    const errors = trackErrors(page);
    const sent = await collectStats(page);
    await ready(page);
    await page.goto(srv.url);
    await expect(page.locator('#crh-ver-heal-bar')).toBeVisible({ timeout: 10000 });
    const hitsAfterStop = srv.getHtmlHits();
    await page.waitForTimeout(1200);
    expect(srv.getHtmlHits()).toBe(hitsAfterStop); // 不會無限重整
    expect(hitsAfterStop).toBeLessThanOrEqual(3);
    expect(errors).toEqual([]);
    expect(sent.some((x) => JSON.parse(x).counts?.jsError)).toBe(false);
    // 伺服器恢復提供新版後，點按鈕即可恢復正常
    srv.setStaleLeft(0);
    await page.click('#crh-ver-heal-go');
    await expect(page.locator('#inAppBanner')).toBeAttached({ timeout: 10000 });
    await expect(page.locator('#crh-ver-heal-bar')).toHaveCount(0);
    await page.click('#btnSettings');
    await expect(page.locator('#settingsDialog')).toBeVisible();
  } finally { srv.close(); }
});

test('版本錯位自癒：同版已重試過一次時不再自動發請求重整，直接顯示友善更新條', async ({ page }) => {
  const srv = await mismatchServer({ staleHtmlCount: 1 });
  try {
    const errors = trackErrors(page);
    await page.addInitScript((v) => { sessionStorage.setItem('crh.verHeal', v); }, srv.real);
    await ready(page);
    await page.goto(srv.url);
    await expect(page.locator('#crh-ver-heal-bar')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(800);
    expect(srv.getHtmlHits()).toBe(1); // 只有首次開啟，不會再自動重抓或無限重整
    expect(errors).toEqual([]);
  } finally { srv.close(); }
});

test('Service Worker 快取防護：離線時新版快取不會把不同版本號的 JS 混搭給舊網頁', async ({ page, context }) => {
  const srv = await versionServer();
  try {
    await ready(page);
    await page.goto(`${srv.url}?sw=1`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 });
    await context.setOffline(true);
    const sameOk = await page.evaluate((v) => fetch(`./app.js?v=${v}`).then((r) => r.ok).catch(() => false), srv.real);
    const mismatchOk = await page.evaluate(() => fetch('./app.js?v=2026.11.17-1').then((r) => r.ok).catch(() => false));
    expect(sameOk).toBe(true);
    expect(mismatchOk).toBe(false);
  } finally {
    await context.setOffline(false);
    srv.close();
  }
});

// ---------------------------------------------------------------------------
// 2026.12.25 體驗與安全強化：語音不吃字、批次秒停與防誤關、Email 遮蔽與 CSV 防呆、歷程複製、誤刪復原、PWA 圖示快取
test('語音輸入：停止時保留未定案的最後半句並存檔；批次補充說明也支援語音輸入', async ({ page }) => {
  await page.addInitScript(() => {
    window.__srList = [];
    window.SpeechRecognition = class FakeSR {
      constructor() { window.__srList.push(this); }
      start() { this.started = true; }
      stop() { if (this.onend) this.onend(); }
    };
  });
  await ready(page);
  await page.goto('/');
  await page.click('.mic[data-target="event"]');
  await page.evaluate(() => {
    const sr = window.__srList.at(-1);
    sr.onresult({
      resultIndex: 0,
      results: [
        Object.assign([{ transcript: '下課搶球，' }], { isFinal: true }),
        Object.assign([{ transcript: '已先道歉' }], { isFinal: false }),
      ],
    });
  });
  await page.click('.mic[data-target="event"]'); // 停止錄音
  await expect(page.locator('#event')).toHaveValue('下課搶球，已先道歉');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.draft')).form.event)).toBe('下課搶球，已先道歉');

  // 批次模式補充說明也支援語音輸入且保留未定案文字
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="1"]');
  await page.click('.mic[data-target="bNote"]');
  await page.evaluate(() => {
    const sr = window.__srList.at(-1);
    sr.onresult({
      resultIndex: 0,
      results: [Object.assign([{ transcript: '忘記帶聯絡簿' }], { isFinal: false })],
    });
  });
  await page.click('.mic[data-target="bNote"]');
  await expect(page.locator('#bNote')).toHaveValue('忘記帶聯絡簿');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.batch')).seats['1'].note)).toBe('忘記帶聯絡簿');
});

test('批次停止秒停與離開提醒：卡在慢網路時按停止立刻取消；公用電腦未備份時觸發離開確認', async ({ page }) => {
  await page.route(API, () => {}); // 模擬網路一直卡住沒回應
  await ready(page);
  await page.goto('/');
  await page.click('#tabBatch');
  await page.click('.seat[data-seat="1"]');
  await page.click('#batchTagLib [data-tag="遲到"]');
  await page.click('#btnBatchGenerate');
  await expect(page.locator('#btnBatchStop')).toBeVisible();
  // 批次產生中應有離開確認
  const warnBusy = await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  expect(warnBusy).toBe(true);
  await page.click('#btnBatchStop');
  await expect(page.locator('#btnBatchGenerate')).toBeEnabled({ timeout: 2500 });
  await expect(page.locator('#batchProgressText')).toContainText('已停止');
  await expect(page.locator('.batch-card.has-error')).toHaveCount(0);
  // 一般模式閒置時不打擾
  const warnIdle = await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  expect(warnIdle).toBe(false);

  // 公用電腦模式有未備份紀錄時應有離開確認，備份後解除
  await page.evaluate(() => localStorage.setItem('crh.history', JSON.stringify([{ id: 'p1', savedAt: '2026-12-25T01:00:00Z', form: { studentName: '王小明' }, keyPoints: 'k', contact: 'c' }])));
  await page.click('#btnSettings');
  page.once('dialog', (d) => d.accept());
  await page.check('#publicMode');
  const warnPublic = await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  expect(warnPublic).toBe(true);
  await page.click('#settingsDialog [data-close]');
  await page.click('#btnHistory');
  await Promise.all([page.waitForEvent('download'), page.click('#btnBackup')]);
  const warnBacked = await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  expect(warnBacked).toBe(false);
});

test('隱私與匯出防呆：送出前自動遮蔽 Email；CSV 匯出防範 Excel 公式誤判', async ({ page }) => {
  const calls = await mockGemini(page);
  await ready(page, {
    storage: {
      'crh.history': [
        { id: 'f1', savedAt: '2026-12-25T01:00:00Z', form: { studentName: '王小明', date: '2026-12-25', method: '電話聯繫', categories: ['生活常規'] }, keyPoints: '=SUM(A1:A2)', contact: '- 作業缺交\n+1 遲到' },
      ],
    },
  });
  await page.goto('/');
  await page.fill('#event', '家長來信 mom.lin@gmail.com 並副本 dad_01@mail2.smes.tyc.edu.tw 討論近況');
  await generate(page);
  expect(calls[0].user).toContain('[信箱已遮蔽]');
  expect(calls[0].user).not.toMatch(/mom\.lin|dad_01|gmail\.com|smes\.tyc/);

  await page.click('#btnHistory');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExportCsv')]);
  const csv = readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain(`"'=SUM(A1:A2)"`);
  expect(csv).toContain(`"'- 作業缺交`);
});

test('紀錄本：一鍵複製個案歷程（依時間由舊到新、僅含篩選結果）且手機不爆版', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const mk = (id, name, date, cat, kp, ct) => ({ id, savedAt: `${date}T08:00:00.000Z`, form: { studentName: name, date, method: '個別晤談', categories: [cat] }, keyPoints: kp, contact: ct });
  await ready(page, {
    storage: {
      'crh.history': [
        mk('1', '王小明', '2026-10-06', '學習適應', '第二次上課專注度提升。', '教師鼓勵持續保持。'),
        mk('2', '陳美美', '2026-10-10', '情緒困擾', '美美心情低落。', '導師陪伴傾聽。'),
        mk('3', '王小明', '2026-09-15', '人際關係', '第一次與同學搶球。', '引導道歉並約定先用說的。'),
      ],
    },
  });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.click('#btnHistory');
  await page.selectOption('#historyStudent', '王小明');
  const over = await page.evaluate(() => { const d = document.querySelector('#historyDialog'); return d.scrollWidth - d.clientWidth; });
  expect(over).toBeLessThanOrEqual(0);
  await page.click('#btnCopyTimeline');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('【個案輔導歷程｜王小明】');
  expect(clip).toContain('第 1 次');
  expect(clip).toContain('第 2 次');
  expect(clip.indexOf('第一次與同學搶球')).toBeLessThan(clip.indexOf('第二次上課專注度提升'));
  expect(clip).not.toContain('陳美美');
});

test('紀錄本：刪除單筆可於 5 秒內按復原救回，筆數與資料同步還原', async ({ page }) => {
  const mk = (id, name, date) => ({ id, savedAt: `${date}T08:00:00.000Z`, form: { studentName: name, date, method: '個別晤談', categories: ['生活常規'] }, keyPoints: `${name}重點`, contact: `${name}聯繫` });
  await ready(page, { storage: { 'crh.history': [mk('1', '王小明', '2026-10-06'), mk('2', '陳美美', '2026-10-05')] } });
  await page.goto('/');
  await page.click('#btnHistory');
  await expect(page.locator('.history-item')).toHaveCount(2);
  await page.locator('.history-item[data-id="1"] [data-act="delete"]').click();
  await expect(page.locator('.history-item')).toHaveCount(1);
  await expect(page.locator('#historyCount')).toHaveText('1');
  await expect(page.locator('#historyUndoBar')).toBeVisible();
  await page.click('#btnHistoryUndo');
  await expect(page.locator('#historyUndoBar')).toBeHidden();
  await expect(page.locator('.history-item')).toHaveCount(2);
  await expect(page.locator('#historyCount')).toHaveText('2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('crh.history')).map((r) => r.id))).toEqual(['1', '2']);
});

test('PWA 預先快取包含 manifest 所有圖示（含 maskable）', async () => {
  const manifest = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
  const sw = readFileSync('sw.js', 'utf8');
  for (const icon of manifest.icons) {
    expect(sw).toContain(`./${icon.src}`);
  }
});
