'use strict';

(() => {
  const APP_VERSION = '2026.12.25-7';

  // ---------- 舊版網頁快取配到新版程式：自動自癒，不當機、不送假錯誤 ----------
  // GitHub Pages 會忽略 ?v=... 直接給最新 app.js；若手機仍開著舊版 index.html，
  // 頁面可能缺新元件導致啟動崩潰。一進場先核對版本，不合就清快取重抓新版網頁（每版最多自動重整一次）。
  const HEAL_KEY = 'crh.verHeal';
  const htmlVer = (document.querySelector('script[src*="app.js"]')?.src.match(/v=([\d.-]+)/) || [])[1] || '';
  if (htmlVer && htmlVer !== APP_VERSION) {
    const clearAppCaches = async () => {
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => k.startsWith('crh-')).map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          else if (reg) await reg.update().catch(() => {});
        }
      } catch { /* 無痕模式或內建瀏覽器不支援時略過 */ }
    };
    const showHealBar = () => {
      if (document.getElementById('crh-ver-heal-bar') || !document.body) return;
      if (!document.getElementById('crh-ver-heal-style')) {
        const s = document.createElement('style');
        s.id = 'crh-ver-heal-style';
        s.textContent = '#crh-ver-heal-bar{position:fixed;z-index:10000;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);width:max-content;max-width:calc(100vw - 24px);display:flex;align-items:center;gap:12px;background:#1f4d44;color:#fff;padding:12px 14px 12px 18px;border-radius:16px;box-shadow:0 14px 34px -10px rgba(0,0,0,.45);font:16px/1.5 "PingFang TC","Microsoft JhengHei","Noto Sans TC",system-ui,sans-serif}#crh-ver-heal-bar .vh-msg{display:flex;flex-direction:column}#crh-ver-heal-bar .vh-sub{font-size:14px;opacity:.85}#crh-ver-heal-go{cursor:pointer;border:0;font:inherit;background:#f3b46b;color:#3b2406;font-weight:700;padding:8px 16px;border-radius:999px;white-space:nowrap}@media (max-width:560px){#crh-ver-heal-bar{left:12px;right:12px;top:auto;bottom:max(12px,env(safe-area-inset-bottom));transform:none;width:auto;flex-direction:column;align-items:stretch}#crh-ver-heal-go{min-height:48px;border-radius:14px;font-size:17px}}';
        document.head.appendChild(s);
      }
      const b = document.createElement('div');
      b.id = 'crh-ver-heal-bar';
      b.setAttribute('role', 'status');
      b.setAttribute('aria-live', 'polite');
      b.innerHTML = '<div class="vh-msg"><strong>✨ 輔導紀錄小幫手已更新</strong><span class="vh-sub">請按一下重新整理載入最新畫面，填寫中的內容都會保留。</span></div><button type="button" id="crh-ver-heal-go">重新整理</button>';
      document.body.appendChild(b);
      document.getElementById('crh-ver-heal-go').addEventListener('click', () => {
        try { sessionStorage.removeItem(HEAL_KEY); } catch { /* 忽略 */ }
        Promise.allSettled([
          clearAppCaches(),
          fetch(location.href, { cache: 'reload', headers: { Accept: 'text/html' } }),
        ]).finally(() => location.reload());
      });
    };
    let tried = false;
    try { tried = sessionStorage.getItem(HEAL_KEY) === APP_VERSION; } catch { tried = true; }
    if (tried) {
      showHealBar();
      return;
    }
    try { sessionStorage.setItem(HEAL_KEY, APP_VERSION); } catch { /* 忽略 */ }
    (async () => {
      try {
        const res = await fetch(location.href, { cache: 'reload', headers: { Accept: 'text/html' } });
        const html = res.ok ? await res.text() : '';
        if (!html.includes(`v=${APP_VERSION}`)) { showHealBar(); return; }
        await clearAppCaches();
        location.reload();
      } catch {
        showHealBar();
      }
    })();
    return;
  }
  try { sessionStorage.removeItem(HEAL_KEY); } catch { /* 忽略 */ }

  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const KEYS = {
    apiKey: 'crh.apiKey',
    model: 'crh.model',
    history: 'crh.history',
    draft: 'crh.draft',
    batch: 'crh.batch',
    view: 'crh.view',
    roster: 'crh.roster',
    lastBackup: 'crh.lastBackup',
    publicMode: 'crh.publicMode',
    format: 'crh.format',
    onboarded: 'crh.onboarded',
    models: 'crh.models', // 這把金鑰可用的模型清單（自動換模型用）
    badModels: 'crh.badModels', // 暫時不用的模型：{ 模型: 到期時間 }
    noStats: 'crh.noStats', // '1'＝老師關閉匿名統計
    lastOpen: 'crh.lastOpen',
    pcTipClosed: 'crh.pcTipClosed', // '1'＝手機上關掉了「傳到電腦」提示
  };

  const CATEGORIES = ['人際關係', '情緒困擾', '學習適應', '生活常規', '行為偏差', '家庭關係', '身心健康', '校園安全', '生涯興趣', '其他'];
  // 國小常見狀況標籤（依類別分組；點選後會自動勾選所屬類別）
  const DETAILS_MAP = {
    生活常規: ['遲到', '作業缺交', '上課干擾', '忘記帶用品', '整潔習慣待加強', '不當使用 3C', '說髒話', '破壞公物'],
    學習適應: ['注意力不集中', '學習動機低落', '成績退步', '作業品質不佳', '上課打瞌睡', '考試焦慮'],
    情緒困擾: ['情緒低落', '焦慮緊張', '易怒衝動', '哭泣不止', '退縮不語', '自傷言語或行為'],
    人際關係: ['同儕衝突', '肢體碰撞', '言語嘲笑', '被排擠', '疑似霸凌', '網路不當留言'],
    行為偏差: ['頂撞師長', '說謊', '拿取他人物品'],
    家庭關係: ['家長反映', '作息不正常', '親子衝突', '家庭變故', '疑似受虐或疏忽'],
    校園安全: ['危險行為', '奔跑受傷', '攜帶危險物品'],
    身心健康: ['身體不適', '飲食問題', '睡眠不足'],
  };
  const DETAIL_TO_CAT = Object.fromEntries(Object.entries(DETAILS_MAP).flatMap(([cat, tags]) => tags.map((t) => [t, cat])));
  // 可能屬於法定通報事項的標籤
  const SENSITIVE_TAGS = ['自傷言語或行為', '疑似霸凌', '疑似受虐或疏忽', '攜帶危險物品'];
  const ACTIONS = ['傾聽與同理', '口頭提醒規勸', '引導換位思考', '約定改善目標', '給予正向鼓勵', '安排同儕協助', '調整座位', '聯絡家長', '轉介輔導室', '持續觀察'];
  const METHODS = ['個別晤談', '團體晤談', '電話聯繫', '聯絡簿', '家庭訪問', '線上訊息', '其他'];
  const LOCATIONS = ['原班教室', '導師辦公室', '輔導室', '走廊', '操場', '健康中心', '電話／線上'];

  const OTHER_CODES = ['乙生', '丙生', '丁生', '戊生', '己生', '庚生', '辛生', '壬生', '癸生'];
  const TARGET_LABEL = {
    student: '學生本人（教師未聯繫家長）',
    parent: '家長',
    both: '學生本人及家長',
    teacher: '其他教師／輔導室',
  };
  const TARGET_RULE = {
    student: '本次為教師與學生本人晤談，教師「沒有」聯繫家長。內容不得提及聯繫家長、家長回應或請家長配合等事項。',
    parent: '本次為教師與家長聯繫。請描述聯繫的緣由與教師向家長說明的內容；家長的回應與親師共識只有資料中有寫才描述，沒寫就不要自行描述家長的反應。',
    both: '本次教師先與學生本人晤談，並另外聯繫家長。請依序描述與學生的晤談，以及教師向家長說明的內容；家長的回應與親師共識只有資料中有寫才描述，沒寫就不要自行描述家長的反應。',
    teacher: '本次為教師與其他教師或輔導室討論學生狀況。請描述討論的內容、彼此的觀察與後續分工。',
  };
  const LENGTH_SPEC = {
    short: { kp: '20～40 字', ct: '80～150 字' },
    normal: { kp: '30～60 字', ct: '150～250 字' },
    long: { kp: '40～80 字', ct: '250～400 字' },
  };
  const REWRITE_RULE = {
    gentle: '改寫得更溫和、更具同理心，多描述學生的努力與成長的可能，但不得改變任何事實。',
    objective: '改寫得更客觀中立，刪除主觀評價、推測與情緒性字眼，只保留可觀察的行為與具體處置。',
    concise: '在不遺漏關鍵事實的前提下改寫得更精簡，篇幅約為原本的六成。',
    detail: '在不捏造任何新事實的前提下，把敘述寫得更完整通順，讓事件脈絡、教師引導與後續做法的銜接更清楚。',
  };
  const REWRITE_LABEL = { gentle: '更溫和', objective: '更客觀', concise: '更精簡', detail: '更完整' };

  const TEMPLATES = [
    {
      label: '同儕衝突', cats: ['人際關係', '生活常規'], details: ['同儕衝突', '肢體碰撞'], actions: ['傾聽與同理', '引導換位思考'],
      event: '下課時他和同學在走廊搶球，一生氣推了同學一把，同學跌倒膝蓋擦傷。他一開始覺得是對方先搶球，不覺得自己有錯。',
      handling: '先確認受傷的同學到保健室處理，再分別聽兩人說明經過。引導他說出當下生氣的感受，討論推人可能造成的危險，一起想下次生氣時可以先深呼吸、用說的或請老師幫忙。',
      response: '他冷靜後承認推人不對，主動向同學道歉，說下次會先用說的。',
    },
    {
      label: '上課分心', cats: ['學習適應'], details: ['注意力不集中', '作業品質不佳'], actions: ['約定改善目標', '調整座位'],
      event: '最近數學課常玩橡皮擦、和隔壁同學講話，提醒後很快又分心，習作也常寫不完。',
      handling: '下課找他個別聊聊，了解是聽不懂還是覺得無聊。他說分數的部分聽不太懂。和他約定上課不懂就舉手，並把座位調到靠近老師，下課利用十分鐘一起複習。',
      response: '他願意試試看，說會先把習作完成再去玩。',
    },
    {
      label: '作業缺交', cats: ['學習適應', '生活常規'], details: ['作業缺交'], actions: ['約定改善目標', '安排同儕協助'],
      event: '這兩週作業缺交五次，問他都說忘記帶或沒寫。',
      handling: '和他一起檢查聯絡簿的登記習慣，教他回家先看聯絡簿、寫完一項就打勾，並約定每天放學前由小老師提醒他。',
      response: '他說回家常常先看電視就忘了，答應會先寫完作業再看電視。',
    },
    {
      label: '情緒低落', cats: ['情緒困擾', '人際關係'], details: ['情緒低落', '退縮不語'], actions: ['傾聽與同理', '持續觀察'],
      event: '這幾天看起來悶悶不樂，下課都一個人坐在位子上，問他也只說沒事。',
      handling: '利用午休個別陪伴聊天，先聊他喜歡的事，再慢慢問近況。他說好朋友最近都跟別人玩，覺得被冷落。老師同理他的感受，和他討論可以主動邀請同學一起玩，也可以多認識其他同學。',
      response: '他說明天想試著邀好朋友一起打躲避球，也知道有心事可以找老師說。',
    },
    {
      label: '危險行為', cats: ['校園安全', '生活常規'], details: ['危險行為'], actions: ['口頭提醒規勸', '引導換位思考'],
      event: '美勞課時拿著剪刀在教室裡揮來揮去玩鬧，差點刺到旁邊的同學。',
      handling: '立刻請他放下剪刀，課後個別說明剪刀的正確使用方式和可能造成的傷害，請他想想如果被刺到的是自己會有什麼感覺。',
      response: '他了解這樣很危險，向同學道歉，答應之後會正確使用剪刀。',
    },
    {
      label: '遲到常規', cats: ['生活常規'], details: ['遲到', '作息不正常'], actions: ['約定改善目標'],
      event: '這個月已經遲到六次，常錯過早自習。他說早上爸媽很早出門，自己起不來。',
      handling: '和他討論前一晚的作息，建議早點睡並自己設定鬧鐘，同時說明準時到校的重要。',
      response: '他答應今晚十點前睡覺，並試著用鬧鐘自己起床。',
    },
  ];

  const SEAT_MAX = 35;
  const BATCH_LIMIT = 10;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 儲存（私密視窗或封鎖儲存時不會壞） ----------
  const store = {
    get(area, k) { try { return window[area].getItem(k); } catch { return null; } },
    set(area, k, v) { try { window[area].setItem(k, v); return true; } catch { return false; } },
    del(area, k) { try { window[area].removeItem(k); } catch { /* 忽略 */ } },
  };
  const getApiKey = () => store.get('sessionStorage', KEYS.apiKey) || store.get('localStorage', KEYS.apiKey) || '';
  const isKeyRemembered = () => !!store.get('localStorage', KEYS.apiKey);
  function setApiKey(key, remember) {
    store.del('localStorage', KEYS.apiKey);
    store.del('sessionStorage', KEYS.apiKey);
    if (key) store.set(remember ? 'localStorage' : 'sessionStorage', KEYS.apiKey, key);
  }
  // 2.x 以前的模型已停用，或新金鑰不能用：不列進選單，以前存過的也當作沒選，會自動挑新的
  const modelVersion = (id) => parseFloat((String(id).match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const isOldModel = (id) => modelVersion(id) > 0 && modelVersion(id) < 3;
  const getModel = () => {
    const m = store.get('localStorage', KEYS.model) || '';
    return isOldModel(m) ? '' : m;
  };
  const setModel = (m) => (m ? store.set('localStorage', KEYS.model, m) : store.del('localStorage', KEYS.model));

  // 公用電腦模式：草稿、批次、紀錄本、名冊改存在「這個分頁」（sessionStorage），關閉分頁就清除
  const DATA_KEYS = ['draft', 'batch', 'history', 'roster', 'lastBackup'];
  const isPublicMode = () => store.get('localStorage', KEYS.publicMode) === '1';
  const dataArea = () => (isPublicMode() ? 'sessionStorage' : 'localStorage');

  // 學校紀錄格式：兩個欄位的名稱與字數上限（0＝不限）
  const DEFAULT_FORMAT = { kpLabel: '輔導內容重點', kpMax: 0, ctLabel: '聯繫內容', ctMax: 0 };
  function loadFormat() {
    try {
      return { ...DEFAULT_FORMAT, ...JSON.parse(store.get('localStorage', KEYS.format) || '{}') };
    } catch { return { ...DEFAULT_FORMAT }; }
  }
  let fmt = loadFormat();

  function loadHistory() {
    try { return JSON.parse(store.get(dataArea(), KEYS.history) || '[]'); } catch { return []; }
  }
  // 回傳有沒有真的存進去；存不進去時由這裡顯示原因，呼叫端不可再顯示「已存入」
  function saveHistory(list) {
    if (store.set(dataArea(), KEYS.history, JSON.stringify(list))) return true;
    toast('⚠️ 沒有存進紀錄本：瀏覽器空間已滿或不允許儲存（例如私密視窗）。請先「複製」內容，並到紀錄本「備份成檔案」', 'error', 9000);
    track('saveFail');
    return false;
  }

  // ---------- 小工具 ----------
  let toastTimer;
  function toast(msg, type = '', ms = 2600) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
  }
  function setStatus(msg, type = '') {
    const el = $('#status');
    el.textContent = msg;
    el.className = `status ${type}`;
  }
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const countChars = (s) => s.replace(/\s/g, '').length;
  const toOneParagraph = (s) => String(s || '').replace(/\r/g, '').replace(/\s*\n+\s*/g, '').trim();
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  function rocDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
    const [y, m, d] = iso.split('-').map(Number);
    return `${y - 1911} 年 ${m} 月 ${d} 日`;
  }
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const categoriesFromDetails = (details) => [...new Set(details.map((d) => DETAIL_TO_CAT[d]).filter(Boolean))];

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
      return ok;
    }
  }

  // ---------- 標籤 UI ----------
  function tagLibHtml(selected = []) {
    return Object.entries(DETAILS_MAP).map(([cat, tags]) => `
      <div class="tag-group">
        <h4>${cat}</h4>
        <div class="chips small">${tags.map((t) => {
          const on = selected.includes(t);
          const warn = SENSITIVE_TAGS.includes(t) ? ' warn-tag' : '';
          return `<button type="button" class="chip-btn${on ? ' on' : ''}${warn}" data-tag="${t}" aria-pressed="${on}">${t}</button>`;
        }).join('')}</div>
      </div>`).join('');
  }
  function actionsHtml(selected = []) {
    return ACTIONS.map((a) => {
      const on = selected.includes(a);
      return `<button type="button" class="chip-btn action${on ? ' on' : ''}" data-action="${a}" aria-pressed="${on}">${a}</button>`;
    }).join('');
  }
  function toggleChip(btn) {
    const on = !btn.classList.contains('on');
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on);
    return on;
  }
  function renderReportNotice(el, details) {
    const hits = details.filter((d) => SENSITIVE_TAGS.includes(d));
    el.hidden = !hits.length;
    if (hits.length) {
      el.innerHTML = `⚠️ 你點選了「${hits.map(escapeHtml).join('」「')}」。這類事件可能屬於<strong>法定通報事項</strong>（如兒少保護、校安通報、校園霸凌），請依學校流程在時限內完成通報，並告知輔導室與學務處。輔導紀錄只是紀錄，不能取代通報。`;
    }
  }

  function renderStatic() {
    $('#categories').innerHTML = CATEGORIES.map((c) => `<label><input type="checkbox" value="${c}"><span>${c}</span></label>`).join('');
    $$('.method-select').forEach((s) => { s.innerHTML = METHODS.map((m) => `<option>${m}</option>`).join(''); });
    $('#location').innerHTML = `<option value="">（不指定）</option>${LOCATIONS.map((l) => `<option>${l}</option>`).join('')}`;
    $('#singleTagLib').innerHTML = tagLibHtml();
    $('#singleActions').innerHTML = actionsHtml();
    const tplBox = $('#templates');
    TEMPLATES.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tpl';
      b.textContent = t.label;
      b.dataset.index = i;
      tplBox.appendChild(b);
    });
  }

  // ---------- 個別輔導表單 ----------
  const selectedDetails = () => $$('#singleTagLib .chip-btn.on').map((b) => b.dataset.tag);
  const selectedActions = () => $$('#singleActions .chip-btn.on').map((b) => b.dataset.action);

  function readForm() {
    return {
      studentName: $('#studentName').value.trim(),
      otherNames: $('#otherNames').value.trim(),
      grade: $('#grade').value,
      date: $('#date').value,
      target: ($('input[name=target]:checked') || {}).value || 'student',
      method: $('#method').value,
      location: $('#location').value,
      categories: $$('#categories input:checked').map((i) => i.value),
      details: selectedDetails(),
      actions: selectedActions(),
      event: $('#event').value.trim(),
      handling: $('#handling').value.trim(),
      response: $('#response').value.trim(),
      length: ($('input[name=length]:checked') || {}).value || 'normal',
      tone: ($('input[name=tone]:checked') || {}).value || 'neutral',
      nameMode: ($('input[name=nameMode]:checked') || {}).value || 'real',
      restoreNames: (($('input[name=nameMode]:checked') || {}).value || 'real') === 'real',
      followupId: $('#followupOn').checked ? $('#followupSelect').value : '',
    };
  }

  function setChips(container, attr, values) {
    $$(`${container} .chip-btn`).forEach((b) => {
      const on = values.includes(b.dataset[attr]);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  function fillForm(f) {
    if (!f) return;
    $('#studentName').value = f.studentName || '';
    $('#otherNames').value = f.otherNames || '';
    $('#grade').value = f.grade || '';
    $('#date').value = f.date || todayStr();
    $$('input[name=target]').forEach((r) => { r.checked = r.value === (f.target || 'student'); });
    $('#method').value = f.method || '個別晤談';
    $('#location').value = f.location || '';
    $$('#categories input').forEach((c) => { c.checked = (f.categories || []).includes(c.value); });
    setChips('#singleTagLib', 'tag', f.details || []);
    setChips('#singleActions', 'action', f.actions || []);
    $('#event').value = f.event || '';
    $('#handling').value = f.handling || '';
    $('#response').value = f.response || '';
    $$('input[name=length]').forEach((r) => { r.checked = r.value === (f.length || 'normal'); });
    $$('input[name=tone]').forEach((r) => { r.checked = r.value === (f.tone || 'neutral'); });
    $$('input[name=nameMode]').forEach((r) => { r.checked = r.value === (f.nameMode || 'real'); });
    refreshFollowup(f.followupId || '');
    $('#followupOn').checked = !!f.followupId && $('#followupSelect').value === f.followupId;
    $('#followupSelect').disabled = !$('#followupOn').checked;
    refreshSingleTagState();
  }

  // 同一位學生在紀錄本有過去紀錄時，提供「追蹤輔導」選項
  const recDate = (r) => (r.form && r.form.date) || String(r.savedAt || '').slice(0, 10);
  function historyFor(name) {
    if (!name) return [];
    return loadHistory()
      .filter((r) => {
        const n = (r.form && r.form.studentName) || '';
        return n === name || n.endsWith(` ${name}`);
      })
      .sort((a, b) => recDate(b).localeCompare(recDate(a)));
  }
  function refreshFollowup(keepId) {
    const name = $('#studentName').value.trim();
    const list = historyFor(name);
    $('#followupBox').hidden = !list.length;
    if (!list.length) {
      $('#followupOn').checked = false;
      $('#followupSelect').innerHTML = '';
      return;
    }
    $('#followupTitle').textContent = `🔁 ${name} 在紀錄本有 ${list.length} 筆過去紀錄`;
    const cur = keepId || $('#followupSelect').value;
    $('#followupSelect').innerHTML = list.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(recDate(r))}｜${escapeHtml((r.keyPoints || '').slice(0, 26))}…</option>`).join('');
    if (list.some((r) => r.id === cur)) $('#followupSelect').value = cur;
    $('#followupSelect').disabled = !$('#followupOn').checked;
  }

  function refreshSingleTagState() {
    const details = selectedDetails();
    $('#detailCount').textContent = details.length ? `已選 ${details.length}` : '';
    $('#eventReq').textContent = details.length ? '可只寫補充' : '必填';
    renderReportNotice($('#reportNotice'), details);
  }

  let draftTimer;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 400);
  }
  function saveDraft() {
    const data = { form: readForm(), keyPoints: $('#keyPoints').value, contact: $('#contact').value, names: outNames, recordId };
    store.set(dataArea(), KEYS.draft, JSON.stringify(data));
  }
  function loadDraft() {
    try {
      const d = JSON.parse(store.get(dataArea(), KEYS.draft) || 'null');
      if (!d) return false;
      fillForm(d.form);
      $('#keyPoints').value = d.keyPoints || '';
      $('#contact').value = d.contact || '';
      outNames = Array.isArray(d.names) ? d.names : [];
      recordId = d.recordId || '';
      return true;
    } catch { return false; }
  }

  const fieldMax = (field) => Number(field === 'keyPoints' ? fmt.kpMax : fmt.ctMax) || 0;
  function countText(text, field) {
    const n = countChars(text || '');
    const max = fieldMax(field);
    return { label: max ? `${n} / ${max} 字` : `${n} 字`, over: !!max && n > max };
  }
  function setCount(el, text, field) {
    const c = countText(text, field);
    el.textContent = c.over ? `${c.label}（超過上限）` : c.label;
    el.classList.toggle('over', c.over);
  }
  function updateCounts() {
    if (document.activeElement && ['keyPoints', 'contact'].includes(document.activeElement.id)) $('#demoNote').hidden = true;
    setCount($('#kpCount'), $('#keyPoints').value, 'keyPoints');
    setCount($('#ctCount'), $('#contact').value, 'contact');
    renderQc();
  }

  // ---------- 班級名冊（只存在本機，不會送給 AI） ----------
  function loadRoster() {
    try { return JSON.parse(store.get(dataArea(), KEYS.roster) || '{}') || {}; } catch { return {}; }
  }
  let roster = loadRoster();
  function saveRoster(map) {
    roster = map;
    return store.set(dataArea(), KEYS.roster, JSON.stringify(map));
  }
  const rosterName = (k) => roster[String(k)] || '';
  const seatLabel = (k) => (rosterName(k) ? `${k} 號 ${rosterName(k)}` : `${k} 號`);
  const NAME_RE = /^[一-鿿A-Za-z·．.]{2,12}$/;

  // 支援「1 王小明」「01.王小明」「1號,王小明」、從 Excel 貼上的「1⇥王小明⇥男」，或只有一欄姓名（依順序編座號）
  function parseRoster(text) {
    const map = {};
    const bad = [];
    let seq = 0;
    text.split(/\r?\n/).forEach((line) => {
      const tokens = line.trim().split(/[\t,，、;；]+|\s+/).filter(Boolean);
      if (!tokens.length) return;
      seq += 1;
      let seat = seq;
      let name = tokens[0];
      const num = tokens[0].match(/^(\d{1,2})[號.．:：]?$/);
      if (num) {
        seat = Number(num[1]);
        name = tokens[1] || '';
        seq = seat;
      }
      if (seat >= 1 && seat <= SEAT_MAX && NAME_RE.test(name)) map[String(seat)] = name;
      else bad.push(line.trim());
    });
    return { map, bad };
  }
  const rosterToText = (map) => Object.keys(map).map(Number).sort((a, b) => a - b).map((k) => `${k} ${map[k]}`).join('\n');

  // ---------- 去識別化 ----------
  const splitNames = (s) => (s || '').split(/[,，、;；\s]+/).map((x) => x.trim()).filter((x) => x.length >= 2);

  // 只寫「名」的寫法：王小明→小明、歐陽小明→小明、張簡小明→小明；含「·」的族名拆開各段
  function givenNames(name) {
    if (/^[一-鿿]{3}$/.test(name)) return [name.slice(1)];
    if (/^[一-鿿]{4}$/.test(name)) return [name.slice(2), name.slice(1)];
    if (/[·．.]/.test(name)) return name.split(/[·．.]+/).filter((x) => x.length >= 2);
    return [];
  }

  // 畫面上的結果用過哪些真實姓名（依代號順序）。前次紀錄帶進來的同學不在表單裡，
  // 改寫前若不記得這份名單，真名就會直接送給 AI
  let outNames = [];
  const codeRank = (code) => (code === '甲生' ? -1 : OTHER_CODES.includes(code) ? OTHER_CODES.indexOf(code) : 100 + Number(code.replace(/\D/g, '')));
  const realNames = (aliases) => aliases.filter((a) => !a.variant).sort((a, b) => codeRank(a.code) - codeRank(b.code)).map((a) => a.real);
  // 用聯集：按「復原」回到上一版時，上一版的姓名仍要認得
  const rememberNames = (aliases) => { outNames = [...new Set([...realNames(aliases), ...outNames])]; };
  const priorOf = (form) => (form.followupId ? loadHistory().find((r) => r.id === form.followupId) : null);
  const namesOfRecord = (r) => (r ? [(r.form && r.form.otherNames) || '', ...(Array.isArray(r.names) ? r.names : [])] : []);
  function outputAliases(form) {
    return buildAliases({
      ...form,
      otherNames: [form.otherNames, ...namesOfRecord(priorOf(form)), ...outNames].filter(Boolean).join(','),
      extraText: [$('#keyPoints').value, $('#contact').value].join('\n'),
    });
  }

  function buildAliases(form) {
    const list = [];
    const mains = splitNames(form.studentName);
    mains.forEach((n) => list.push({ real: n, code: '甲生' }));
    const others = [...new Set(splitNames(form.otherNames))].filter((n) => !mains.includes(n));
    // 名冊上的同學若出現在敘述裡，也自動換代號（老師忘了填「其他相關人物」也不會外洩）
    const text = [form.event, form.handling, form.response, form.extraText].join('\n');
    Object.values(roster).forEach((n) => {
      if (mains.includes(n) || others.includes(n)) return;
      if (text.includes(n) || givenNames(n).some((g) => text.includes(g))) others.push(n);
    });
    others.forEach((n, i) => list.push({ real: n, code: OTHER_CODES[i] || `同學${i + 1}` }));
    // 敘述裡只寫「名」（如小明）也換掉
    const extra = [];
    list.forEach(({ real, code }) => {
      givenNames(real).forEach((g) => { if (!list.some((a) => a.real === g)) extra.push({ real: g, code, variant: true }); });
    });
    return [...list, ...extra].sort((a, b) => b.real.length - a.real.length);
  }

  function deidentify(text, aliases) {
    let t = text || '';
    aliases.forEach(({ real, code }) => { t = t.split(real).join(code); });
    t = t.replace(/(?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}/g, '[電話已遮蔽]');
    t = t.replace(/\(?0\d{1,2}\)?[-\s]?\d{3,4}[-\s]?\d{4}/g, '[電話已遮蔽]');
    t = t.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[信箱已遮蔽]');
    t = t.replace(/[A-Z][12]\d{8}/gi, '[身分證字號已遮蔽]');
    return t;
  }

  function postProcess(text, aliases, restore) {
    let t = toOneParagraph(text);
    const main = aliases.find((a) => a.code === '甲生' && !a.variant);
    t = restore && main ? t.split('甲生').join(main.real) : t.replace(/甲生/g, '該生');
    if (restore) {
      aliases.filter((a) => a.code !== '甲生' && !a.variant).forEach(({ real, code }) => {
        t = t.split(code).join(real);
      });
    }
    return t;
  }

  // ---------- 送出前找出還沒換成代號的疑似姓名 ----------
  const COMPOUND_SURNAMES = '歐陽|司馬|上官|諸葛|張簡|范姜|司徒|夏侯|皇甫|公孫|慕容|令狐';
  const SURNAMES = '陳林黃張李王吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何蕭羅潘簡朱鍾鐘彭游詹胡施沈余盧梁趙顏柯翁魏孫戴范宋鄧杜侯傅曹薛丁卓馬董唐藍石蔣古紀姚連馮歐程湯田康姜汪白鄒尤巫黎涂龔嚴韓袁阮童陸夏柳邵錢伍倪溫譚駱熊任甘秦顧毛章史萬俞雷饒高方';
  // 姓氏開頭但其實是一般詞語
  const NOT_NAME_WORDS = '許多|許願|許可|簡單|簡訊|簡報|簡短|簡易|簡直|周圍|周末|周遭|葉子|葉片|何時|何事|何人|何處|何況|何必|何種|游泳|游戲|施工|施打|施力|施以|沈默|沈迷|沈重|沈靜|沈溺|馬上|馬路|馬桶|馬虎|康復|康樂|溫和|溫柔|溫暖|溫度|溫馨|溫書|溫習|童軍|童年|童話|夏天|夏季|萬一|田徑|田野|連續|連結|連同|連忙|連帶|任何|任意|任務|任教|任性|任由|顧好|顧及|顧慮|章節|程度|程式|白天|白色|白板|白目|白紙|白飯|石頭|石門|石子|古怪|古箏|毛巾|毛病|毛筆|甘願|錢包|錢幣|熊貓|雷同|黃色|黃昏|黃牌|黃燈|黃線|張開|張貼|張口|張望|張紙|王子|王國|王牌|江湖|李子|林地|洪水|唐突|唐詩|藍色|藍球|藍天|藍筆|紀錄|紀律|紀念|尤其|嚴重|嚴厲|嚴格|嚴肅|嚴禁|杜絕|鐘聲|鐘響|鐘錶|楊桃|謝謝|謝過|蘇打|莊重|羅列|顏色|顏料|孫子|孫女|戴上|戴帽|戴口|戴眼|戴著|戴好|董事|歐洲|湯匙|湯碗|湯汁|巫師|黎明|韓國|陸續|柳丁|柳樹|駱駝|饒舌|卓越|胡鬧|胡說|胡亂|賴床|賴皮|賴在|陳述|陳列|高興|高年|高度|高聲|高空|高低|高分|高中|高處|方法|方式|方向|方便|方面|方才|方形|史上|宋代|秦朝|曾經|曾任|于是|江水|余生';
  // 名字裡幾乎不會出現的字：出現就不是姓名
  const NOT_NAME_CHARS = '的了是在不有我你他她它們這那個些和跟與把被給讓說話講打推罵踢搶拿丟哭笑看聽問去來到過著也都又就很沒要會因所但或對向從後前裡間點次兩三四五六七八九十師同學校班課頭手腳臉眼口嘴人事物件處室組爸媽父哥姊弟爺奶吃喝玩走跑坐站寫讀忘遲晚床得只再還已常請幫您題考試急怒難怕獨訊複度色開關多少幾每各其此未別太更最受發出入回該並且等第座位數錯碰摸撞咬抓吵鬧騎欺負嘲';
  // 這些姓很少當一般字用，名字裡有「有、和、學、向」等字時仍當成姓名（林有志、陳和平），寧可多問一次
  const CLEAR_SURNAMES = '陳林黃李王吳劉蔡楊鄭謝郭洪邱廖賴徐蘇呂羅潘鍾彭詹胡沈盧趙柯翁魏孫';
  const RARE_NAME_CHARS = '有和向學其從三五九因考以所未並最多';
  const NOT_GIVEN = /^(有時|有人|有些|有點|因為|因此|以為|以後|以前|最近|最後|所以|並且|未來|其他|其實|從小|從此|考試|考慮|學會|學習|向來|多次|和[李王陳林黃張吳劉蔡楊許鄭謝郭])/;
  const NAME_AFTER = '[在今昨前當上下課早突故不沒很太又也都就卻才再還先後常總一跟和與及或把被對向將讓給請叫推打罵踢搶撞咬抓丟拿偷說講哭笑生跑走跌受因則即並是有的表告反於坐站拒嘲騎欺排覺認想要會願承道主未無遲忘缺吵玩看見找到來去發情最這那時互起動用寫交吃喝睡頂出開平近連家媽爸同小兩三已愛喜拉碰摸弄搞插傳借還拍趴躲幫談陪約帶送指去回從整只便竟忽]';
  const NAME_RX = new RegExp(`(^|[\\s，。、；：！？!?,.;:（）()「」『』"'／/和跟與把被向對找叫請讓給是及或由同學生師的了說有但而因後時丟推打罵踢搶撞咬抓拿陪約帶來天午課次間又都卻才為跑])((?:${COMPOUND_SURNAMES})[一-鿿]{1,2}|[${SURNAMES}][一-鿿]{2})(?=$|[\\s，。、；：！？!?,.;:（）()「」『』"'／/]|${NAME_AFTER})`, 'g');
  const NOT_NAME_RX = new RegExp(`^(?:${NOT_NAME_WORDS})`);
  const notNames = new Set(); // 老師確認過「不是姓名」的，這次開啟期間不再問
  function detectNames(text) {
    const found = [];
    String(text || '').split(/\n/).forEach((line) => {
      NAME_RX.lastIndex = 0;
      let m;
      while ((m = NAME_RX.exec(line))) {
        const w = m[2];
        NAME_RX.lastIndex = m.index + m[1].length + 1; // 往後一個字繼續找，避免相鄰的姓名被跳過
        const given = new RegExp(`^(?:${COMPOUND_SURNAMES})`).test(w) ? w.slice(2) : w.slice(1);
        if ((m[1] === '課' && w[0] === '程') || NOT_NAME_RX.test(w) || NOT_GIVEN.test(given) || [...given].some((c) => NOT_NAME_CHARS.includes(c) && !(CLEAR_SURNAMES.includes(w[0]) && RARE_NAME_CHARS.includes(c))) || notNames.has(w) || found.includes(w)) continue;
        found.push(w);
      }
    });
    return found;
  }

  // 問老師這些是不是姓名。rows：[{ name, group, canMain }]；回傳 null＝返回修改，或 [{ ...row, role }]
  function askNames(rows) {
    return new Promise((resolve) => {
      const dlg = $('#nameDialog');
      let mainUsed = {};
      $('#nameRows').innerHTML = rows.map((r, i) => {
        const main = r.canMain && !mainUsed[r.group || ''];
        if (main) mainUsed[r.group || ''] = true;
        return `<li><strong>${r.group ? `<small>${escapeHtml(r.group)}</small> ` : ''}${escapeHtml(r.name)}</strong>
          <select data-i="${i}" aria-label="${escapeHtml(r.name)}是誰">
            ${r.canMain ? `<option value="main"${main ? ' selected' : ''}>被輔導的學生</option>` : ''}
            <option value="other"${main ? '' : ' selected'}>其他人物</option>
            <option value="none">不是姓名</option>
          </select></li>`;
      }).join('');
      mainUsed = null;
      let result = null;
      const ok = () => {
        result = rows.map((r, i) => ({ ...r, role: $(`#nameRows select[data-i="${i}"]`).value }));
        result.filter((r) => r.role === 'none').forEach((r) => notNames.add(r.name));
        dlg.close();
      };
      $('#btnNameOk').addEventListener('click', ok);
      dlg.addEventListener('close', () => { $('#btnNameOk').removeEventListener('click', ok); resolve(result); }, { once: true });
      dlg.showModal();
    });
  }

  // 個別輔導：送出前檢查。回傳 false＝老師選擇返回修改
  async function confirmSingleNames(withOutput = false) {
    const form = readForm();
    const prior = priorOf(form);
    const aliases = withOutput ? outputAliases(form) : buildMessages(form, 'json').aliases;
    const texts = withOutput ? [$('#keyPoints').value, $('#contact').value]
      : [form.event, form.handling, form.response, prior ? prior.keyPoints : '', prior ? prior.contact : ''];
    const names = detectNames(texts.map((t) => deidentify(t, aliases)).join('\n'));
    if (!names.length) return true;
    track('nameWarn');
    const res = await askNames(names.map((name) => ({ name, canMain: !form.studentName })));
    if (!res) return false;
    const mains = res.filter((r) => r.role === 'main').map((r) => r.name);
    const others = [...mains.slice(1), ...res.filter((r) => r.role === 'other').map((r) => r.name)];
    if (mains.length) $('#studentName').value = mains[0];
    if (others.length) $('#otherNames').value = [$('#otherNames').value.trim(), ...others].filter(Boolean).join('、');
    refreshFollowup($('#followupOn').checked ? $('#followupSelect').value : '');
    saveDraft();
    return true;
  }

  // 批次：檢查補充說明，確認的姓名記在該座號
  async function confirmBatchNames(keys, withOutput = false) {
    const rows = keys.flatMap((k) => {
      const r = batch.results[k] || {};
      const text = withOutput ? `${r.keyPoints || ''}\n${r.contact || ''}` : (batch.seats[k] || {}).note;
      return detectNames(deidentify(text, seatAliases(k, text))).map((name) => ({ name, k, group: `${k} 號`, canMain: !rosterName(k) && !(batch.seats[k] || {}).name }));
    });
    if (!rows.length) return true;
    track('nameWarn');
    const res = await askNames(rows);
    if (!res) return false;
    res.forEach(({ k, name, role }) => {
      const s = batch.seats[k];
      if (!s || role === 'none') return;
      if (role === 'main' && !s.name) s.name = name;
      else s.others = [...new Set([...(s.others || []), name])];
    });
    saveBatchSoon();
    return true;
  }

  // ---------- 登錄前自動品質檢查 ----------
  // 診斷或標籤化字眼：不論老師有沒有寫，都建議改成具體行為描述
  const QC_LABEL_WORDS = ['過動', 'ADHD', '注意力缺失', '自閉', '亞斯', '憂鬱症', '躁鬱', '焦慮症', '智障', '問題學生', '壞孩子', '頑劣', '惡劣', '懶惰', '叛逆', '白目', '不受教', '屢勸不聽', '有病'];
  // 常被 AI 自行補上的細節：老師的輸入裡沒有、輸出卻出現時提醒
  const QC_DETAIL_WORDS = ['電話', '聯絡簿', 'LINE', '簡訊', '家長表示', '家長同意', '家長回應', '家長承諾', '家長配合', '家長理解', '表示理解', '願意配合', '簽名', '記過', '警告', '愛校服務', '轉介'];
  // 內部用語或代號殘留
  const QC_NOTE_WORDS = ['未說明', '未填寫', '未提供', '資料中', '甲生', '[電話已遮蔽]', '[身分證字號已遮蔽]', '老師點選'];

  function qcIssues(fields, source) {
    const issues = [];
    fields.forEach(({ key, label, text }) => {
      if (!text) return;
      QC_LABEL_WORDS.forEach((w) => {
        if (text.includes(w)) issues.push({ key, word: w, kind: 'label', msg: `「${w}」屬於診斷或標籤化字眼，建議改成具體的行為描述` });
      });
      QC_DETAIL_WORDS.forEach((w) => {
        if (text.includes(w) && !source.includes(w)) issues.push({ key, word: w, kind: 'detail', msg: `「${w}」沒有出現在你的輸入裡，可能是 AI 自行補上的細節，請確認是否屬實` });
      });
      QC_NOTE_WORDS.forEach((w) => {
        if (text.includes(w)) issues.push({ key, word: w, kind: 'note', msg: `「${w}」是內部用語或代號，不應出現在正式紀錄` });
      });
      const c = countText(text, key);
      if (c.over) issues.push({ key, word: '', kind: 'length', msg: `「${label}」${c.label}，超過學校系統的字數上限` });
    });
    return issues;
  }

  function singleSource(form) {
    const prior = form.followupId ? loadHistory().find((r) => r.id === form.followupId) : null;
    return [form.event, form.handling, form.response, form.otherNames, form.method, form.location,
      form.details.join(' '), form.actions.join(' '), form.categories.join(' '),
      prior ? `${prior.keyPoints} ${prior.contact}` : ''].join(' ');
  }

  function renderQc() {
    const kp = $('#keyPoints').value.trim();
    const ct = $('#contact').value.trim();
    const panel = $('#qcPanel');
    if (!kp && !ct) { panel.hidden = true; return; }
    const issues = qcIssues([
      { key: 'keyPoints', label: fmt.kpLabel, text: kp },
      { key: 'contact', label: fmt.ctLabel, text: ct },
    ], singleSource(readForm()));
    panel.hidden = false;
    panel.className = `qc-panel${issues.length ? ' has-issues' : ''}`;
    $('#qcTitle').textContent = issues.length ? `🔍 登錄前自動檢查：有 ${issues.length} 處建議確認` : '🔍 登錄前自動檢查：沒有發現常見問題 ✓';
    $('#qcList').innerHTML = issues.map((it, i) => `<li class="qc-${it.kind}">
        <span>${escapeHtml(it.msg)}<small>（${escapeHtml(it.key === 'keyPoints' ? fmt.kpLabel : fmt.ctLabel)}）</small></span>
        ${it.word ? `<button type="button" class="btn small" data-qc="${i}">選取這段</button>` : ''}
        ${it.kind === 'length' ? `<button type="button" class="btn small primary" data-shorten="${it.key}">✂️ 精簡到 ${fieldMax(it.key)} 字內</button>` : ''}
      </li>`).join('');
    panel._issues = issues;
  }

  function batchQcHtml(k) {
    const r = batch.results[k];
    if (!r || r.error || (!r.keyPoints && !r.contact)) return '';
    const s0 = batch.seats[k] ? seatCase(k) : null;
    const source = s0 ? [s0.event, s0.method, s0.details.join(' '), s0.actions.join(' '), s0.categories.join(' ')].join(' ') : '';
    const issues = qcIssues([
      { key: 'keyPoints', label: fmt.kpLabel, text: r.keyPoints },
      { key: 'contact', label: fmt.ctLabel, text: r.contact },
    ], source);
    const shortenBtns = issues.filter((it) => it.kind === 'length')
      .map((it) => `<button type="button" class="btn small primary" data-bact="shorten" data-field="${it.key}">✂️ 精簡${escapeHtml(it.key === 'keyPoints' ? fmt.kpLabel : fmt.ctLabel)}到 ${fieldMax(it.key)} 字內</button>`).join('');
    return issues.length
      ? `<div class="qc-mini has-issues">⚠️ 建議確認：${issues.map((it) => escapeHtml(it.msg)).join('；')}${shortenBtns ? `<div class="qc-actions">${shortenBtns}</div>` : ''}</div>`
      : '<div class="qc-mini">🔍 自動檢查：沒有發現常見問題 ✓</div>';
  }

  // ---------- 提示詞 ----------
  function systemRules(c) {
    const len = LENGTH_SPEC[c.length] || LENGTH_SPEC.normal;
    const tone = c.tone === 'warm'
      ? '語氣溫暖、正向、具同理心，肯定學生的努力，但仍維持專業書面用語。'
      : '語氣客觀、中性、專業，避免情緒性字眼。';
    const lenText = (max, d) => (max ? `不超過 ${aiLimit(max, c.lenMargin)} 字（含標點），這是校務系統的欄位上限，務必遵守` : `約 ${d}`);
    const rules = [
      '### 角色',
      '你是一位經驗豐富的臺灣國小導師，熟悉學校「學生輔導資料紀錄表」的撰寫方式。你的任務是把老師口語、零散的描述或點選的標籤，整理成可以直接登錄到校務系統的正式輔導紀錄。',
      '',
      '### 輸出內容',
      `1.「${fmt.kpLabel}」：用一段話簡要說明發生了什麼事（${lenText(Number(fmt.kpMax) || 0, len.kp)}）。`,
      `2.「${fmt.ctLabel}」：用一段話詳細描述事件經過、教師如何處理與引導學生，以及學生未來可以怎麼做（${lenText(Number(fmt.ctMax) || 0, len.ct)}）。`,
      '',
      '### 撰寫規則',
      '- 一律使用繁體中文與臺灣慣用語，採書面語、第三人稱的教師紀錄視角。',
      '- 兩個部分各自只能是「一個段落」，不要條列、不要換行、不要另加標題，也不要在開頭寫姓名、日期、地點等欄位標籤。',
      '- 主角學生在資料中寫作「甲生」：每個段落第一次提到時寫「甲生」，之後一律稱「該生」；其他人物保留資料中的代稱（如乙生、丙生），不得自行編造姓名。',
      `- ${TARGET_RULE[c.target] || TARGET_RULE.student}`,
      '- 只根據老師提供的資訊撰寫，不得捏造未提及的事件、對話、診斷或結果，也不要推測學生的心理狀態或家庭背景；資訊不足時用概括的方式描述。',
      '- 不要自行補上資料裡沒有的細節，例如聯繫家長的管道（電話、聯絡簿、面談）、時間、次數、地點或在場人員。',
      '- 資料沒有提供的項目（例如事件經過、教師的具體做法、學生的回應）就依狀況細節與教師處置概括帶過；內文絕對不要出現「未說明」「未填寫」「資料未提供」這類字眼，學生沒有表態時就改寫教師後續將持續觀察的重點。',
      '- 把口語轉為專業描述（例如「他說好」→「該生表示願意嘗試」、「很兇」→「情緒較為激動」），避免標籤化或貶抑字眼，不做醫療或心理診斷。',
      '- 這是事件紀錄，不是期末評語：不要寫「期許你…」「是個乖巧的孩子」這類對話句或評價句。',
      `- 「${fmt.ctLabel}」依序包含：事件經過 → 教師的處理與引導 → 學生的反應或承諾（只有資料中有寫才寫，沒寫就略過，不要自行寫「表示理解」「願意配合」）→ 後續可行的做法或教師將持續觀察的重點。`,
      `- ${tone}`,
    ];
    if (c.prior) {
      rules.push('- 本次為追蹤輔導：可用一句話銜接前次的狀況或約定（例如「延續前次晤談的約定…」），重點描述本次的觀察與處理；不得把前次紀錄的內容寫成本次發生的事，也不要推測前次之後發生了什麼。');
    }
    return rules;
  }

  function outputFormatLines(mode) {
    return mode === 'json'
      ? [`以 JSON 輸出，欄位 key_points 為「${fmt.kpLabel}」，contact 為「${fmt.ctLabel}」。`]
      : ['只輸出以下兩段，不要有其他說明：', `${fmt.kpLabel}：（一段文字）`, '', `${fmt.ctLabel}：（一段文字）`];
  }

  // 把一位學生的資料轉成「輔導資料」區塊（文字已去識別化）
  function caseLines(c, di) {
    // 只列出老師有提供的項目；不在資料裡放「未填寫」之類的備註，避免 AI 把備註抄進紀錄
    const lines = [];
    if (c.date) lines.push(`- 日期：${rocDate(c.date)}`);
    if (c.grade) lines.push(`- 年級：${c.grade}`);
    lines.push(`- 輔導對象：${TARGET_LABEL[c.target] || TARGET_LABEL.student}`);
    lines.push(`- 輔導方式：${c.method}`);
    if (c.location) lines.push(`- 晤談地點：${c.location}`);
    if (c.categories.length) lines.push(`- 輔導類別：${c.categories.join('、')}`);
    if (c.details.length) lines.push(`- 狀況細節：${c.details.join('、')}`);
    if (c.actions.length) lines.push(`- 教師處置：${c.actions.join('、')}`);
    if (c.event) lines.push(`- 事件經過：${di(c.event)}`);
    if (c.handling) lines.push(`- 教師的處理與引導：${di(c.handling)}`);
    if (c.response) lines.push(`- 學生的回應與後續：${di(c.response)}`);
    return lines;
  }

  function buildMessages(form, mode) {
    const prior = form.followupId ? loadHistory().find((r) => r.id === form.followupId) : null;
    // 前次紀錄可能含已還原的同學姓名，一起納入代號表
    const aliases = buildAliases({
      ...form,
      otherNames: [form.otherNames, ...namesOfRecord(prior)].filter(Boolean).join(','),
      extraText: prior ? `${prior.keyPoints}\n${prior.contact}` : '',
    });
    const c = { ...form, target: effectiveTarget(form.target, form.actions), prior, lenMargin: form.restoreNames ? nameMargin(aliases) : 0 };
    const system = systemRules(c);
    system.push('', '### 輸出格式', ...outputFormatLines(mode));
    const di = (s) => deidentify(s, aliases);
    const user = ['### 輔導資料', ...caseLines(c, di)];
    if (prior) {
      const d = prior.form && prior.form.date ? rocDate(prior.form.date) : '日期不詳';
      user.push('', `### 前次輔導紀錄（${d}，僅供銜接參考，不是本次發生的事）`, `${fmt.kpLabel}：${di(prior.keyPoints)}`, `${fmt.ctLabel}：${di(prior.contact)}`);
    }
    return { system: system.join('\n'), user: user.join('\n'), aliases };
  }

  // 勾了「聯絡家長」卻選「只和學生談」時，改用「學生＋家長」的規則，避免互相矛盾
  function effectiveTarget(target, actions = []) {
    return target === 'student' && actions.includes('聯絡家長') ? 'both' : target;
  }

  function updatePeek() {
    const form = readForm();
    if (!form.event && !form.details.length) {
      $('#peek').textContent = '（先填寫事件經過或點選常見狀況）';
      return;
    }
    const { system, user } = buildMessages(form, 'chat');
    $('#peek').textContent = `${system}\n\n${user}`;
  }

  // ---------- 解析 AI 回覆 ----------
  function parsePlain(text) {
    const t = String(text || '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
    const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const kpPat = `(?:${esc(fmt.kpLabel)}|輔導內容(?:重點|要點))`;
    const ctPat = `(?:${esc(fmt.ctLabel)}|聯[繫絡](?:內容|事項))`;
    const kp = t.match(new RegExp(`${kpPat}\\s*[：:]?\\s*([\\s\\S]*?)(?=${ctPat}\\s*[：:]|$)`));
    const ct = t.match(new RegExp(`${ctPat}\\s*[：:]?\\s*([\\s\\S]*)$`));
    return { key_points: kp ? kp[1] : '', contact: ct ? ct[1] : '' };
  }
  function parseResult(text) {
    const clean = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try {
      const obj = JSON.parse(clean);
      if (obj && (obj.key_points || obj.contact)) return obj;
    } catch { /* 改用文字解析 */ }
    return parsePlain(clean);
  }

  // ---------- Gemini API ----------
  class ApiError extends Error {
    constructor(status, message, extra = {}) {
      super(message);
      this.status = status;
      this.reason = extra.reason || ''; // Google 的英文原因代號，例如 API_KEY_INVALID
      this.retryAfter = extra.retryAfter || 0; // Google 建議等待秒數
      this.daily = !!extra.daily; // 每日額度用完（等一分鐘也沒用）
    }
  }
  // 不是 Google 回的錯誤：timeout 逾時、cancel 老師按取消、incomplete 回覆不完整、blocked 沒有內容、nomodel 沒有模型
  class FlowError extends Error {
    constructor(kind, message) { super(message); this.kind = kind; }
  }
  const isCancel = (e) => e instanceof FlowError && e.kind === 'cancel';
  function toApiError(status, data) {
    const err = (data && data.error) || {};
    const list = Array.isArray(err.details) ? err.details : [];
    const details = JSON.stringify(list);
    const m = details.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
    const info = list.find((d) => /ErrorInfo/.test((d && d['@type']) || ''));
    const msg = String(err.message || '');
    return new ApiError(status, msg, {
      reason: String((info && info.reason) || err.status || '').toUpperCase().replace(/[^A-Z_]/g, '').slice(0, 40),
      retryAfter: m ? Math.ceil(Number(m[1])) : 0,
      daily: /PerDay/i.test(details) || /per day/i.test(msg),
    });
  }

  const REQUEST_TIMEOUT = 60000;
  // 連同讀取內容一起計時：學校網路卡住時不會無限轉圈；signal 是老師按的「取消」
  async function requestJson(url, options = {}, { signal, timeout = REQUEST_TIMEOUT } = {}) {
    const ctl = new AbortController();
    let timedOut = false;
    const onCancel = () => ctl.abort();
    if (signal) {
      if (signal.aborted) throw new FlowError('cancel', '已取消');
      signal.addEventListener('abort', onCancel);
    }
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeout);
    try {
      const res = await fetch(url, { ...options, signal: ctl.signal });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { /* 不是 JSON */ }
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      if (timedOut) throw new FlowError('timeout', `等了 ${Math.round(timeout / 1000)} 秒 Google 還沒有回應，可能是網路較慢，請再試一次（原本的內容都還在）。`);
      if (signal && signal.aborted) throw new FlowError('cancel', '已取消');
      throw e;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onCancel);
    }
  }
  function sleepOrCancel(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(new FlowError('cancel', '已取消')); return; }
      const onCancel = () => { clearTimeout(t); reject(new FlowError('cancel', '已取消')); };
      const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', onCancel); resolve(); }, ms);
      if (signal) signal.addEventListener('abort', onCancel, { once: true });
    });
  }
  function friendlyError(e) {
    if (e instanceof ApiError) {
      const m = e.message || '';
      if (/API key not valid|API_KEY_INVALID/i.test(`${m} ${e.reason}`)) return '金鑰無效，請確認有沒有貼完整。';
      if (e.reason === 'FAILED_PRECONDITION') return '這個帳號或地區不能使用免費額度，請改用個人 Gmail 申請的金鑰。';
      if (/REFERRER_BLOCKED/.test(e.reason)) return '這把金鑰設了網域限制，不能在這個網站使用。請到 Google AI Studio 另外建立一把。';
      if (e.status === 400) return `請求格式有誤：${m.slice(0, 120)}`;
      if (e.status === 401 || e.status === 403) return '金鑰沒有權限或已被停用，請到 Google AI Studio 確認。';
      if (e.status === 404) return '這個模型已停用或不存在，請到「⚙️ 設定」按「重新抓取」換一個模型。';
      if (e.status === 429 && e.daily) return '今天的免費額度已經用完了（每天有上限），請明天再試，或到「⚙️ 設定」換一把金鑰。';
      if (e.status === 429) return `使用得太頻繁，超過每分鐘的免費額度，請 ${e.retryAfter || 60} 秒後再試。`;
      if (e.status >= 500) return 'Google 伺服器暫時忙碌，請稍後再試。';
      return `發生錯誤（${e.status}）：${m.slice(0, 120)}`;
    }
    if (e && e.name === 'TypeError') return isOffline() ? '網路中斷了，請確認連線後再按一次（草稿已自動保存）。' : '網路連線失敗，請確認網路後再試。';
    return e?.message || '發生未知錯誤';
  }
  const isFatal = (e) => e instanceof ApiError && [400, 401, 403, 404, 429].includes(e.status);

  const EXCLUDE_MODEL = /(embedding|tts|image|audio|live|native|computer-use|robotics|aqa|learnlm|veo|imagen|banana)/i;
  function rankModel(id) {
    let s = 0;
    if (/flash-lite/.test(id)) s += 300;
    else if (/flash/.test(id)) s += 200;
    else if (/pro/.test(id)) s += 100;
    if (/preview|exp/.test(id)) s -= 40;
    if (/latest/.test(id)) s += 3;
    return s + modelVersion(id) * 10;
  }
  async function fetchModels(key, signal) {
    const res = await requestJson(`${API_BASE}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } }, { timeout: 20000, signal });
    if (!res.ok) throw toApiError(res.status, res.data);
    const models = ((res.data && res.data.models) || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }))
      .filter((m) => /^gemini-/.test(m.id) && !EXCLUDE_MODEL.test(m.id) && !isOldModel(m.id))
      .sort((a, b) => rankModel(b.id) - rankModel(a.id));
    store.set('localStorage', KEYS.models, JSON.stringify(models.map((m) => m.id)));
    return models;
  }

  // ---------- 自動換模型：模型停用、額度用完或伺服器忙碌時，改用下一個 ----------
  function readJson(key, fallback) {
    try { return JSON.parse(store.get('localStorage', key) || 'null') || fallback; } catch { return fallback; }
  }
  const isBadModel = (id) => (readJson(KEYS.badModels, {})[id] || 0) > Date.now();
  function markBadModel(id, hours) {
    const now = Date.now();
    const map = Object.fromEntries(Object.entries(readJson(KEYS.badModels, {})).filter(([, t]) => t > now));
    map[id] = now + hours * 3600000;
    store.set('localStorage', KEYS.badModels, JSON.stringify(map));
  }
  function forgetModels() { store.del('localStorage', KEYS.models); store.del('localStorage', KEYS.badModels); }
  // 自動換只選 Flash 系列 3.0 以上：Pro 較貴、免費額度少，2.x 新金鑰不能用
  const canFallback = (id) => /flash/.test(id) && modelVersion(id) >= 3 && !isBadModel(id);
  async function nextModel(tried, signal) {
    let ids = readJson(KEYS.models, []);
    if (!ids.length) {
      try { ids = (await fetchModels(getApiKey(), signal)).map((m) => m.id); } catch (e) { if (isCancel(e)) throw e; }
    }
    return ids.find((id) => !tried.includes(id) && canFallback(id)) || '';
  }

  const RETRY_DELAYS = [2000, 4000, 8000];
  let lastModel = '';
  // 單一模型：伺服器忙碌（429/500/503）時自動等待重試；其他錯誤直接回報
  async function callModel(model, body, { onRetry, signal, retries }) {
    let incomplete = 0;
    for (let attempt = 0; ; attempt += 1) {
      const res = await requestJson(`${API_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getApiKey() },
        body,
      }, { signal });
      if (res.ok) {
        const cand = res.data?.candidates?.[0];
        const text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
        if (!text) {
          const reason = res.data?.promptFeedback?.blockReason || cand?.finishReason || '未知';
          throw new FlowError('blocked', `AI 沒有產生內容（原因：${reason}），請調整描述後再試。`);
        }
        const r = parseResult(text);
        if (String(r.key_points || '').trim() && String(r.contact || '').trim()) return r;
        // 回覆斷在一半：再要一次，還是不完整就回報，不能拿空白蓋掉原本的內容
        incomplete += 1;
        if (incomplete > 1) throw new FlowError('incomplete', 'AI 的回覆不完整，原本的內容已保留，請再按一次。');
        continue;
      }
      const err = toApiError(res.status, res.data);
      const temporary = [429, 500, 503].includes(err.status);
      if (!temporary || err.daily || err.retryAfter > 10 || attempt >= retries) throw err; // 要等很久的交給呼叫端倒數
      if (onRetry) onRetry(attempt + 1, RETRY_DELAYS[attempt]);
      await sleepOrCancel(RETRY_DELAYS[attempt], signal);
    }
  }
  async function callGemini(system, user, { onRetry, onSwitch, signal } = {}) {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { key_points: { type: 'STRING' }, contact: { type: 'STRING' } },
          required: ['key_points', 'contact'],
        },
      },
    });
    const errors = [];
    const tried = [];
    let model = getModel();
    if (isBadModel(model)) model = (await nextModel([model], signal)) || model;
    for (;;) {
      tried.push(model);
      try {
        const r = await callModel(model, body, { onRetry, signal, retries: tried.length > 1 ? 1 : RETRY_DELAYS.length });
        lastModel = model;
        if (errors.some((e) => e.status === 404)) { setModel(model); renderKeyDot(); } // 原本的停用了，以後都用這個
        return r;
      } catch (e) {
        if (!(e instanceof ApiError) || ![404, 429, 500, 503].includes(e.status)) throw e;
        errors.push(e);
        if (e.status === 404) markBadModel(model, 24 * 7);
        else if (e.daily) markBadModel(model, 3);
        const next = tried.length < 3 ? await nextModel(tried, signal) : '';
        if (!next) {
          // 都不行：優先回報「等一下就好」的錯誤，批次才會倒數後繼續
          throw errors.find((x) => x.status === 429 && !x.daily) || errors.find((x) => x.status >= 500) || errors.find((x) => x.daily) || errors[0];
        }
        track('modelSwitch');
        model = next;
        if (onSwitch) onSwitch(next);
      }
    }
  }

  const NO_MODEL_TEXT = '這把金鑰找不到還能用的 Gemini 模型（舊模型已經停用），請用個人 Gmail 重新申請一把金鑰。';
  async function ensureModel(signal) {
    if (getModel()) return getModel();
    const models = await fetchModels(getApiKey(), signal);
    const pick = models.find((m) => !isBadModel(m.id)) || models[0];
    if (!pick) throw new FlowError('nomodel', NO_MODEL_TEXT);
    setModel(pick.id);
    return pick.id;
  }

  function requireKey(altHint) {
    if (getApiKey()) return true;
    openKeyGuide(`要先有金鑰才能用 AI。不想申請，可以關掉這個視窗，改按「${altHint}」。`);
    return false;
  }

  // 切換「顯示真實姓名／全部用代號」：把目前結果直接換過去，不必重新產生
  function applyNameModeToOutput() {
    const form = readForm();
    const aliases = outputAliases(form);
    const main = aliases.find((a) => a.code === '甲生' && !a.variant);
    ['#keyPoints', '#contact'].forEach((sel) => {
      const ta = $(sel);
      if (!ta.value.trim()) return;
      let t = deidentify(ta.value, aliases); // 真名 → 代號
      if (form.restoreNames) {
        if (main && !t.includes('甲生')) t = t.replace('該生', '甲生'); // 第一次提到改回名字
        t = postProcess(t, aliases, true);
      } else {
        t = postProcess(t, aliases, false);
      }
      ta.value = t;
    });
    updateCounts();
    saveDraft();
  }

  // ---------- 先看範例（不需要金鑰的示範） ----------
  const DEMO = {
    form: {
      studentName: '林小安', otherNames: '陳大寶', grade: '三年級', target: 'student', method: '個別晤談', location: '原班教室',
      categories: ['人際關係', '生活常規'], details: ['同儕衝突', '肢體碰撞'], actions: ['傾聽與同理', '引導換位思考'],
      event: '下課時小安和大寶在走廊搶球，一生氣推了大寶一把，大寶跌倒膝蓋擦傷。小安一開始覺得是大寶先搶球，不覺得自己有錯。',
      handling: '先確認大寶到保健室處理，再分別聽兩人說明經過。引導小安說出當下生氣的感受，討論推人可能造成的危險，一起想下次生氣時可以先深呼吸、用說的或請老師幫忙。',
      response: '小安冷靜後承認推人不對，主動向大寶道歉，說下次會先用說的。',
    },
    keyPoints: '林小安於下課時因搶球與陳大寶發生推擠，致對方跌倒擦傷，經教師個別晤談引導後，已主動向對方道歉。',
    contact: '林小安於下課時與陳大寶在走廊搶球，一時情緒激動推了對方一把，致陳大寶跌倒膝蓋擦傷，該生起初認為是對方先搶球而未察覺自身不當。教師先確認陳大寶至保健室處理，再分別聆聽兩人說明經過，引導該生說出當下生氣的感受，並討論推人可能造成的危險，共同想出下次生氣時可先深呼吸、以口語表達或請老師協助等做法。該生冷靜後承認推人不對，主動向陳大寶道歉，並表示下次會先用說的。教師後續將持續觀察該生的情緒調節與同儕互動情形。',
  };
  function showDemo() {
    const hasInput = ['#event', '#handling', '#response', '#keyPoints', '#contact'].some((s) => $(s).value.trim());
    if (hasInput && !confirm('要用範例內容取代目前填寫的內容嗎？（紀錄本不受影響）')) return;
    rememberForUndo();
    const cur = readForm();
    fillForm({ ...DEMO.form, date: todayStr(), length: cur.length, tone: cur.tone, nameMode: cur.nameMode });
    $('#keyPoints').value = DEMO.keyPoints;
    $('#contact').value = DEMO.contact;
    outNames = [DEMO.form.studentName, DEMO.form.otherNames];
    recordId = '';
    track('demo');
    if (!readForm().restoreNames) applyNameModeToOutput();
    updateCounts();
    saveDraft();
    $('#demoNote').hidden = false;
    setStatus('👀 示範結果', 'ok');
    guideTo($('#outputCard'), { block: 'start', force: true });
  }

  // ---------- 逐步引導：選完自動帶到下一步、產生後自動跳到結果 ----------
  const touchedSteps = new Set();
  const motion = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const singleColumn = () => window.matchMedia('(max-width: 1080px)').matches;
  function syncStickyHeights() {
    const root = document.documentElement.style;
    root.setProperty('--topbar-h', `${$('.topbar').offsetHeight}px`);
    root.setProperty('--stepper-h', `${$('#stepper').offsetHeight || 0}px`);
    const bar = $('.batch-bar');
    root.setProperty('--fab-lift', $('#viewBatch').hidden || !bar ? '0px' : `${bar.offsetHeight + 12}px`);
  }
  const stickyTop = () => $('.topbar').offsetHeight + ($('#viewSingle').hidden ? 0 : $('#stepper').offsetHeight);
  function flash(el, cls = 'guide-flash') {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 2200);
  }
  // 把下一個要填的地方帶進畫面：已經完整看得到就不捲，只閃一下提示
  function guideTo(el, { block = 'center', force = false, highlight = true } = {}) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const visible = r.top >= stickyTop() + 4 && r.bottom <= window.innerHeight - 4;
    if (force || !visible) el.scrollIntoView({ behavior: motion(), block });
    if (highlight) flash(el);
  }
  const fieldOf = (sel) => $(sel).closest('.field, .opt-row, fieldset') || $(sel);
  const stepEl = (n) => (n === 6 ? $('#outputCard') : $(`#step${n}`));
  function goStep(n, { focus = false } = {}) {
    guideTo(stepEl(n), { block: 'start', force: true });
    if (focus && n === 4 && window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => $('#event').focus({ preventScroll: true }), 450);
    }
  }
  function stepDone(n, f) {
    switch (n) {
      case 1: return !!(f.studentName || f.grade);
      case 2: return touchedSteps.has(2) || !!(f.categories.length || f.details.length || f.event);
      case 3: return !!(f.categories.length || f.details.length);
      case 4: return !!(f.event || f.handling || f.response);
      case 5: return touchedSteps.has(5) || !!($('#keyPoints').value.trim() || $('#contact').value.trim());
      default: return !!($('#keyPoints').value.trim() || $('#contact').value.trim());
    }
  }
  function currentStep() {
    const line = stickyTop() + 80;
    let cur = 1;
    const last = singleColumn() ? 6 : 5; // 電腦雙欄時結果在右邊，不參與捲動位置判斷
    for (let n = 1; n <= last; n += 1) {
      if (stepEl(n).getBoundingClientRect().top <= line) cur = n;
    }
    return cur;
  }
  function renderStepper() {
    if ($('#viewSingle').hidden) return;
    const f = readForm();
    const cur = currentStep();
    $$('#stepper button').forEach((b) => {
      const n = Number(b.dataset.step);
      const done = stepDone(n, f);
      b.classList.toggle('done', done);
      b.classList.toggle('current', n === cur);
      b.querySelector('.dot').textContent = done && n !== cur ? '✓' : String(n);
      if (n === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
  }
  let stepperRaf = 0;
  const renderStepperSoon = () => {
    if (stepperRaf) return;
    stepperRaf = requestAnimationFrame(() => { stepperRaf = 0; renderStepper(); });
  };

  // ---------- 個別輔導：產生與改寫 ----------
  let busy = false;
  let cancelCtl = null; // 個別產生／改寫的「取消」
  function setBusy(on, text = 'AI 正在撰寫紀錄…') {
    busy = on;
    cancelCtl = on ? new AbortController() : null;
    $('#overlayText').textContent = text;
    $('#btnGenerate').classList.toggle('loading', on);
    ['#btnGenerate', '#btnRegenerate', ...$$('[data-rewrite]').map((b) => b)].forEach((s) => {
      (typeof s === 'string' ? $(s) : s).disabled = on;
    });
    $('#outputCard').classList.toggle('busy', on);
  }

  let undoStack = null;
  function rememberForUndo() {
    const kp = $('#keyPoints').value;
    const ct = $('#contact').value;
    if (kp || ct) {
      undoStack = { kp, ct };
      $('#btnUndo').disabled = false;
    }
  }

  async function generate() {
    if (busy) return;
    let form = readForm();
    if (!form.event && !form.details.length) {
      toast('請填寫「事件經過」，或點選至少一個常見狀況', 'error');
      goStep(4, { focus: true });
      return;
    }
    if (!requireOnline() || !requireKey('不用金鑰：複製提示詞到 Gemini')) return;
    if (!(await confirmSingleNames()) || busy) return;
    form = readForm();
    const { system, user, aliases } = buildMessages(form, 'json');
    $('#demoNote').hidden = true;
    let autoFit = [];
    setBusy(true);
    setStatus('AI 整理中…');
    // 按下就先帶到結果區（看得到「AI 正在撰寫」），所有螢幕寬度都要
    guideTo($('#outputCard'), { block: 'start', force: true, highlight: false });
    try {
      const { signal } = cancelCtl;
      await ensureModel(signal);
      const r = await callGemini(system, user, {
        signal,
        onRetry: (n) => { setStatus(`伺服器忙碌，第 ${n} 次重試…`); $('#overlayText').textContent = `伺服器忙碌，自動重試中（第 ${n} 次）…`; },
        onSwitch: (m) => { setStatus(`改用 ${m}…`); $('#overlayText').textContent = '目前的模型暫時不能用，已自動改用另一個…'; },
      });
      rememberForUndo();
      rememberNames(aliases);
      $('#keyPoints').value = postProcess(r.key_points, aliases, form.restoreNames);
      $('#contact').value = postProcess(r.contact, aliases, form.restoreNames);
      updateCounts();
      saveDraft();
      setStatus(`完成 ✓（${lastModel}）`, 'ok');
      track('genOk');
      touchedSteps.add(5);
      guideTo($('#outputCard'), { block: 'start' });
      renderStepper();
      autoFit = ['keyPoints', 'contact'].filter((f) => countText($(`#${f}`).value, f).over);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) { setModel(''); forgetModels(); }
      if (isCancel(e)) { setStatus('已取消，原本的內容沒有變動'); } else {
        setStatus('產生失敗', 'err');
        toast(friendlyError(e), 'error', 6000);
        trackFail('genFail', e);
      }
    } finally {
      setBusy(false);
    }
    for (const f of autoFit) {
      await rewrite('shorten', { field: f, auto: true });
    }
  }

  // AI 看到的是「甲生」這類 2 字代號，換回真名（如 3 字）會變長，字數上限要先扣掉這段
  const nameMargin = (aliases) => aliases.filter((a) => !a.variant).reduce((sum, a) => sum + Math.max(0, a.real.length - a.code.length) * 2, 0);
  const aiLimit = (max, margin) => (max ? Math.max(10, max - (margin || 0)) : 0);

  function shortenUser(field, kp, ct, { margin = 0, lastCount = 0 } = {}) {
    const label = field === 'keyPoints' ? fmt.kpLabel : fmt.ctLabel;
    const other = field === 'keyPoints' ? fmt.ctLabel : fmt.kpLabel;
    const max = aiLimit(fieldMax(field), margin);
    const lines = [
      '### 目前的輔導紀錄',
      `${fmt.kpLabel}：${kp}`,
      `${fmt.ctLabel}：${ct}`,
      '',
      '### 改寫指示',
      `把「${label}」精簡到 ${max} 字以內（含標點符號；目標約 ${Math.max(8, Math.floor(max * 0.8))} 字），保留最關鍵的事實、教師的處理與後續做法，仍是一個完整段落。`,
      `「${other}」照原文輸出，一個字都不要改。`,
      '維持上述所有撰寫規則，只輸出結果。',
    ];
    if (lastCount) lines.push(`注意：上一版「${label}」是 ${lastCount} 字，仍超過 ${max} 字的上限，這次請大幅刪減，只留最核心的內容。`);
    return lines.join('\n');
  }

  async function rewrite(kind, { field, auto = false } = {}) {
    if (busy) return;
    const kp0 = $('#keyPoints').value.trim();
    const ct0 = $('#contact').value.trim();
    if (!kp0 && !ct0) { toast('先產生紀錄，才能改寫', 'error'); return; }
    if (!requireOnline() || !requireKey('不用金鑰：複製提示詞到 Gemini')) return;
    if (!auto && (!(await confirmSingleNames(true)) || busy)) return;
    const form = readForm();
    const aliases = outputAliases(form);
    const c = { ...form, target: effectiveTarget(form.target, form.actions) };
    const system = [...systemRules(c), '', '### 輸出格式', ...outputFormatLines('json')].join('\n');
    const shorten = kind === 'shorten';
    const user = shorten ? '' : [
      '### 目前的輔導紀錄',
      `${fmt.kpLabel}：${deidentify(kp0, aliases)}`,
      `${fmt.ctLabel}：${deidentify(ct0, aliases)}`,
      '',
      '### 改寫指示',
      REWRITE_RULE[kind],
      '維持兩段式與上述所有撰寫規則，只輸出改寫後的結果。',
    ].join('\n');
    const label = shorten ? `精簡到 ${fieldMax(field)} 字內` : `改寫成「${REWRITE_LABEL[kind]}」`;
    setBusy(true, auto ? `超過學校字數上限，正在自動精簡「${field === 'keyPoints' ? fmt.kpLabel : fmt.ctLabel}」…` : `AI 正在${label}…`);
    setStatus(`${shorten ? '精簡' : '改寫'}中…`);
    try {
      const { signal } = cancelCtl;
      await ensureModel(signal);
      if (shorten) {
        rememberForUndo();
        rememberNames(aliases);
        // 精簡一次還超過，就再精簡一次（最多兩次）
        let text = '';
        const margin = form.restoreNames ? nameMargin(aliases) : 0;
        let lastCount = 0;
        for (let i = 0; i < 3; i += 1) {
          const cur = { keyPoints: $('#keyPoints').value, contact: $('#contact').value };
          const u = shortenUser(field, deidentify(cur.keyPoints, aliases), deidentify(cur.contact, aliases), { margin, lastCount });
          const r = await callGemini(system, u, { signal, onRetry: (n) => setStatus(`伺服器忙碌，第 ${n} 次重試…`) });
          const raw = field === 'keyPoints' ? r.key_points : r.contact;
          text = postProcess(raw, aliases, form.restoreNames);
          $(`#${field}`).value = text;
          if (!countText(text, field).over) break;
          lastCount = countChars(toOneParagraph(raw));
          setStatus(`還超過上限，第 ${i + 2} 次精簡中…`);
        }
        updateCounts();
        saveDraft();
        const c = countText(text, field);
        const who = field === 'keyPoints' ? fmt.kpLabel : fmt.ctLabel;
        track('rewriteOk');
        setStatus(c.over ? `「${who}」已精簡，但仍${c.label}，請手動再刪一點`
          : `${auto ? '已自動' : '已'}把「${who}」精簡到 ${c.label} ✓ 不滿意可按復原`, c.over ? 'err' : 'ok');
        return;
      }
      const r = await callGemini(system, user, { signal, onRetry: (n) => setStatus(`伺服器忙碌，第 ${n} 次重試…`) });
      rememberForUndo();
      rememberNames(aliases);
      $('#keyPoints').value = postProcess(r.key_points, aliases, form.restoreNames);
      $('#contact').value = postProcess(r.contact, aliases, form.restoreNames);
      updateCounts();
      saveDraft();
      setStatus(`已改寫成「${REWRITE_LABEL[kind]}」✓ 不滿意可按復原`, 'ok');
      track('rewriteOk');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) { setModel(''); forgetModels(); }
      if (isCancel(e)) { setStatus('已取消'); } else {
        setStatus('改寫失敗', 'err');
        toast(friendlyError(e), 'error', 6000);
        trackFail('rewriteFail', e);
      }
    } finally {
      setBusy(false);
    }
  }

  function undo() {
    if (!undoStack) return;
    const cur = { kp: $('#keyPoints').value, ct: $('#contact').value };
    $('#keyPoints').value = undoStack.kp;
    $('#contact').value = undoStack.ct;
    undoStack = cur;
    updateCounts();
    saveDraft();
    setStatus('已切換回上一個版本（再按一次可切回來）', 'ok');
  }

  let lastChatAliases = [];
  async function copyPrompt() {
    const form = readForm();
    if (!form.event && !form.details.length) {
      toast('請填寫「事件經過」，或點選至少一個常見狀況', 'error');
      $('#event').focus();
      return;
    }
    if (!(await confirmSingleNames())) return;
    const { system, user, aliases } = buildMessages(readForm(), 'chat');
    lastChatAliases = aliases;
    const ok = await copyText(`${system}\n\n${user}`);
    if (!ok) {
      toast('複製失敗，請展開「查看實際送給 AI 的內容」手動複製', 'error', 5000);
      return;
    }
    track('copyPrompt');
    $('#pasteBack').open = true;
    toast('已複製！到 Gemini 貼上送出，再把回覆貼回右邊的「貼回來」區。', '', 5000);
    guideTo($('#pasteBack'), { block: 'center' });
    window.open('https://gemini.google.com/app', '_blank', 'noopener');
  }

  function parsePasted() {
    const text = $('#pasteText').value.trim();
    if (!text) { toast('請先貼上 Gemini 的回覆', 'error'); return; }
    const r = parsePlain(text);
    if (!r.key_points && !r.contact) {
      toast(`找不到「${fmt.kpLabel}」或「${fmt.ctLabel}」標題，請確認貼上的內容。`, 'error', 5000);
      return;
    }
    const aliases = lastChatAliases.length ? lastChatAliases : outputAliases(readForm());
    const restore = readForm().restoreNames;
    rememberForUndo();
    rememberNames(aliases);
    $('#keyPoints').value = postProcess(r.key_points, aliases, restore);
    $('#contact').value = postProcess(r.contact, aliases, restore);
    $('#pasteText').value = '';
    updateCounts();
    saveDraft();
    setStatus('已從貼上內容拆段 ✓', 'ok');
  }

  // ---------- 網路狀態 ----------
  const isOffline = () => navigator.onLine === false;
  function renderOnline() { $('#offlineBanner').hidden = !isOffline(); }
  function requireOnline() {
    if (!isOffline()) return true;
    toast('目前沒有網路，AI 暫時不能產生。草稿會自動保存，網路恢復後再按一次就好', 'error', 5000);
    const b = $('#offlineBanner');
    b.hidden = false;
    b.classList.remove('flash');
    void b.offsetWidth;
    b.classList.add('flash');
    return false;
  }
  // 批次產生途中斷線：等網路恢復再繼續；按「停止」會提早結束並回傳 false
  async function waitOnline(onTick) {
    while (isOffline()) {
      if (batchStop) return false;
      onTick();
      try { await sleepOrCancel(1000, batchCtl?.signal); } catch { return false; }
    }
    return !batchStop;
  }

  // ---------- 批次補登 ----------
  let batch = loadBatch();
  let batchBusy = false;
  let batchStop = false;
  let batchCtl = null;
  let stopSpeech = () => {};
  // 倒數等待；按「停止」會提早結束並回傳 false
  async function countdown(sec, onTick) {
    for (let s = sec; s > 0; s -= 1) {
      if (batchStop) return false;
      onTick(s);
      try { await sleepOrCancel(1000, batchCtl?.signal); } catch { return false; }
    }
    return !batchStop;
  }

  function newBatch() {
    return {
      seats: {},
      active: null,
      results: {},
      common: { date: todayStr(), grade: '', target: 'student', method: '個別晤談', length: 'short', tone: 'neutral', nameMode: 'real' },
    };
  }
  function loadBatch() {
    try {
      const b = JSON.parse(store.get(dataArea(), KEYS.batch) || 'null');
      if (b && b.seats && b.results && b.common) return b;
    } catch { /* 忽略 */ }
    return newBatch();
  }
  let batchTimer;
  function saveBatchSoon() {
    clearTimeout(batchTimer);
    batchTimer = setTimeout(() => store.set(dataArea(), KEYS.batch, JSON.stringify(batch)), 300);
  }
  const seatKeys = (obj) => Object.keys(obj).map(Number).sort((a, b) => a - b).map(String);

  function renderSeatGrid() {
    const html = [];
    for (let i = 1; i <= SEAT_MAX; i += 1) {
      const k = String(i);
      const cls = ['seat'];
      if (batch.seats[k]) cls.push('selected');
      if (batch.results[k]?.keyPoints || batch.results[k]?.contact) cls.push('done');
      if (batch.results[k]?.entered) cls.push('entered');
      if (batch.active === k) cls.push('active');
      const label = escapeHtml(seatLabel(k));
      html.push(`<button type="button" class="${cls.join(' ')}" data-seat="${k}" aria-pressed="${!!batch.seats[k]}" aria-label="${label}" title="${label}">${k}</button>`);
    }
    $('#seatGrid').innerHTML = html.join('');
    $('#seatCount').textContent = `已選 ${Object.keys(batch.seats).length} / ${BATCH_LIMIT} 人`;
  }

  function renderSeatEditor() {
    stopSpeech('#bNote');
    const k = batch.active;
    const s = k && batch.seats[k];
    $('#seatEditorEmpty').hidden = !!s;
    $('#seatEditorBody').hidden = !s;
    $('#btnRemoveSeat').hidden = !s;
    $('#seatEditorName').textContent = s ? `${seatLabel(k)}的狀況` : '勾選狀況';
    if (!s) return;
    $('#batchTagLib').innerHTML = tagLibHtml(s.details);
    $('#batchActions').innerHTML = actionsHtml(s.actions);
    $('#bNote').value = s.note || '';
    renderReportNotice($('#bReportNotice'), s.details);
  }

  function fillBatchCommon() {
    const c = batch.common;
    $('#bDate').value = c.date || todayStr();
    $('#bGrade').value = c.grade || '';
    $('#bTarget').value = c.target || 'student';
    $('#bMethod').value = c.method || '個別晤談';
    $$('input[name=bLength]').forEach((r) => { r.checked = r.value === (c.length || 'short'); });
    $$('input[name=bTone]').forEach((r) => { r.checked = r.value === (c.tone || 'neutral'); });
    $$('input[name=bNameMode]').forEach((r) => { r.checked = r.value === (c.nameMode || 'real'); });
  }
  function readBatchCommon() {
    batch.common = {
      date: $('#bDate').value,
      grade: $('#bGrade').value,
      target: $('#bTarget').value,
      method: $('#bMethod').value,
      length: ($('input[name=bLength]:checked') || {}).value || 'short',
      tone: ($('input[name=bTone]:checked') || {}).value || 'neutral',
      nameMode: ($('input[name=bNameMode]:checked') || {}).value || 'real',
    };
    saveBatchSoon();
  }

  function onSeatClick(e) {
    const btn = e.target.closest('.seat');
    if (!btn || batchBusy) return;
    const k = btn.dataset.seat;
    if (!batch.seats[k]) {
      if (Object.keys(batch.seats).length >= BATCH_LIMIT) {
        toast(`一次最多 ${BATCH_LIMIT} 位，先產生完這批再選下一批`, 'error');
        return;
      }
      batch.seats[k] = { details: [], actions: [], note: '' };
    }
    batch.active = k;
    renderSeatGrid();
    renderSeatEditor();
    saveBatchSoon();
    guideTo($('.seat-editor'), { block: 'start' });
  }

  function removeActiveSeat() {
    const k = batch.active;
    if (!k) return;
    delete batch.seats[k];
    delete batch.results[k];
    batch.active = null;
    renderSeatGrid();
    renderSeatEditor();
    renderBatchResults();
    saveBatchSoon();
  }

  function seatCase(k) {
    const s = batch.seats[k];
    const c = batch.common;
    return {
      date: c.date, grade: c.grade, method: c.method, location: '',
      target: effectiveTarget(c.target, s.actions),
      categories: categoriesFromDetails(s.details),
      details: s.details, actions: s.actions,
      event: s.note || '', handling: '', response: '',
      length: c.length, tone: c.tone,
    };
  }
  const seatAliases = (k, extraText = '') => {
    const s = batch.seats[k] || {};
    return buildAliases({ studentName: rosterName(k) || s.name || '', otherNames: (s.others || []).join(','), event: s.note || '', handling: '', response: '', extraText });
  };

  const seatHasInput = (k) => {
    const s = batch.seats[k];
    return s && (s.details.length || s.actions.length || (s.note || '').trim());
  };

  function setBatchProgress(done, total, text) {
    $('#batchProgressText').textContent = text;
    $('#batchBarFill').style.width = total ? `${Math.round((done / total) * 100)}%` : '0%';
  }

  async function batchGenerate() {
    if (batchBusy) return;
    readBatchCommon();
    const selected = seatKeys(batch.seats);
    if (!selected.length) { toast('先在左邊點選座號', 'error'); return; }
    const empty = selected.filter((k) => !seatHasInput(k));
    if (empty.length) {
      toast(`${empty.join('、')} 號還沒點選任何狀況或寫補充說明`, 'error', 4500);
      batch.active = empty[0];
      renderSeatGrid();
      renderSeatEditor();
      return;
    }
    const todo = selected.filter((k) => !(batch.results[k]?.keyPoints || batch.results[k]?.contact));
    if (!todo.length) { toast('這批都已經產生過了。要重寫某一位，請在結果卡片按「重寫」', 'error', 4500); return; }
    if (!requireOnline() || !requireKey('複製提示詞')) return;
    if (!(await confirmBatchNames(todo)) || batchBusy) return;

    batchBusy = true;
    batchStop = false;
    batchCtl = new AbortController();
    const { signal } = batchCtl;
    $('#btnBatchStop').hidden = false;
    $('#btnBatchGenerate').disabled = true;
    $('#btnBatchGenerate').classList.add('loading');
    guideTo($('.batch-results'), { block: 'start', force: true, highlight: false });
    let done = 0;
    let failed = 0;
    try {
      await ensureModel(signal);
      let stopped = false;
      for (const k of todo) {
        if (batchStop || signal.aborted) { stopped = true; break; }
        setBatchProgress(done, todo.length, `正在產生 ${k} 號（${done + 1} / ${todo.length}）…`);
        const aliases = seatAliases(k);
        const c = { ...seatCase(k), lenMargin: batch.common.nameMode !== 'code' ? nameMargin(aliases) : 0 };
        const system = [...systemRules(c), '', '### 輸出格式', ...outputFormatLines('json')].join('\n');
        const user = ['### 輔導資料', ...caseLines(c, (s) => deidentify(s, aliases))].join('\n');
        try {
          let r;
          let netWait = 0;
          for (let wait = 0; ; wait += 1) {
            try {
              r = await callGemini(system, user, {
                signal,
                onRetry: (n) => setBatchProgress(done, todo.length, `${k} 號：伺服器忙碌，第 ${n} 次重試…`),
                onSwitch: () => setBatchProgress(done, todo.length, `${k} 號：目前的模型暫時不能用，已自動改用另一個…`),
              });
              break;
            } catch (e) {
              if (isCancel(e)) { stopped = true; break; }
              // 網路中斷：等連線恢復後自動接著做同一位
              if (e && e.name === 'TypeError' && netWait < 5) {
                netWait += 1;
                const ok = await waitOnline(() => setBatchProgress(done, todo.length, `📡 網路中斷了，連線恢復後會自動繼續 ${seatLabel(k)}（可按「停止」）`));
                if (!ok) { stopped = true; break; }
                try { await sleepOrCancel(1500, signal); } catch { stopped = true; break; }
                continue;
              }
              // 每分鐘額度用完：倒數後自動繼續同一位（最多等 3 次）；每日額度用完就停
              if (!(e instanceof ApiError && e.status === 429 && !e.daily && wait < 3)) throw e;
              const sec = Math.min(90, Math.max(10, e.retryAfter || 60));
              const ok = await countdown(sec, (s) => setBatchProgress(done, todo.length, `⏳ 已達每分鐘免費額度，${s} 秒後自動繼續 ${seatLabel(k)}（可按「停止」）`));
              if (!ok) { stopped = true; break; }
            }
          }
          if (stopped) break;
          const show = batch.common.nameMode !== 'code';
          batch.results[k] = { keyPoints: postProcess(r.key_points, aliases, show), contact: postProcess(r.contact, aliases, show) };
          track('batchOk');
          // 超過學校字數上限就自動精簡（只有超過時才多花一次額度）
          for (const f of ['keyPoints', 'contact']) {
            if (countText(batch.results[k][f], f).over) {
              setBatchProgress(done, todo.length, `${seatLabel(k)}：超過學校字數上限，自動精簡中…`);
              await shortenSeatField(k, f, signal);
            }
          }
        } catch (e) {
          if (isCancel(e)) { stopped = true; break; }
          failed += 1;
          trackFail('batchFail', e);
          // 已經寫好、只是精簡失敗的，要保留寫好的內容
          const got = batch.results[k];
          if (!(got && got.keyPoints && got.contact)) batch.results[k] = { keyPoints: '', contact: '', error: friendlyError(e) };
          if (isFatal(e)) {
            if (e.status === 404) { setModel(''); forgetModels(); }
            toast(`已停止：${friendlyError(e)}`, 'error', 6000);
            break;
          }
        }
        done += 1;
        renderBatchResults();
        renderSeatGrid();
        saveBatchSoon();
        try { await sleepOrCancel(400, signal); } catch { stopped = true; break; }
      }
      if (stopped) {
        setBatchProgress(done, todo.length, `已停止：完成 ${done - failed} 位，剩下的再按「開始批次產生」會接著做`);
      } else {
        setBatchProgress(done, todo.length, failed ? `完成 ${done - failed} 位，${failed} 位失敗（可按「重寫」再試）` : `✓ 全部完成（${done} 位，${lastModel}）`);
        if (!failed) toast('批次產生完成 ✓');
      }
    } catch (e) {
      if (isCancel(e)) {
        setBatchProgress(done, todo.length, `已停止：完成 ${done - failed} 位，剩下的再按「開始批次產生」會接著做`);
      } else {
        setBatchProgress(done, todo.length, '產生失敗');
        toast(friendlyError(e), 'error', 6000);
      }
    } finally {
      batchBusy = false;
      batchStop = false;
      batchCtl = null;
      $('#btnBatchStop').hidden = true;
      $('#btnBatchGenerate').disabled = false;
      $('#btnBatchGenerate').classList.remove('loading');
      renderBatchResults();
    }
  }

  async function shortenSeatField(k, field, signal) {
    const r = batch.results[k];
    if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
    const c = seatCase(k);
    const aliases = seatAliases(k, [r.keyPoints, r.contact].join('\n'));
    const system = [...systemRules(c), '', '### 輸出格式', ...outputFormatLines('json')].join('\n');
    const show = batch.common.nameMode !== 'code';
    const margin = show ? nameMargin(aliases) : 0;
    let lastCount = 0;
    for (let i = 0; i < 3; i += 1) {
      const out = await callGemini(system, shortenUser(field, deidentify(r.keyPoints, aliases), deidentify(r.contact, aliases), { margin, lastCount }), { signal });
      const raw = field === 'keyPoints' ? out.key_points : out.contact;
      r[field] = postProcess(raw, aliases, show);
      if (!countText(r[field], field).over) break;
      lastCount = countChars(toOneParagraph(raw));
    }
  }

  async function batchShorten(k, field, btn) {
    if (batchBusy) return;
    if (!requireOnline() || !requireKey('複製提示詞')) return;
    if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
    if (!(await confirmBatchNames([k], true)) || batchBusy) return;
    const r = batch.results[k];
    batchBusy = true;
    btn.classList.add('loading');
    btn.disabled = true;
    try {
      await ensureModel();
      await shortenSeatField(k, field);
      saveBatchSoon();
      toast(`已把 ${seatLabel(k)} 精簡到 ${countText(r[field], field).label}`);
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
    } finally {
      batchBusy = false;
      renderBatchResults();
    }
  }

  function renderBatchResults() {
    const keys = seatKeys(batch.results);
    const box = $('#batchResultList');
    if (!keys.length) {
      box.innerHTML = '<p class="empty-text">產生後，每位學生的紀錄會出現在這裡，可以直接修改。</p>';
      return;
    }
    box.innerHTML = keys.map((k) => {
      const r = batch.results[k];
      const ok = !r.error && (r.keyPoints || r.contact);
      const name = rosterName(k);
      return `<article class="batch-card${r.error ? ' has-error' : ''}${r.entered ? ' entered' : ''}" data-seat="${k}">
        <div class="batch-card-head">
          <span class="seat-pill">${k} 號</span>
          ${name ? `<span class="seat-name">${escapeHtml(name)}</span>` : ''}
          ${r.entered ? '<span class="entered-pill">✓ 已登錄</span>' : ''}
          ${r.error ? `<span class="err-text">⚠️ ${escapeHtml(r.error)}</span>` : ''}
        </div>
        <div class="field-copy">
          <label class="mini-label">${escapeHtml(fmt.kpLabel)}</label>
          ${countSpan(r.keyPoints, 'keyPoints')}
          ${ok ? '<button type="button" class="btn small" data-bact="copyKp">複製</button>' : ''}
        </div>
        <textarea rows="2" data-field="keyPoints">${escapeHtml(r.keyPoints)}</textarea>
        <div class="field-copy">
          <label class="mini-label">${escapeHtml(fmt.ctLabel)}</label>
          ${countSpan(r.contact, 'contact')}
          ${ok ? '<button type="button" class="btn small" data-bact="copyCt">複製</button>' : ''}
        </div>
        <textarea rows="5" data-field="contact">${escapeHtml(r.contact)}</textarea>
        <div class="qc-slot">${batchQcHtml(k)}</div>
        <div class="batch-card-actions">
          ${ok ? `<button type="button" class="btn small ${r.entered ? 'ghost' : 'primary'}" data-bact="entered">${r.entered ? '↩ 取消已登錄' : '✓ 標記已登錄'}</button>` : ''}
          ${ok ? '<button type="button" class="btn small" data-bact="save">存入紀錄本</button>' : ''}
          <button type="button" class="btn small ghost" data-bact="redo" title="清掉這位的結果，下次批次產生時重寫">重寫</button>
        </div>
      </article>`;
    }).join('');
    renderEnteredCount();
  }

  function countSpan(text, field) {
    const c = countText(text, field);
    return `<span class="count${c.over ? ' over' : ''}" data-count="${field}">${c.label}</span>`;
  }

  function renderEnteredCount() {
    const keys = seatKeys(batch.results).filter((k) => batch.results[k].keyPoints || batch.results[k].contact);
    const n = keys.filter((k) => batch.results[k].entered).length;
    $('#enteredCount').textContent = keys.length ? `已登錄 ${n} / ${keys.length} 位` : '';
    $('#enteredCount').classList.toggle('all-done', keys.length > 0 && n === keys.length);
    $('#btnNextEntry').hidden = !keys.length || n === keys.length;
  }

  // 跳到下一位還沒登錄的學生，並先複製好第一欄
  function gotoNextEntry() {
    const k = seatKeys(batch.results).find((x) => (batch.results[x].keyPoints || batch.results[x].contact) && !batch.results[x].entered);
    if (!k) { toast('這批都登錄完了 🎉'); return; }
    const card = $(`.batch-card[data-seat="${k}"]`);
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('flash');
    void card.offsetWidth;
    card.classList.add('flash');
    copyText(batch.results[k].keyPoints).then((ok) => toast(ok ? `已複製 ${seatLabel(k)} 的「${fmt.kpLabel}」，貼上後再按「${fmt.ctLabel}」旁的複製` : '複製失敗', ok ? '' : 'error', 4000));
  }

  // 把紀錄放進清單：link 是上次存的編號；同一位學生、同一天就更新原本那筆，不重複計次
  const sameCase = (rec, form) => !!rec && ((rec.form && rec.form.studentName) || '') === (form.studentName || '') && recDate(rec) === form.date;
  function upsertRecord(list, link, rec) {
    const i = link ? list.findIndex((r) => r.id === link) : -1;
    if (i < 0 || !sameCase(list[i], rec.form)) { list.unshift(rec); return { id: rec.id, updated: false }; }
    list[i] = { ...rec, id: list[i].id, savedAt: list[i].savedAt, updatedAt: new Date().toISOString() };
    return { id: list[i].id, updated: true };
  }

  function seatRecord(k) {
    const c = seatCase(k);
    const r = batch.results[k];
    return {
      id: uid(),
      savedAt: new Date().toISOString(),
      form: {
        studentName: seatLabel(k), otherNames: '', grade: c.grade, date: c.date, target: c.target, method: c.method,
        location: '', categories: c.categories, details: c.details, actions: c.actions,
        event: c.event, handling: '', response: '', length: c.length, tone: c.tone,
        nameMode: batch.common.nameMode || 'real', restoreNames: batch.common.nameMode !== 'code',
      },
      keyPoints: r.keyPoints,
      contact: r.contact,
      names: realNames(seatAliases(k, `${r.keyPoints}\n${r.contact}`)),
    };
  }

  function onBatchResultClick(e) {
    const btn = e.target.closest('[data-bact]');
    if (!btn) return;
    const k = btn.closest('.batch-card').dataset.seat;
    const r = batch.results[k];
    if (btn.dataset.bact === 'shorten') { batchShorten(k, btn.dataset.field, btn); return; }
    if (btn.dataset.bact === 'copyKp' || btn.dataset.bact === 'copyCt') {
      const isKp = btn.dataset.bact === 'copyKp';
      copyText(isKp ? r.keyPoints : r.contact).then((ok) => toast(ok ? `已複製 ${seatLabel(k)} 的${isKp ? fmt.kpLabel : fmt.ctLabel} ✓` : '複製失敗', ok ? '' : 'error'));
    } else if (btn.dataset.bact === 'entered') {
      r.entered = !r.entered;
      saveBatchSoon();
      renderBatchResults();
      renderSeatGrid();
      if (r.entered) toast(`${seatLabel(k)} 已標記為登錄完成 ✓`);
    } else if (btn.dataset.bact === 'save') {
      if (!r.keyPoints && !r.contact) { toast('這位的結果是空的', 'error'); return; }
      if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
      const list = loadHistory();
      const res = upsertRecord(list, batch.seats[k].recordId, seatRecord(k));
      if (!saveHistory(list)) return;
      batch.seats[k].recordId = res.id;
      saveBatchSoon();
      renderHistoryCount();
      toast(res.updated ? `已更新紀錄本裡 ${k} 號的同一筆 💾` : `已把 ${k} 號存入紀錄本 💾`);
    } else if (btn.dataset.bact === 'redo') {
      delete batch.results[k];
      if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
      batch.active = k;
      renderBatchResults();
      renderSeatGrid();
      renderSeatEditor();
      saveBatchSoon();
      toast(`${k} 號可以調整狀況後，再按「開始批次產生」重寫`);
    }
  }

  function batchSaveAll() {
    const keys = seatKeys(batch.results).filter((k) => batch.results[k].keyPoints || batch.results[k].contact);
    if (!keys.length) { toast('還沒有可以儲存的結果', 'error'); return; }
    const list = loadHistory();
    const saved = keys.map((k) => {
      if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
      return { k, ...upsertRecord(list, batch.seats[k].recordId, seatRecord(k)) };
    });
    if (!saveHistory(list)) return;
    saved.forEach(({ k, id }) => { batch.seats[k].recordId = id; });
    saveBatchSoon();
    renderHistoryCount();
    const updated = saved.filter((x) => x.updated).length;
    toast(`已把 ${keys.length} 位存入紀錄本 💾${updated ? `（其中 ${updated} 位是更新原本那筆）` : ''}${backupNudge()}`, '', backupNeeded() ? 4500 : 2600);
  }

  function batchReset() {
    if (!Object.keys(batch.seats).length && !Object.keys(batch.results).length) return;
    if (!confirm('確定清空這批的座號、狀況與結果？（紀錄本不受影響，建議先「全部存入紀錄本」）')) return;
    const { common } = batch;
    batch = newBatch();
    batch.common = common;
    store.set(dataArea(), KEYS.batch, JSON.stringify(batch));
    renderSeatGrid();
    renderSeatEditor();
    renderBatchResults();
    setBatchProgress(0, 0, '尚未開始');
  }

  async function batchCopyPrompt() {
    readBatchCommon();
    const selected = seatKeys(batch.seats).filter(seatHasInput);
    if (!selected.length) { toast('先點選座號並勾選狀況', 'error'); return; }
    if (!(await confirmBatchNames(selected))) return;
    const c0 = seatCase(selected[0]);
    const system = systemRules({ ...c0, target: batch.common.target });
    system.push(
      '- 每位學生的輔導對象以各自資料中的「輔導對象」為準。',
      '',
      '### 輸出格式',
      `本次共有 ${selected.length} 位學生，請依座號分別輸出，每位格式如下，不要有其他說明：`,
      '【3號】',
      `${fmt.kpLabel}：（一段文字）`,
      `${fmt.ctLabel}：（一段文字）`,
    );
    const blocks = selected.map((k) => {
      const aliases = seatAliases(k);
      return [`### 【${k}號】的輔導資料`, ...caseLines(seatCase(k), (s) => deidentify(s, aliases))].join('\n');
    });
    const ok = await copyText(`${system.join('\n')}\n\n${blocks.join('\n\n')}`);
    if (!ok) { toast('複製失敗，請再試一次', 'error'); return; }
    track('copyPrompt');
    $('#batchPasteBack').open = true;
    toast('已複製批次提示詞！貼到 Gemini，再把回覆貼回下方「依座號拆開」。', '', 5000);
    window.open('https://gemini.google.com/app', '_blank', 'noopener');
  }

  function batchParse() {
    const text = $('#batchPasteText').value.trim();
    if (!text) { toast('請先貼上 Gemini 的回覆', 'error'); return; }
    const parts = text.replace(/\*\*/g, '').split(/【\s*(\d{1,2})\s*號\s*】/);
    let n = 0;
    for (let i = 1; i < parts.length; i += 2) {
      const k = String(Number(parts[i]));
      const r = parsePlain(parts[i + 1]);
      if (!r.key_points && !r.contact) continue;
      const show = batch.common.nameMode !== 'code';
      const aliases = seatAliases(k, parts[i + 1]);
      batch.results[k] = { keyPoints: postProcess(r.key_points, aliases, show), contact: postProcess(r.contact, aliases, show) };
      if (!batch.seats[k]) batch.seats[k] = { details: [], actions: [], note: '' };
      n += 1;
    }
    if (!n) { toast('找不到「【3號】」這樣的座號標題，請確認貼上的內容', 'error', 5000); return; }
    $('#batchPasteText').value = '';
    renderBatchResults();
    renderSeatGrid();
    saveBatchSoon();
    toast(`已拆出 ${n} 位學生的紀錄 ✓`);
  }

  // ---------- 紀錄本 ----------
  let recordId = ''; // 目前這份結果在紀錄本裡的編號
  function saveRecord() {
    const keyPoints = $('#keyPoints').value.trim();
    const contact = $('#contact').value.trim();
    if (!keyPoints && !contact) { toast('結果是空的，先產生紀錄吧', 'error'); return; }
    const list = loadHistory();
    const form = readForm();
    const prev = list.find((r) => r.id === recordId);
    let link = recordId;
    // 同一位學生同一天、但事件已經改寫過：可能是另一件事，問清楚再決定，避免蓋掉前一筆
    if (sameCase(prev, form) && ['event', 'handling', 'response'].some((f) => ((prev.form || {})[f] || '') !== form[f])
      && !confirm('這位學生這一天剛才已經存過一筆，而事件內容有修改。\n\n按「確定」＝更新原本那一筆\n按「取消」＝另外存成新的一筆')) link = '';
    const res = upsertRecord(list, link, { id: uid(), savedAt: new Date().toISOString(), form, keyPoints, contact, names: outNames });
    if (!saveHistory(list)) return;
    recordId = res.id;
    saveDraft();
    renderHistoryCount();
    refreshFollowup();
    toast(`${res.updated ? '已更新紀錄本裡的同一筆' : '已存入紀錄本'} 💾${backupNudge()}`, '', backupNeeded() ? 4500 : 2600);
  }

  function renderHistoryCount() {
    $('#historyCount').textContent = loadHistory().length;
    const need = backupNeeded();
    $('#historyCount').classList.toggle('warn', need);
    $('#btnHistory').title = need ? '有紀錄還沒備份，建議打開紀錄本按「備份成檔案」' : '已儲存的輔導紀錄';
  }
  const backupNudge = () => (backupNeeded() ? '（有 ' + unbackedCount() + ' 筆還沒備份，記得到紀錄本備份）' : '');

  // 「3 號 陳美美」與「陳美美」視為同一位學生；只有座號（如「3 號」）時保留座號
  const studentOf = (r) => ((r.form && r.form.studentName) || '（未填姓名）').replace(/^\d{1,2}\s*號\s+(?=\S)/, '');
  function filteredHistory() {
    const q = $('#historySearch').value.trim();
    const stu = $('#historyStudent').value;
    const from = $('#historyFrom').value;
    const to = $('#historyTo').value;
    const list = loadHistory().filter((r) => {
      const f = r.form || {};
      const d = recDate(r);
      if (stu && studentOf(r) !== stu) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (!q) return true;
      return [f.studentName, f.date, f.grade, (f.categories || []).join(' '), (f.details || []).join(' '), r.keyPoints, r.contact].join(' ').includes(q);
    });
    // 選了某位學生 → 依時間由舊到新排成時間軸；否則最新的在上面
    return list.sort((a, b) => (stu ? recDate(a).localeCompare(recDate(b)) : recDate(b).localeCompare(recDate(a))));
  }

  function renderStudentOptions() {
    const sel = $('#historyStudent');
    const cur = sel.value;
    const counts = {};
    loadHistory().forEach((r) => { counts[studentOf(r)] = (counts[studentOf(r)] || 0) + 1; });
    const names = Object.keys(counts).sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }));
    sel.innerHTML = `<option value="">全部學生（${names.length} 位）</option>${names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}（${counts[n]} 筆）</option>`).join('')}`;
    sel.value = names.includes(cur) ? cur : '';
  }

  function renderHistory() {
    renderStudentOptions();
    const stu = $('#historyStudent').value;
    const list = filteredHistory();
    const filtered = !!(stu || $('#historySearch').value.trim() || $('#historyFrom').value || $('#historyTo').value);
    const ul = $('#historyList');
    ul.classList.toggle('timeline', !!stu);
    const sum = $('#historySummary');
    if (stu && list.length) {
      const cats = {};
      list.forEach((r) => ((r.form && r.form.categories) || []).forEach((c) => { cats[c] = (cats[c] || 0) + 1; }));
      const catText = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}×${n}`).join('、');
      sum.textContent = `📈 ${stu}：共 ${list.length} 筆，${recDate(list[0])} ～ ${recDate(list[list.length - 1])}${catText ? `｜${catText}` : ''}`;
    } else {
      sum.textContent = filtered ? `符合條件：${list.length} 筆` : `共 ${list.length} 筆紀錄`;
    }
    $('#btnClearFilter').hidden = !filtered;
    if (!list.length) {
      ul.innerHTML = `<li class="empty-text">${filtered ? '找不到符合的紀錄' : '還沒有儲存的紀錄'}</li>`;
      return;
    }
    ul.innerHTML = list.map((r, i) => {
      const f = r.form || {};
      const tags = (f.categories || []).map((c) => `<span class="history-tag">${escapeHtml(c)}</span>`).join('');
      return `<li class="history-item" data-id="${escapeHtml(r.id)}">
        <div class="history-meta">
          ${stu ? `<span class="tl-no">第 ${i + 1} 次</span>` : ''}
          <button type="button" class="history-student" data-act="student" title="只看這位學生的紀錄">${escapeHtml(studentOf(r))}</button>
          <span>${escapeHtml(f.grade || '')}</span>
          <span>${escapeHtml(recDate(r))}</span>
          <span>${escapeHtml(f.method || '')}</span>
          ${tags}
        </div>
        <p class="history-preview">${escapeHtml(r.keyPoints)}</p>
        <div class="history-actions">
          <button type="button" class="btn small" data-act="load">載入</button>
          <button type="button" class="btn small" data-act="copy">複製</button>
          <button type="button" class="btn small danger-ghost" data-act="delete">刪除</button>
        </div>
      </li>`;
    }).join('');
  }

  function printHistory() {
    const list = filteredHistory();
    if (!list.length) { toast('沒有可以列印的紀錄', 'error'); return; }
    const stu = $('#historyStudent').value;
    $('#printArea').innerHTML = `
      <h1>學生輔導紀錄${stu ? `｜${escapeHtml(stu)}` : ''}</h1>
      <p class="print-sub">共 ${list.length} 筆（${escapeHtml(rocDate(recDate(list[stu ? 0 : list.length - 1])))} ～ ${escapeHtml(rocDate(recDate(list[stu ? list.length - 1 : 0])))}）</p>
      ${list.map((r) => {
        const f = r.form || {};
        return `<section>
          <h2>${escapeHtml(rocDate(recDate(r)))}｜${escapeHtml(studentOf(r))}｜${escapeHtml(f.method || '')}${(f.categories || []).length ? `｜${escapeHtml(f.categories.join('、'))}` : ''}</h2>
          <p><strong>${escapeHtml(fmt.kpLabel)}：</strong>${escapeHtml(r.keyPoints)}</p>
          <p><strong>${escapeHtml(fmt.ctLabel)}：</strong>${escapeHtml(r.contact)}</p>
        </section>`;
      }).join('')}`;
    window.print();
  }

  let lastDeleted = null; // { rec, idx }：誤刪時提供 6 秒復原
  let undoTimer = 0;
  function clearHistoryUndo() {
    clearTimeout(undoTimer);
    undoTimer = 0;
    lastDeleted = null;
    const bar = $('#historyUndoBar');
    if (bar) bar.hidden = true;
  }
  function showHistoryUndo(rec, idx) {
    clearTimeout(undoTimer);
    lastDeleted = { rec, idx };
    $('#historyUndoText').textContent = `🗑️ 已刪除「${studentOf(rec)}（${recDate(rec) || '未填日期'}）」的紀錄`;
    $('#historyUndoBar').hidden = false;
    undoTimer = setTimeout(clearHistoryUndo, 6000);
  }
  function restoreDeletedRecord() {
    if (!lastDeleted) return;
    const { rec, idx } = lastDeleted;
    clearHistoryUndo();
    const list = loadHistory();
    if (!list.some((r) => r.id === rec.id)) {
      list.splice(Math.min(idx, list.length), 0, rec);
      if (!saveHistory(list)) return;
    }
    renderHistory();
    renderHistoryCount();
    renderBackupHint();
    refreshFollowup();
    toast('已復原該筆紀錄 ✓');
  }

  function copyTimeline() {
    const list = filteredHistory();
    if (!list.length) { toast('沒有可以複製的紀錄', 'error'); return; }
    const stu = $('#historyStudent').value;
    const start = recDate(list[stu ? 0 : list.length - 1]);
    const end = recDate(list[stu ? list.length - 1 : 0]);
    const header = [
      stu ? `【個案輔導歷程｜${stu}】` : '【輔導紀錄彙整】',
      `期間：${rocShort(start)} ～ ${rocShort(end)}｜共 ${list.length} 筆`,
    ];
    const body = list.map((r, i) => {
      const f = r.form || {};
      const meta = [rocDate(recDate(r)), stu ? '' : studentOf(r), f.method || '', (f.categories || []).join('、')].filter(Boolean).join('｜');
      return `${stu ? `第 ${i + 1} 次｜` : `${i + 1}. `}${meta}\n${fmt.kpLabel}：${r.keyPoints}\n${fmt.ctLabel}：${r.contact}`;
    });
    copyText([...header, '', ...body.join('\n\n').split('\n')].join('\n'))
      .then((ok) => toast(ok ? `已複製 ${list.length} 筆歷程文字 ✓` : '複製失敗', ok ? '' : 'error'));
  }

  function onHistoryClick(e) {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('.history-item').dataset.id;
    const list = loadHistory();
    const idx = list.findIndex((r) => r.id === id);
    const rec = idx >= 0 ? list[idx] : null;
    if (!rec) return;
    if (btn.dataset.act === 'student') {
      $('#historyStudent').value = studentOf(rec);
      renderHistory();
      return;
    }
    if (btn.dataset.act === 'load') {
      switchView('single');
      fillForm(rec.form);
      $('#keyPoints').value = rec.keyPoints;
      $('#contact').value = rec.contact;
      recordId = rec.id;
      outNames = [...new Set(namesOfRecord(rec).flatMap(splitNames))];
      updateCounts();
      saveDraft();
      $('#historyDialog').close();
      setStatus('已載入紀錄', 'ok');
      guideTo($('#outputCard'), { block: 'start', force: true });
    } else if (btn.dataset.act === 'copy') {
      copyText(`${fmt.kpLabel}：${rec.keyPoints}\n\n${fmt.ctLabel}：${rec.contact}`).then((ok) => toast(ok ? '已複製' : '複製失敗', ok ? '' : 'error'));
    } else if (btn.dataset.act === 'delete') {
      if (!saveHistory(list.filter((r) => r.id !== id))) return;
      renderHistory();
      renderHistoryCount();
      renderBackupHint();
      refreshFollowup();
      showHistoryUndo(rec, idx);
    }
  }

  function exportCsv() {
    const list = filteredHistory();
    if (!list.length) { toast('沒有可以匯出的紀錄', 'error'); return; }
    // 開頭為 =、+、-、@ 等字元時補上單引號，避免 Excel 打開誤當公式執行或顯示 #NAME?
    const safeCsv = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
    const cell = (v) => `"${safeCsv(v).replace(/"/g, '""')}"`;
    const rows = [['日期', '年級', '學生', '輔導對象', '輔導方式', '晤談地點', '輔導類別', '狀況細節', fmt.kpLabel, fmt.ctLabel]];
    list.forEach((r) => {
      const f = r.form || {};
      rows.push([recDate(r), f.grade, f.studentName, TARGET_LABEL[f.target] || '', f.method, f.location || '', (f.categories || []).join('、'), (f.details || []).join('、'), r.keyPoints, r.contact]);
    });
    const stu = $('#historyStudent').value;
    downloadFile(`輔導紀錄${stu ? `_${stu}` : ''}_${todayStr()}.csv`, `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`, 'text/csv;charset=utf-8');
    toast(`已匯出 ${list.length} 筆`);
  }

  // ---------- 學期統計 ----------
  // 學年度：8 月～隔年 7 月；上學期 8～1 月、下學期 2～7 月
  function semesterOf(iso) {
    const [y, m] = String(iso || '').split('-').map(Number);
    if (!y || !m) return null;
    return { ay: m >= 8 ? y - 1911 : y - 1912, term: m >= 8 || m === 1 ? 1 : 2 };
  }
  function periodRange(key) {
    const [kind, a, t] = key.split(':');
    const y = Number(a) + 1911; // 學年度開始那年（西元）
    if (kind === 's') return t === '1' ? [`${y}-08-01`, `${y + 1}-01-31`] : [`${y + 1}-02-01`, `${y + 1}-07-31`];
    if (kind === 'y') return [`${y}-08-01`, `${y + 1}-07-31`];
    return ['', ''];
  }
  function periodLabel(key) {
    const [kind, a, t] = key.split(':');
    if (kind === 's') return `${a} 學年度${t === '1' ? '上' : '下'}學期`;
    if (kind === 'y') return `${a} 學年度（全學年）`;
    return '全部紀錄';
  }
  function renderStatsOptions() {
    const sel = $('#statsPeriod');
    const cur = sel.value;
    const now = semesterOf(todayStr());
    const nowKey = `s:${now.ay}:${now.term}`;
    const sems = new Set([nowKey]);
    const years = new Set();
    loadHistory().forEach((r) => {
      const s = semesterOf(recDate(r));
      if (s) { sems.add(`s:${s.ay}:${s.term}`); years.add(`y:${s.ay}`); }
    });
    const rank = (k) => { const [, a, t] = k.split(':'); return Number(a) * 10 + Number(t || 0); };
    const desc = (set) => [...set].sort((a, b) => rank(b) - rank(a));
    const opts = [...desc(sems), ...desc(years), 'all'];
    sel.innerHTML = opts.map((k) => `<option value="${k}">${escapeHtml(periodLabel(k))}${k === nowKey ? '（本學期）' : ''}</option>`).join('');
    sel.value = opts.includes(cur) ? cur : nowKey;
  }

  const TARGET_SHORT = { student: '學生本人', parent: '家長', both: '學生＋家長', teacher: '教師／輔導室' };
  // 次數多的在前；次數相同時依畫面上選項的順序（沒有順序表的依筆畫）
  const tally = (items, order = []) => {
    const idx = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
    return Object.entries(items.reduce((o, k) => { o[k] = (o[k] || 0) + 1; return o; }, {}))
      .sort((a, b) => b[1] - a[1] || idx(a[0]) - idx(b[0]) || a[0].localeCompare(b[0], 'zh-Hant', { numeric: true }));
  };
  function monthsBetween(a, b) {
    const out = [];
    let [y, m] = a.split('-').map(Number);
    const [ey, em] = b.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      out.push(`${y}-${String(m).padStart(2, '0')}`);
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out.slice(-24);
  }
  function computeStats(key) {
    const [from, to] = periodRange(key);
    const list = loadHistory().filter((r) => { const d = recDate(r); return (!from || d >= from) && (!to || d <= to); });
    const f = (r) => r.form || {};
    const dates = list.map(recDate).sort();
    const start = from || dates[0] || '';
    const end = to || dates[dates.length - 1] || '';
    const months = start ? monthsBetween(start.slice(0, 7), end.slice(0, 7))
      .map((mo) => [mo, list.filter((r) => recDate(r).startsWith(mo)).length]) : [];
    return {
      key, from, to, start, end, list, n: list.length, months,
      students: tally(list.map(studentOf)),
      parentContact: list.filter((r) => ['parent', 'both'].includes(f(r).target) || (f(r).actions || []).includes('聯絡家長')).length,
      referral: list.filter((r) => (f(r).actions || []).includes('轉介輔導室')).length,
      sensitive: list.filter((r) => (f(r).details || []).some((d) => SENSITIVE_TAGS.includes(d))).length,
      cats: tally(list.flatMap((r) => f(r).categories || []), CATEGORIES),
      methods: tally(list.map((r) => f(r).method || '未填'), METHODS),
      targets: tally(list.map((r) => TARGET_SHORT[f(r).target] || '未填'), Object.values(TARGET_SHORT)),
      details: tally(list.flatMap((r) => f(r).details || []), Object.values(DETAILS_MAP).flat()).slice(0, 8),
    };
  }

  // 橫條清單：條長＝和第一名相比，數字旁標出佔人次的百分比
  function barList(rows, total, { student = false } = {}) {
    if (!rows.length) return '<p class="muted">（沒有資料）</p>';
    const top = rows[0][1];
    return `<ul class="bar-list">${rows.map(([label, n]) => {
      const pct = Math.round((n / total) * 100);
      const name = student
        ? `<button type="button" class="stat-student" data-student="${escapeHtml(label)}" title="查看 ${escapeHtml(label)} 的紀錄">${escapeHtml(label)}</button>`
        : escapeHtml(label);
      return `<li title="${escapeHtml(label)}：${n} 次（佔 ${pct}%）"><span class="bar-label">${name}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(3, (n / top) * 100)}%"></span></span><span class="bar-num">${n}<small>${pct}%</small></span></li>`;
    }).join('')}</ul>`;
  }
  function monthChart(months) {
    const top = Math.max(1, ...months.map((m) => m[1]));
    const label = months.map(([mo, n]) => `${Number(mo.slice(5))} 月 ${n} 次`).join('、');
    return `<div class="month-chart" role="img" aria-label="各月人次：${escapeHtml(label)}">${months.map(([mo, n]) => {
      const [y, m] = mo.split('-').map(Number);
      // 數字緊貼在長條上方；長條最高 100px
      return `<div class="month-col" title="${y - 1911} 年 ${m} 月：${n} 次"><span class="month-plot"><span class="month-num">${n || ''}</span><span class="month-bar" style="height:${n ? Math.max(4, Math.round((n / top) * 100)) : 0}px"></span></span><span class="month-lbl">${m} 月</span></div>`;
    }).join('')}</div>`;
  }

  let lastStats = null;
  function renderStats() {
    const s = computeStats($('#statsPeriod').value);
    lastStats = s;
    $('#statsRange').textContent = s.start ? `統計期間：${rocShort(s.start)} ～ ${rocShort(s.end)}，共 ${s.n} 筆紀錄` : '還沒有任何紀錄';
    $('#btnCopyStats').disabled = !s.n;
    if (!s.n) {
      $('#statsBody').innerHTML = '<p class="empty-text big">這段期間還沒有輔導紀錄</p>';
      return;
    }
    const tile = (n, unit, label, cls = '') => `<div class="stat-tile ${cls}"><span class="n">${n}<small>${unit}</small></span><span class="l">${label}</span></div>`;
    const topStu = s.students.slice(0, 10);
    const restStu = s.students.length - topStu.length;
    $('#statsBody').innerHTML = `
      <div class="stat-tiles">
        ${tile(s.n, '次', '輔導人次')}
        ${tile(s.students.length, '位', '輔導學生')}
        ${tile(s.parentContact, '次', '聯繫家長')}
        ${tile(s.referral, '次', '轉介輔導室')}
        ${s.sensitive ? tile(s.sensitive, '筆', '涉及通報事項標籤，請確認已依學校流程通報', 'warn') : ''}
      </div>
      <div class="stats-grid">
        <section class="stat-card"><h3>輔導類別</h3>${barList(s.cats, s.n)}<p class="stat-note">一筆紀錄可以勾選多個類別，合計可能超過人次。</p></section>
        <section class="stat-card"><h3>輔導方式</h3>${barList(s.methods, s.n)}</section>
        <section class="stat-card"><h3>輔導對象</h3>${barList(s.targets, s.n)}</section>
        <section class="stat-card"><h3>常見狀況（前 8 項）</h3>${barList(s.details, s.n)}</section>
        <section class="stat-card wide"><h3>各月人次</h3>${monthChart(s.months)}</section>
        <section class="stat-card wide"><h3>輔導次數較多的學生</h3>${barList(topStu, s.n, { student: true })}<p class="stat-note">點學生姓名可以看這段期間的完整紀錄${restStu ? `；另有 ${restStu} 位學生沒有列出` : ''}。</p></section>
      </div>`;
  }

  // 給輔導室報表用的文字摘要（不含學生姓名）
  function statsText(s) {
    const join = (rows) => rows.map(([k, n]) => `${k} ${n} 次`).join('、') || '無';
    return [
      `【${periodLabel(s.key)} 輔導紀錄統計】`,
      `統計期間：${rocShort(s.start)}～${rocShort(s.end)}`,
      `輔導人次：${s.n} 次（學生 ${s.students.length} 位）`,
      `聯繫家長：${s.parentContact} 次｜轉介輔導室：${s.referral} 次${s.sensitive ? `｜涉及通報事項標籤：${s.sensitive} 筆` : ''}`,
      `輔導類別：${join(s.cats)}`,
      `輔導方式：${join(s.methods)}`,
      `輔導對象：${join(s.targets)}`,
      `各月人次：${s.months.map(([mo, n]) => `${Number(mo.slice(5))} 月 ${n}`).join('、')}`,
    ].join('\n');
  }

  function switchHistTab(pane) {
    $$('.hist-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.pane === pane)));
    $('#histListPane').hidden = pane !== 'list';
    $('#histStatsPane').hidden = pane !== 'stats';
    if (pane === 'stats') {
      renderStatsOptions();
      renderStats();
    }
  }

  // ---------- 備份與還原 ----------
  const BACKUP_TYPE = 'counseling-record-helper-backup';
  const getLastBackup = () => store.get(dataArea(), KEYS.lastBackup) || '';
  const unbackedCount = () => {
    const last = getLastBackup();
    return loadHistory().filter((r) => !last || (r.updatedAt || r.savedAt || '') > last).length;
  };
  // 新增 5 筆以上沒備份，或距上次備份超過 14 天且有新紀錄，就提醒
  function backupNeeded() {
    const n = unbackedCount();
    if (n >= 5) return true;
    const last = getLastBackup();
    return n > 0 && !!last && Date.now() - new Date(last).getTime() > 14 * 86400000;
  }
  function fmtDateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear() - 1911}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function renderBackupHint() {
    const el = $('#backupHint');
    const total = loadHistory().length;
    const last = getLastBackup();
    const n = unbackedCount();
    const need = backupNeeded();
    el.className = `backup-hint${need ? ' need' : ''}`;
    if (!total) { el.textContent = '紀錄本還是空的。存入紀錄後，記得定期「備份成檔案」，換電腦或清除瀏覽資料也不怕。'; return; }
    el.textContent = last
      ? `上次備份：${fmtDateTime(last)}${n ? `，之後新增了 ${n} 筆還沒備份` : '，目前都已備份 ✓'}`
      : `這 ${total} 筆紀錄還沒備份過。清除瀏覽資料或換電腦就會不見，建議現在「備份成檔案」。`;
  }
  function downloadFile(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportBackup() {
    const records = loadHistory();
    if (!records.length && !Object.keys(roster).length) { toast('紀錄本和名冊都是空的，不需要備份', 'error'); return; }
    const data = { type: BACKUP_TYPE, version: 1, exportedAt: new Date().toISOString(), records, roster };
    downloadFile(`輔導紀錄備份_${todayStr()}.json`, JSON.stringify(data, null, 2), 'application/json');
    store.set(dataArea(), KEYS.lastBackup, new Date().toISOString());
    renderBackupHint();
    renderHistoryCount();
    toast(`已備份 ${records.length} 筆紀錄${Object.keys(roster).length ? '與班級名冊' : ''}。檔案含學生姓名，請妥善保存 🔒`, '', 4500);
  }
  async function importBackup(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { toast('這個檔案無法讀取，請確認是本工具的備份檔（.json）', 'error', 5000); return; }
    if (!data || data.type !== BACKUP_TYPE || !Array.isArray(data.records)) {
      toast('這不是輔導紀錄小幫手的備份檔', 'error', 5000);
      return;
    }
    const list = loadHistory();
    const ids = new Set(list.map((r) => r.id));
    const fresh = data.records.filter((r) => r && r.id && (r.keyPoints || r.contact) && !ids.has(r.id));
    const merged = [...list, ...fresh].sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    if (!saveHistory(merged)) return;
    let rosterMsg = '';
    const incoming = data.roster && typeof data.roster === 'object' ? data.roster : {};
    if (Object.keys(incoming).length) {
      const same = JSON.stringify(incoming) === JSON.stringify(roster);
      if (!Object.keys(roster).length || (!same && confirm('備份檔裡有班級名冊，要用它取代目前的名冊嗎？'))) {
        saveRoster(incoming);
        renderRosterList();
        rosterMsg = '，並還原班級名冊';
      }
    }
    renderHistory();
    renderHistoryCount();
    renderBackupHint();
    renderSeatGrid();
    renderBatchResults();
    toast(`已還原 ${fresh.length} 筆紀錄${data.records.length - fresh.length ? `（略過 ${data.records.length - fresh.length} 筆已存在的）` : ''}${rosterMsg} ✓`, '', 4500);
  }

  // ---------- 班級名冊視窗 ----------
  function renderRosterList() {
    $('#rosterList').innerHTML = Object.keys(roster).map(Number).sort((a, b) => a - b)
      .map((k) => `<option value="${escapeHtml(roster[k])}">${k} 號</option>`).join('');
    const n = Object.keys(roster).length;
    $$('.roster-count').forEach((el) => { el.textContent = n ? `${n} 人` : ''; });
  }
  function previewRoster() {
    const { map, bad } = parseRoster($('#rosterText').value);
    const n = Object.keys(map).length;
    const el = $('#rosterPreview');
    el.className = `roster-preview${bad.length ? ' warn' : ''}`;
    el.textContent = n || bad.length
      ? `已辨識 ${n} 位${bad.length ? `；有 ${bad.length} 行看不懂（例如「${bad[0].slice(0, 12)}」），請改成「座號 姓名」` : ' ✓'}`
      : '每行一位，例如「1 王小明」。也可以直接從 Excel 複製「座號、姓名」兩欄貼上。';
  }
  function openRoster() {
    $('#rosterText').value = rosterToText(roster);
    previewRoster();
    $('#rosterDialog').showModal();
  }
  function saveRosterFromDialog() {
    const { map, bad } = parseRoster($('#rosterText').value);
    if (bad.length && !confirm(`有 ${bad.length} 行看不懂，會被略過。仍要儲存嗎？`)) return;
    const ok = saveRoster(map);
    renderRosterList();
    renderSeatGrid();
    renderSeatEditor();
    renderBatchResults();
    $('#rosterDialog').close();
    if (!ok) { toast('⚠️ 名冊沒有存進瀏覽器（空間已滿或不允許儲存），關閉分頁後會不見', 'error', 7000); return; }
    toast(Object.keys(map).length ? `已儲存 ${Object.keys(map).length} 位學生的名冊（只存在這台電腦）` : '已清空名冊');
  }

  // ---------- 列印 ----------
  function printRecord() {
    const keyPoints = $('#keyPoints').value.trim();
    const contact = $('#contact').value.trim();
    if (!keyPoints && !contact) { toast('結果是空的，先產生紀錄吧', 'error'); return; }
    const f = readForm();
    $('#printArea').innerHTML = `
      <h1>學生輔導紀錄</h1>
      <table>
        <tr><th>學生</th><td>${escapeHtml(f.studentName || '')}</td><th>年級</th><td>${escapeHtml(f.grade || '')}</td></tr>
        <tr><th>日期</th><td>${escapeHtml(rocDate(f.date))}</td><th>輔導方式</th><td>${escapeHtml(f.method)}${f.location ? `（${escapeHtml(f.location)}）` : ''}</td></tr>
        <tr><th>輔導對象</th><td>${escapeHtml(TARGET_LABEL[effectiveTarget(f.target, f.actions)])}</td><th>輔導類別</th><td>${escapeHtml(f.categories.join('、'))}</td></tr>
      </table>
      <section><h2>${escapeHtml(fmt.kpLabel)}</h2><p>${escapeHtml(keyPoints)}</p></section>
      <section><h2>${escapeHtml(fmt.ctLabel)}</h2><p>${escapeHtml(contact)}</p></section>`;
    window.print();
  }

  // ---------- 設定 ----------
  function renderKeyDot() {
    $('#keyDot').classList.toggle('on', !!getApiKey());
    renderPcTip();
    $('#btnSettings').title = getApiKey() ? `已設定金鑰（模型：${getModel() || '自動'}）` : '尚未設定 Gemini API 金鑰';
  }

  function fillModelSelect(models, selected) {
    const sel = $('#modelSelect');
    if (!models.length) {
      sel.innerHTML = '<option value="">（找不到可用模型）</option>';
      return;
    }
    sel.innerHTML = models.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}（${escapeHtml(m.id)}）</option>`).join('');
    sel.value = models.some((m) => m.id === selected) ? selected : models[0].id;
  }

  function setSettingsStatus(msg, type = '') {
    const el = $('#settingsStatus');
    el.textContent = msg;
    el.className = `status-line ${type}`;
  }

  function openSettings(hint) {
    const h = $('#settingsHint');
    h.hidden = !hint;
    h.textContent = hint || '';
    $('#apiKey').value = getApiKey();
    $('#apiKey').type = 'password';
    $('#btnToggleKey').textContent = '顯示';
    $('#rememberKey').checked = isKeyRemembered();
    const cur = getModel();
    if (cur && !$('#modelSelect').querySelector(`option[value="${CSS.escape(cur)}"]`)) {
      $('#modelSelect').innerHTML = `<option value="${escapeHtml(cur)}">${escapeHtml(cur)}</option>`;
    }
    if (cur) $('#modelSelect').value = cur;
    setSettingsStatus(getApiKey() ? `目前已設定金鑰${cur ? `，模型：${cur}` : ''}` : '');
    fillFormatInputs();
    $('#publicMode').checked = isPublicMode();
    $('#statsOn').checked = statsOn();
    $('#rememberKey').disabled = isPublicMode();
    $('#btnSettingsGuide').hidden = !!getApiKey();
    $('#settingsDialog').showModal();
    if (!getApiKey()) $('#apiKey').focus();
  }

  function fillFormatInputs() {
    $('#fmtKpLabel').value = fmt.kpLabel;
    $('#fmtCtLabel').value = fmt.ctLabel;
    $('#fmtKpMax').value = fmt.kpMax || '';
    $('#fmtCtMax').value = fmt.ctMax || '';
  }
  function saveFormatFromInputs() {
    const clean = (v, d) => (String(v || '').trim().slice(0, 12) || d);
    const num = (v) => Math.max(0, Math.min(2000, parseInt(v, 10) || 0));
    fmt = {
      kpLabel: clean($('#fmtKpLabel').value, DEFAULT_FORMAT.kpLabel),
      kpMax: num($('#fmtKpMax').value),
      ctLabel: clean($('#fmtCtLabel').value, DEFAULT_FORMAT.ctLabel),
      ctMax: num($('#fmtCtMax').value),
    };
    if (fmt.kpLabel === fmt.ctLabel) fmt.ctLabel = `${fmt.ctLabel}（二）`;
    store.set('localStorage', KEYS.format, JSON.stringify(fmt));
    applyFormat();
  }
  // 把欄位名稱套到畫面上所有地方
  function applyFormat() {
    $('label[for="keyPoints"]').textContent = fmt.kpLabel;
    $('label[for="contact"]').textContent = fmt.ctLabel;
    updateCounts();
    renderBatchResults();
    if ($('.peek').open) updatePeek();
  }

  function setPublicMode(on) {
    const from = on ? 'localStorage' : 'sessionStorage';
    const to = on ? 'sessionStorage' : 'localStorage';
    DATA_KEYS.forEach((k) => {
      const v = store.get(from, KEYS[k]);
      if (v !== null) store.set(to, KEYS[k], v);
      store.del(from, KEYS[k]);
    });
    if (on) {
      store.set('localStorage', KEYS.publicMode, '1');
      const key = getApiKey();
      if (key) setApiKey(key, false); // 金鑰改成只記在這個分頁
    } else {
      store.del('localStorage', KEYS.publicMode);
    }
    $('#rememberKey').checked = isKeyRemembered();
    $('#rememberKey').disabled = on;
    renderPublicBanner();
  }
  function renderPublicBanner() {
    $('#publicBanner').hidden = !isPublicMode();
  }

  // ---------- 匿名使用統計 ----------
  // 只送「次數、錯誤代碼、裝置類型、來源類型、版本」；不送姓名、輔導內容、金鑰、學校，也沒有可以辨識個人的編號
  const STATS_URL = location.hostname === 'cagoooo.github.io'
    ? 'https://asia-east1-akai-e693f.cloudfunctions.net/recordByokUsage'
    : (window.__crhStatsUrl || ''); // 本機開發不送，自動測試才指定
  function statsOn() { return store.get('localStorage', KEYS.noStats) !== '1'; }
  let pending = { counts: {}, codes: {} };
  let statsTimer = 0;
  function track(name, n = 1) {
    if (!STATS_URL || !statsOn()) return;
    pending.counts[name] = (pending.counts[name] || 0) + n;
    if (!statsTimer) statsTimer = setTimeout(flushStats, 4000);
  }
  function errorCode(e) {
    if (e instanceof ApiError) return e.daily ? '429:DAILY' : `${e.status}${e.reason ? `:${e.reason}` : ''}`;
    if (e instanceof FlowError) return e.kind;
    return e && e.name === 'TypeError' ? 'network' : 'other';
  }
  // 今天失敗 3 次以上、還沒成功過，就算「卡住的老師」（每台每天最多算一次）
  function trackFail(name, e) {
    if (isCancel(e) || !STATS_URL || !statsOn()) return;
    const code = errorCode(e);
    pending.codes[code] = (pending.codes[code] || 0) + 1;
    track(name);
    const day = readDay();
    day.fail += 1;
    if (day.fail >= 3 && !day.ok && !day.stuck) { day.stuck = true; track('stuck'); }
    store.set('localStorage', KEYS.lastOpen, JSON.stringify(day));
  }
  function readDay() {
    const d = readJson(KEYS.lastOpen, {});
    return d.date === todayStr() ? d : { date: todayStr(), fail: 0, ok: false, stuck: false };
  }
  const deviceType = () => (/iPad|Tablet/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || (/Android/i.test(navigator.userAgent) && !/Mobile/i.test(navigator.userAgent)) ? 'tablet'
    : /Mobi|iPhone|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop');
  function sourceType() {
    if (inApp) return inApp;
    let h = '';
    try { h = new URL(document.referrer).hostname; } catch { return 'direct'; }
    if (h === location.hostname) return 'akai';
    if (/threads\.(net|com)$/.test(h)) return 'threads';
    if (/facebook\.com$/.test(h)) return 'facebook';
    if (/instagram\.com$/.test(h)) return 'instagram';
    if (/line\.me$/.test(h)) return 'line';
    if (/(^|\.)google\./.test(h)) return 'google';
    if (/\.edu\.tw$/.test(h)) return 'school';
    return 'other';
  }
  function flushStats() {
    clearTimeout(statsTimer);
    statsTimer = 0;
    const { counts, codes } = pending;
    pending = { counts: {}, codes: {} };
    if (!Object.keys(counts).length || !statsOn()) return;
    if (['genOk', 'batchOk', 'rewriteOk'].some((k) => counts[k])) {
      const day = readDay();
      if (!day.ok) { day.ok = true; store.set('localStorage', KEYS.lastOpen, JSON.stringify(day)); }
    }
    const version = APP_VERSION;
    const body = JSON.stringify({ tool: 'counseling', version, device: deviceType(), source: sourceType(), counts, codes });
    // 回報失敗就算了，不重送、不影響老師使用
    try {
      if (!(navigator.sendBeacon && navigator.sendBeacon(STATS_URL, body))) fetch(STATS_URL, { method: 'POST', body, keepalive: true }).catch(() => {});
    } catch { /* 忽略 */ }
  }
  let scriptErrors = 0;
  // 程式自己壞掉時只回報「錯誤種類＋第幾行」，不回報訊息文字（訊息可能夾帶內容）
  function onScriptError(kind, file, line) {
    scriptErrors += 1;
    if (scriptErrors > 3 || !STATS_URL || !statsOn()) return;
    const type = /^(TypeError|ReferenceError|RangeError|SyntaxError|QuotaExceededError|InvalidStateError|NotAllowedError)$/.test(kind) ? kind : 'Error';
    pending.codes[`js:${type}:${file}:${Number(line) || 0}`] = 1;
    track('jsError');
  }
  function startStats() {
    window.addEventListener('error', (e) => {
      const m = String(e.filename || '').match(/\/(app|sw-register)\.js/);
      if (m) onScriptError(e.error && e.error.name, m[1], e.lineno); // 擴充功能或 App 注入的腳本不算
    });
    window.addEventListener('unhandledrejection', (e) => {
      const m = String((e.reason && e.reason.stack) || '').match(/\/(app|sw-register)\.js[^:]*:(\d+)/);
      if (m) onScriptError(e.reason.name, m[1], m[2]);
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushStats(); });
    if (!STATS_URL || !statsOn()) return;
    const seen = readJson(KEYS.lastOpen, null);
    if (!seen) track('firstOpen');
    if (!seen || seen.date !== todayStr()) {
      track('dayOpen');
      store.set('localStorage', KEYS.lastOpen, JSON.stringify(readDay()));
    }
    track('open');
  }

  // ---------- App 內建瀏覽器（Threads、LINE、臉書…） ----------
  // 內建瀏覽器和平常的瀏覽器各存各的，紀錄會「找不到」；本站不需登入，所以只提醒、不自動跳走
  const IN_APP = [['threads', /Barcelona/i], ['instagram', /Instagram/i], ['facebook', /FBAN|FBAV|FB_IAB|Messenger/i], ['line', /\bLine\//i], ['other', /MicroMessenger|KAKAOTALK/i]];
  const inApp = (IN_APP.find(([, rx]) => rx.test(navigator.userAgent)) || [''])[0];
  function renderInApp() {
    let closed = false;
    try { closed = sessionStorage.getItem('crh.inAppClosed') === '1'; } catch { /* 忽略 */ }
    const box = $('#inAppBanner');
    box.hidden = !inApp || closed;
    if (box.hidden) return;
    const n = loadHistory().length;
    $('#inAppData').textContent = n ? `這裡已經存了 ${n} 筆紀錄，換過去之前請先到紀錄本「備份成檔案」，再到新的瀏覽器還原。` : '';
    const url = location.origin + location.pathname;
    const open = $('#inAppOpen');
    if (inApp === 'line') open.href = `${url}?openExternalBrowser=1`;
    else if (/Android/i.test(navigator.userAgent)) open.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
    else open.hidden = true; // iPhone 沒有可靠的方法直接叫出 Safari，只給步驟
    $('#inAppCopy').onclick = async () => toast((await copyText(url)) ? '已複製網址，貼到 Chrome 或 Safari 開啟 ✓' : '複製失敗，請改用右上角「⋯」選單', '', 4500);
    $('#inAppClose').onclick = () => { box.hidden = true; try { sessionStorage.setItem('crh.inAppClosed', '1'); } catch { /* 忽略 */ } renderPcTip(); };
  }

  // ---------- 手機：把網址傳到電腦 ----------
  // 只傳網址；網址不加任何參數，老師收到的是乾淨、認得出來的連結
  const isPhone = () => deviceType() === 'mobile';
  function renderPcTip() {
    // 內建瀏覽器提醒已經有「傳到電腦」鈕，不重複顯示；設定好金鑰代表要在手機上用，也不再提醒
    $('#pcTip').hidden = !isPhone() || !!getApiKey() || !$('#inAppBanner').hidden || store.get('localStorage', KEYS.pcTipClosed) === '1';
    syncStickyHeights();
  }
  function setupSend() {
    const url = 'https://cagoooo.github.io/counseling/';
    const title = '輔導紀錄小幫手';
    const text = `${title}（在電腦上打開）\n${url}`;
    document.body.classList.toggle('is-phone', isPhone());
    $$('[data-send]').forEach((el) => {
      const how = el.dataset.send;
      if (how === 'line') el.href = `https://line.me/R/share?text=${encodeURIComponent(text)}`;
      if (how === 'mail') el.href = `mailto:?subject=${encodeURIComponent(`${title}（在電腦上打開）`)}&body=${encodeURIComponent(url)}`;
      if (how === 'share') el.hidden = !navigator.share;
      el.addEventListener('click', async () => {
        track('sendPc');
        if (how === 'copy') toast((await copyText(url)) ? '已複製網址，貼到信件或聊天室傳給自己 ✓' : '複製失敗，請在電腦輸入 cagoooo.github.io/counseling', '', 4500);
        if (how === 'share') { try { await navigator.share({ title, url }); } catch { /* 老師取消分享 */ } }
      });
    });
    $$('[data-open-send]').forEach((el) => el.addEventListener('click', () => $('#sendDialog').showModal()));
    $('#pcTipClose').addEventListener('click', () => { store.set('localStorage', KEYS.pcTipClosed, '1'); renderPcTip(); });
    $('#btnWelcomeDemo').addEventListener('click', () => { $('#welcomeDialog').close(); switchView('single'); showDemo(); });
    $('#btnWelcomeHelp').addEventListener('click', () => {
      $('#welcomeDialog').close();
      openKeyGuide();
    });
  }

  // ---------- 新手上路 ----------
  // 第一次來：手機看一個畫面的精簡版，電腦看完整使用說明
  function openFirstVisit() {
    if (!isPhone()) { openHelp(); return; }
    store.set('localStorage', KEYS.onboarded, '1');
    $('#welcomeDialog').showModal();
  }
  function openHelp() {
    store.set('localStorage', KEYS.onboarded, '1'); // 看過一次就不再自動跳出
    $('#helpDialog').showModal();
  }

  async function loadModelsInto(key) {
    setSettingsStatus('正在向 Google 確認金鑰與可用模型…');
    const models = await fetchModels(key);
    fillModelSelect(models, getModel());
    return models;
  }

  // ---------- 金鑰：貼上時先檢查格式 ----------
  // Google 2026-05-28 起新發的金鑰是「AQ.」開頭，舊的是「AIza」開頭（共 39 字），兩種都能用
  function readKey(raw) {
    const text = String(raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    const bad = (error) => ({ key: '', error });
    if (!text) return bad('還沒有貼上金鑰');
    const solid = /^[\w.\-\s]+$/.test(text) ? text.replace(/\s+/g, '') : text; // 換行或空格切斷的接回來
    const hit = solid.match(/AIza[\w-]{35}|AQ\.[\w.-]{30,}/); // 連同引號或其他文字一起貼進來也找得到
    if (hit && !/\.{3}/.test(hit[0])) return { key: hit[0], error: '' };
    if (/…|\.{3}|\*{3}|•{2}/.test(text)) return bad('這是縮短顯示的金鑰，中間被省略了。請按金鑰旁邊的「複製圖示」，不要用選取文字的方式。');
    if (/^AIza|^AQ\./.test(solid)) return bad(`金鑰少了一段（現在只有 ${solid.length} 個字），請重新按「複製圖示」再貼一次。`);
    if (/^https?:|:\/\/|google\.com/i.test(text)) return bad('貼到的是網址，不是金鑰。請回到申請頁，按金鑰旁邊的「複製圖示」。');
    if (/@/.test(text)) return bad('貼到的是信箱，不是金鑰。');
    if (/^(sk-|gsk_|xai-)/.test(solid)) return bad('這是其他 AI 服務的金鑰，這裡要用 Google 的 Gemini 金鑰。');
    if (/^(gen-lang-client|projects\/|\d+$)/.test(solid)) return bad('這是專案編號，不是金鑰。請按金鑰旁邊的「複製圖示」。');
    if (!/^[\w.-]{20,}$/.test(solid)) return bad('貼到的內容不像金鑰。金鑰是 AQ. 或 AIza 開頭的一長串英數字。');
    return { key: solid, error: '' }; // 沒看過的格式：交給 Google 判斷，以後換格式也不會擋到
  }
  // 向 Google 確認後才存；失敗會丟出錯誤，原本的金鑰不變
  async function verifyAndSaveKey(key, remember) {
    const models = await fetchModels(key);
    if (!models.length) throw new FlowError('nomodel', NO_MODEL_TEXT);
    if (key !== getApiKey()) store.del('localStorage', KEYS.badModels); // 換金鑰就重新計算
    setApiKey(key, remember);
    track('keyOk');
    return models;
  }

  function setKeyStatus(msg, type = '') {
    const el = $('#keyStatus');
    el.textContent = msg;
    el.className = `status-line ${type}`;
  }
  function openKeyGuide(hint) {
    $('#keyHint').hidden = !hint;
    $('#keyHint').textContent = hint || '';
    $('#keyInApp').hidden = !inApp;
    $('#keyInput').value = '';
    $('#keyRemember').checked = !isPublicMode() && isKeyRemembered();
    $('#keyRemember').disabled = isPublicMode();
    $('#keyStep1').classList.remove('done');
    setKeyStatus('');
    track('keyGuide');
    $('#keyDialog').showModal();
  }
  let keyBusy = false;
  async function submitKeyGuide() {
    if (keyBusy) return;
    const { key, error } = readKey($('#keyInput').value);
    if (error) {
      setKeyStatus(error, 'err');
      if ($('#keyInput').value.trim()) track('keyFormat');
      return;
    }
    if (!requireOnline()) return;
    keyBusy = true;
    $('#btnKeySave').disabled = true;
    setKeyStatus('正在向 Google 確認金鑰…');
    try {
      const models = await verifyAndSaveKey(key, $('#keyRemember').checked);
      if (!models.some((m) => m.id === getModel())) setModel(models[0].id);
      fillModelSelect(models, getModel());
      renderKeyDot();
      $('#keyInput').value = '';
      setKeyStatus('✓ 金鑰可以用，設定完成', 'ok');
      toast('設定完成 ✓ 現在可以按「✨ AI 整理成輔導紀錄」了', '', 4500);
      setTimeout(() => $('#keyDialog').close(), 900);
    } catch (e) {
      setKeyStatus(friendlyError(e), 'err');
      trackFail('keyFail', e);
    } finally {
      keyBusy = false;
      $('#btnKeySave').disabled = false;
    }
  }
  function setupKeyGuide() {
    $('#btnKeyPage').addEventListener('click', () => { $('#keyStep1').classList.add('done'); track('keyPage'); });
    $('#btnKeyPaste').addEventListener('click', async () => {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { /* 瀏覽器不允許讀剪貼簿 */ }
      if (!text.trim()) {
        setKeyStatus(isPhone() ? '讀不到剪貼簿，請長按下面的欄位，選「貼上」。' : '讀不到剪貼簿，請點下面的欄位，按 Ctrl＋V 貼上。', 'err');
        $('#keyInput').focus();
        return;
      }
      $('#keyInput').value = text.trim().slice(0, 300);
      submitKeyGuide();
    });
    $('#keyInput').addEventListener('paste', () => setTimeout(submitKeyGuide)); // 貼上就自動檢查
    $('#keyInput').addEventListener('input', () => setKeyStatus(''));
    $('#keyForm').addEventListener('submit', (e) => { e.preventDefault(); submitKeyGuide(); });
    $('#btnSettingsGuide').addEventListener('click', () => { $('#settingsDialog').close(); openKeyGuide(); });
  }

  async function saveSettings() {
    const { key, error } = readKey($('#apiKey').value);
    if (error) {
      setSettingsStatus(error, 'err');
      if ($('#apiKey').value.trim()) track('keyFormat');
      return;
    }
    const btn = $('#btnSaveKey');
    btn.disabled = true;
    try {
      setSettingsStatus('正在向 Google 確認金鑰與可用模型…');
      const chosen = $('#modelSelect').value || getModel(); // 老師剛在選單選的優先
      const models = await verifyAndSaveKey(key, $('#rememberKey').checked);
      $('#apiKey').value = key;
      fillModelSelect(models, chosen);
      setModel($('#modelSelect').value);
      renderKeyDot();
      setSettingsStatus(`✓ 金鑰可用，已儲存（模型：${getModel()}）`, 'ok');
      toast('AI 設定完成 ✓');
      setTimeout(() => $('#settingsDialog').close(), 700);
    } catch (e) {
      setSettingsStatus(friendlyError(e), 'err');
      trackFail('keyFail', e);
    } finally {
      btn.disabled = false;
    }
  }

  async function refetchModels() {
    const key = $('#apiKey').value.trim() || getApiKey();
    if (!key) { setSettingsStatus('請先貼上金鑰', 'err'); return; }
    try {
      const models = await loadModelsInto(key);
      setSettingsStatus(`找到 ${models.length} 個可用模型，已依推薦順序排列。`, 'ok');
    } catch (e) {
      setSettingsStatus(friendlyError(e), 'err');
    }
  }

  // ---------- 語音輸入 ----------
  function setupSpeech() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const mics = $$('.mic');
    if (!SR) {
      mics.forEach((m) => { m.hidden = true; });
      return;
    }
    let rec = null;
    let activeBtn = null;
    stopSpeech = (onlyTarget) => {
      if (!rec) return;
      if (onlyTarget && activeBtn && `#${activeBtn.dataset.target}` !== onlyTarget) return;
      rec.stop();
    };
    mics.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (rec && activeBtn === btn) { stopSpeech(); return; }
        stopSpeech();
        const ta = $(`#${btn.dataset.target}`);
        const seatAtStart = btn.dataset.target === 'bNote' ? batch.active : null;
        let base = ta.value;
        let lastInterim = '';
        const current = new SR();
        current.lang = 'zh-TW';
        current.continuous = true;
        current.interimResults = true;
        rec = current;
        activeBtn = btn;
        btn.classList.add('recording');
        btn.textContent = '⏹ 停止';
        current.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const r = ev.results[i];
            if (r.isFinal) base += r[0].transcript;
            else interim += r[0].transcript;
          }
          lastInterim = interim;
          if (seatAtStart !== null && batch.active !== seatAtStart) return;
          ta.value = base + interim;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        };
        current.onerror = (ev) => {
          if (ev.error === 'not-allowed') toast('瀏覽器沒有麥克風權限', 'error');
        };
        current.onend = () => {
          btn.classList.remove('recording');
          btn.textContent = '🎤 語音輸入';
          // 停止時保留最後還沒定案的辨識文字，避免最後半句蒸發
          if (lastInterim) { base += lastInterim; lastInterim = ''; }
          if (seatAtStart !== null && batch.active !== seatAtStart) {
            if (batch.seats[seatAtStart]) { batch.seats[seatAtStart].note = base; saveBatchSoon(); }
          } else {
            ta.value = base;
            ta.dispatchEvent(new Event('input', { bubbles: true }));
          }
          if (rec === current) { rec = null; activeBtn = null; }
        };
        try { current.start(); } catch { toast('無法啟動語音輸入', 'error'); }
      });
    });
  }

  // ---------- 模式切換 ----------
  function switchView(view) {
    const isBatch = view === 'batch';
    $('#viewSingle').hidden = isBatch;
    $('#viewBatch').hidden = !isBatch;
    $('#tabSingle').setAttribute('aria-selected', String(!isBatch));
    $('#tabBatch').setAttribute('aria-selected', String(isBatch));
    store.set('localStorage', KEYS.view, view);
    syncStickyHeights();
    renderStepperSoon();
  }

  // ---------- 綁定 ----------
  function applyTemplate(i) {
    const t = TEMPLATES[i];
    const hasText = ['#event', '#handling', '#response'].some((s) => $(s).value.trim()) || selectedDetails().length;
    if (hasText && !confirm(`要用「${t.label}」範例取代目前填寫的內容嗎？`)) return;
    $('#event').value = t.event;
    $('#handling').value = t.handling;
    $('#response').value = t.response;
    $$('#categories input').forEach((c) => { c.checked = t.cats.includes(c.value); });
    setChips('#singleTagLib', 'tag', t.details);
    setChips('#singleActions', 'action', t.actions);
    refreshSingleTagState();
    saveDraftSoon();
    updatePeek();
    goStep(5);
  }

  function clearAll() {
    if (!confirm('確定清空所有填寫內容與結果？（紀錄本不受影響）')) return;
    fillForm({ date: todayStr() });
    outNames = [];
    recordId = '';
    $('#keyPoints').value = '';
    $('#contact').value = '';
    undoStack = null;
    $('#btnUndo').disabled = true;
    updateCounts();
    setStatus('');
    saveDraft();
    updatePeek();
  }

  function bind() {
    const single = $('#viewSingle');
    single.addEventListener('input', () => { saveDraftSoon(); if ($('.peek').open) updatePeek(); });
    single.addEventListener('change', () => { saveDraftSoon(); if ($('.peek').open) updatePeek(); });
    ['#keyPoints', '#contact'].forEach((s) => $(s).addEventListener('input', updateCounts));
    $('.peek').addEventListener('toggle', updatePeek);

    // 個別輔導：標籤
    $('#singleTagLib').addEventListener('click', (e) => {
      const b = e.target.closest('.chip-btn');
      if (!b) return;
      if (toggleChip(b)) {
        const cat = DETAIL_TO_CAT[b.dataset.tag];
        const box = $(`#categories input[value="${cat}"]`);
        if (box) box.checked = true;
      }
      refreshSingleTagState();
      saveDraftSoon();
      if ($('.peek').open) updatePeek();
    });
    $('#singleActions').addEventListener('click', (e) => {
      const b = e.target.closest('.chip-btn');
      if (!b) return;
      const on = toggleChip(b);
      if (on && b.dataset.action === '聯絡家長' && $('input[name=target]:checked').value === 'student') {
        $('input[name=target][value=both]').checked = true;
        toast('已勾「聯絡家長」，輔導對象自動改成「學生＋家長」');
      }
      saveDraftSoon();
      if ($('.peek').open) updatePeek();
    });

    $('#templates').addEventListener('click', (e) => {
      const b = e.target.closest('.tpl');
      if (b) applyTemplate(Number(b.dataset.index));
    });

    $('#btnGenerate').addEventListener('click', generate);
    $('#btnRegenerate').addEventListener('click', generate);
    $$('[data-rewrite]').forEach((b) => b.addEventListener('click', () => rewrite(b.dataset.rewrite)));
    $('#btnUndo').addEventListener('click', undo);
    $('#qcList').addEventListener('click', (e) => {
      const s = e.target.closest('[data-shorten]');
      if (s) { rewrite('shorten', { field: s.dataset.shorten }); return; }
      const b = e.target.closest('[data-qc]');
      const it = b && ($('#qcPanel')._issues || [])[Number(b.dataset.qc)];
      if (!it) return;
      const ta = $(`#${it.key}`);
      const i = ta.value.indexOf(it.word);
      if (i < 0) return;
      ta.focus();
      ta.setSelectionRange(i, i + it.word.length);
    });
    $('#btnCopyPrompt').addEventListener('click', copyPrompt);
    $('#btnDemo').addEventListener('click', showDemo);
    $('#btnDemoKey').addEventListener('click', () => openKeyGuide());
    $('#btnHelpDemo').addEventListener('click', () => { $('#helpDialog').close(); switchView('single'); showDemo(); });
    $('#btnBatchStop').addEventListener('click', () => {
      batchStop = true;
      if (batchCtl) batchCtl.abort();
      $('#btnBatchStop').hidden = true;
      setBatchProgress(0, 0, '已停止');
    });

    // 逐步引導
    $$('#stepper button').forEach((b) => b.addEventListener('click', () => goStep(Number(b.dataset.step))));
    $$('.next-step[data-next]').forEach((b) => b.addEventListener('click', () => goStep(Number(b.dataset.next), { focus: true })));
    $('#grade').addEventListener('change', () => guideTo(fieldOf('#otherNames')));
    $$('input[name=target]').forEach((r) => r.addEventListener('change', () => { touchedSteps.add(2); guideTo(fieldOf('#method')); }));
    $('#method').addEventListener('change', () => { touchedSteps.add(2); guideTo(fieldOf('#location')); });
    $('#location').addEventListener('change', () => { touchedSteps.add(2); goStep(3); });
    $$('input[name=length]').forEach((r) => r.addEventListener('change', () => { touchedSteps.add(5); guideTo($('input[name=tone]').closest('.opt-row')); }));
    $$('input[name=nameMode]').forEach((r) => r.addEventListener('change', () => { touchedSteps.add(5); applyNameModeToOutput(); }));
    $$('input[name=tone]').forEach((r) => r.addEventListener('change', () => {
      touchedSteps.add(5);
      guideTo($('#viewSingle .actions'), { highlight: false });
      flash($('#btnGenerate'), 'pulse-cta');
    }));
    $('#viewSingle').addEventListener('input', renderStepperSoon);
    $('#viewSingle').addEventListener('change', renderStepperSoon);
    $('#viewSingle').addEventListener('click', renderStepperSoon);
    window.addEventListener('scroll', renderStepperSoon, { passive: true });
    window.addEventListener('resize', () => { syncStickyHeights(); renderStepperSoon(); });
    $('#btnSeatDone').addEventListener('click', () => guideTo($('.seat-card'), { block: 'start' }));
    $('#btnParse').addEventListener('click', parsePasted);
    $('#btnClear').addEventListener('click', clearAll);
    $('#btnSave').addEventListener('click', saveRecord);
    $('#btnPrint').addEventListener('click', printRecord);

    $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const v = $(`#${b.dataset.copy}`).value.trim();
      if (!v) { toast('內容是空的', 'error'); return; }
      toast((await copyText(v)) ? '已複製 ✓' : '複製失敗', '');
    }));
    $('#btnCopyAll').addEventListener('click', async () => {
      const kp = $('#keyPoints').value.trim();
      const ct = $('#contact').value.trim();
      if (!kp && !ct) { toast('內容是空的', 'error'); return; }
      toast((await copyText(`${fmt.kpLabel}：${kp}\n\n${fmt.ctLabel}：${ct}`)) ? '已複製全部 ✓' : '複製失敗');
    });

    // 模式切換
    $$('.mode-tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));

    // 批次補登
    $('#seatGrid').addEventListener('click', onSeatClick);
    $('#btnRemoveSeat').addEventListener('click', removeActiveSeat);
    $('#batchTagLib').addEventListener('click', (e) => {
      const b = e.target.closest('.chip-btn');
      const s = batch.seats[batch.active];
      if (!b || !s) return;
      const on = toggleChip(b);
      s.details = on ? [...s.details, b.dataset.tag] : s.details.filter((d) => d !== b.dataset.tag);
      renderReportNotice($('#bReportNotice'), s.details);
      saveBatchSoon();
    });
    $('#batchActions').addEventListener('click', (e) => {
      const b = e.target.closest('.chip-btn');
      const s = batch.seats[batch.active];
      if (!b || !s) return;
      const on = toggleChip(b);
      s.actions = on ? [...s.actions, b.dataset.action] : s.actions.filter((a) => a !== b.dataset.action);
      saveBatchSoon();
    });
    $('#bNote').addEventListener('input', () => {
      const s = batch.seats[batch.active];
      if (s) { s.note = $('#bNote').value; saveBatchSoon(); }
    });
    ['#bDate', '#bGrade', '#bTarget', '#bMethod'].forEach((s) => $(s).addEventListener('change', readBatchCommon));
    $$('input[name=bLength], input[name=bTone], input[name=bNameMode]').forEach((r) => r.addEventListener('change', readBatchCommon));
    $('#btnBatchGenerate').addEventListener('click', batchGenerate);
    $('#btnBatchCopyPrompt').addEventListener('click', batchCopyPrompt);
    $('#btnBatchParse').addEventListener('click', batchParse);
    $('#btnBatchSaveAll').addEventListener('click', batchSaveAll);
    $('#btnBatchReset').addEventListener('click', batchReset);
    $('#batchResultList').addEventListener('click', onBatchResultClick);
    $('#batchResultList').addEventListener('input', (e) => {
      const ta = e.target.closest('textarea[data-field]');
      if (!ta) return;
      const k = ta.closest('.batch-card').dataset.seat;
      if (batch.results[k]) { batch.results[k][ta.dataset.field] = ta.value; saveBatchSoon(); }
      const slot = ta.closest('.batch-card').querySelector('.qc-slot');
      if (slot) slot.innerHTML = batchQcHtml(k);
      const cnt = ta.closest('.batch-card').querySelector(`[data-count="${ta.dataset.field}"]`);
      if (cnt) {
        const c = countText(ta.value, ta.dataset.field);
        cnt.textContent = c.label;
        cnt.classList.toggle('over', c.over);
      }
    });

    // 設定
    $('#btnSettings').addEventListener('click', () => openSettings());
    $('#btnSaveKey').addEventListener('click', saveSettings);
    $('#btnFetchModels').addEventListener('click', refetchModels);
    $('#modelSelect').addEventListener('change', () => {
      if (getApiKey()) {
        setModel($('#modelSelect').value);
        renderKeyDot();
        setSettingsStatus(`已改用模型：${getModel()}`, 'ok');
      }
    });
    $('#btnToggleKey').addEventListener('click', () => {
      const show = $('#apiKey').type === 'password';
      $('#apiKey').type = show ? 'text' : 'password';
      $('#btnToggleKey').textContent = show ? '隱藏' : '顯示';
    });
    $('#btnClearKey').addEventListener('click', () => {
      setApiKey('');
      setModel('');
      forgetModels();
      $('#apiKey').value = '';
      $('#modelSelect').innerHTML = '<option value="">（儲存金鑰後自動抓取）</option>';
      renderKeyDot();
      setSettingsStatus('已清除金鑰', 'ok');
    });
    $('#settingsForm').addEventListener('submit', (e) => { e.preventDefault(); saveSettings(); });

    // 紀錄本
    $('#btnHistory').addEventListener('click', () => {
      clearHistoryUndo();
      $('#historySearch').value = '';
      switchHistTab('list');
      renderHistory();
      renderBackupHint();
      $('#historyDialog').showModal();
    });
    $('#historyDialog').addEventListener('close', clearHistoryUndo);
    $('#btnHistoryUndo').addEventListener('click', restoreDeletedRecord);
    $('#btnCopyTimeline').addEventListener('click', copyTimeline);
    $('#btnBackup').addEventListener('click', exportBackup);
    ['#historySearch', '#historyStudent', '#historyFrom', '#historyTo'].forEach((sel) => {
      $(sel).addEventListener(sel === '#historySearch' ? 'input' : 'change', renderHistory);
    });
    $('#btnClearFilter').addEventListener('click', () => {
      ['#historySearch', '#historyStudent', '#historyFrom', '#historyTo'].forEach((sel) => { $(sel).value = ''; });
      renderHistory();
    });
    $('#btnPrintHistory').addEventListener('click', printHistory);
    $$('.hist-tab').forEach((t) => t.addEventListener('click', () => switchHistTab(t.dataset.pane)));
    $('#statsPeriod').addEventListener('change', renderStats);
    $('#btnCopyStats').addEventListener('click', () => {
      if (!lastStats || !lastStats.n) return;
      copyText(statsText(lastStats)).then((ok) => toast(ok ? '已複製統計摘要（不含學生姓名）' : '複製失敗', ok ? '' : 'error'));
    });
    // 點統計裡的學生 → 回到紀錄列表，只看這位學生在這段期間的紀錄
    $('#statsBody').addEventListener('click', (e) => {
      const b = e.target.closest('[data-student]');
      if (!b || !lastStats) return;
      renderStudentOptions();
      $('#historySearch').value = '';
      $('#historyStudent').value = b.dataset.student;
      $('#historyFrom').value = lastStats.from;
      $('#historyTo').value = lastStats.to;
      switchHistTab('list');
      renderHistory();
    });

    // 網路狀態與離開防呆（批次產生中，或公用電腦模式有未備份紀錄時提醒）
    const hasUnsavedExitRisk = () => {
      if (batchBusy) return true;
      if (!isPublicMode()) return false;
      return unbackedCount() > 0 || Object.values(batch.results).some((r) => r.keyPoints || r.contact);
    };
    window.addEventListener('beforeunload', (e) => {
      if (!hasUnsavedExitRisk()) return;
      e.preventDefault();
      e.returnValue = '';
    });
    window.addEventListener('offline', () => {
      renderOnline();
      toast('網路中斷了：AI 暫時不能產生，草稿會自動保存', 'error', 5000);
    });
    window.addEventListener('online', () => {
      renderOnline();
      toast('網路恢復了，可以繼續產生紀錄 ✓');
    });

    // 追蹤輔導
    $('#studentName').addEventListener('input', () => refreshFollowup());
    $('#followupOn').addEventListener('change', () => {
      $('#followupSelect').disabled = !$('#followupOn').checked;
      saveDraftSoon();
      if ($('.peek').open) updatePeek();
    });

    // 學校格式
    ['#fmtKpLabel', '#fmtCtLabel', '#fmtKpMax', '#fmtCtMax'].forEach((sel) => {
      $(sel).addEventListener('change', saveFormatFromInputs);
      $(sel).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveFormatFromInputs(); } });
    });
    $('#btnFmtReset').addEventListener('click', () => {
      fmt = { ...DEFAULT_FORMAT };
      store.del('localStorage', KEYS.format);
      fillFormatInputs();
      applyFormat();
      toast('已恢復預設格式');
    });

    // 公用電腦模式
    $('#publicMode').addEventListener('change', (e) => {
      const on = e.target.checked;
      const msg = on
        ? '開啟公用電腦模式後，草稿、批次、紀錄本與名冊只會保留在「這個分頁」，關閉分頁就會清除，金鑰也不會記住。\n\n建議先到紀錄本「備份成檔案」。確定開啟？'
        : '關閉公用電腦模式後，資料會改存在這台電腦的瀏覽器裡（關閉分頁也會保留）。確定關閉？';
      if (!confirm(msg)) { e.target.checked = !on; return; }
      setPublicMode(on);
      toast(on ? '已開啟公用電腦模式 🔒' : '已關閉公用電腦模式');
    });
    $('#btnPublicOff').addEventListener('click', () => {
      if (!confirm('關閉公用電腦模式後，資料會改存在這台電腦的瀏覽器裡。確定關閉？')) return;
      setPublicMode(false);
      toast('已關閉公用電腦模式');
    });

    setupSend();
    setupKeyGuide();

    // 取消產生、匿名統計開關
    $('#btnCancelAi').addEventListener('click', () => { if (cancelCtl) cancelCtl.abort(); });
    $('#statsOn').addEventListener('change', (e) => {
      if (e.target.checked) store.del('localStorage', KEYS.noStats);
      else { store.set('localStorage', KEYS.noStats, '1'); pending = { counts: {}, codes: {} }; }
      toast(e.target.checked ? '已開啟匿名統計，謝謝你幫忙改良 🙏' : '已關閉匿名統計，不會再送出任何次數');
    });

    // 新手上路
    $('#btnHelp').addEventListener('click', openHelp);
    $$('.footer-link[data-footer]').forEach((b) => b.addEventListener('click', () => $(`#${b.dataset.footer}`).click()));
    $('#btnHelpKey').addEventListener('click', () => { $('#helpDialog').close(); openKeyGuide(); });
    $('#btnRestore').addEventListener('click', () => $('#restoreFile').click());
    $('#restoreFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importBackup(f);
      e.target.value = '';
    });

    // 班級名冊
    $$('.btn-roster').forEach((b) => b.addEventListener('click', openRoster));
    $('#rosterText').addEventListener('input', previewRoster);
    $('#btnSaveRoster').addEventListener('click', saveRosterFromDialog);
    $('#btnClearRoster').addEventListener('click', () => {
      if (!$('#rosterText').value.trim() || confirm('確定清空名冊？')) { $('#rosterText').value = ''; previewRoster(); }
    });
    $('#btnNextEntry').addEventListener('click', gotoNextEntry);
    $('#historySearch').addEventListener('input', renderHistory);
    $('#historyList').addEventListener('click', onHistoryClick);
    $('#btnExportCsv').addEventListener('click', exportCsv);
    $('#btnClearHistory').addEventListener('click', () => {
      if (!loadHistory().length) return;
      if (!confirm('確定清除紀錄本裡的所有紀錄？這個動作無法復原，建議先匯出。')) return;
      if (!saveHistory([])) return;
      renderHistory();
      renderHistoryCount();
    });

    // 對話框：關閉按鈕與點背景關閉
    $$('dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target === d || e.target.closest('[data-close]')) d.close();
      });
    });
  }

  // ---------- 草稿日期過期 → 自動改成今天（可一鍵改回） ----------
  const rocShort = (iso) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    return y ? `${y - 1911}/${m}/${d}` : iso;
  };
  function refreshStaleDate(inputSel, noteSel, onChange) {
    const el = $(inputSel);
    const note = $(noteSel);
    const old = el.value;
    const today = todayStr();
    el.addEventListener('change', () => { note.hidden = true; });
    if (!old || old >= today) return;
    el.value = today;
    onChange();
    note.hidden = false;
    note.innerHTML = `📅 草稿日期已自動改成今天　<button type="button" class="link-btn">改回 ${escapeHtml(rocShort(old))}</button>`;
    note.querySelector('button').addEventListener('click', () => {
      el.value = old;
      note.hidden = true;
      onChange();
    });
  }

  // ---------- 啟動 ----------
  renderStatic();
  startStats();
  renderPublicBanner();
  renderInApp();
  renderOnline();
  if (!loadDraft()) fillForm({ date: todayStr() });
  if (!$('#date').value) $('#date').value = todayStr();
  updateCounts();
  renderKeyDot();
  renderHistoryCount();
  renderRosterList();
  fillBatchCommon();
  refreshStaleDate('#date', '#dateNote', () => saveDraftSoon());
  refreshStaleDate('#bDate', '#bDateNote', () => readBatchCommon());
  renderSeatGrid();
  renderSeatEditor();
  renderBatchResults();
  setupSpeech();
  bind();
  applyFormat();
  syncStickyHeights();
  switchView(store.get('localStorage', KEYS.view) === 'batch' ? 'batch' : 'single');
  // 第一次來的老師自動顯示使用說明
  if (!store.get('localStorage', KEYS.onboarded) && !/[?&]swdemo=1/.test(location.search)) {
    setTimeout(() => { if (!document.querySelector('dialog[open]')) openFirstVisit(); }, 500);
  }
})();
