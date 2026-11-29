// ПИЛОТ QR: раздел «Оборудование», карточка прибора по ссылке #d/НОМЕР, заявка в WhatsApp,
// журнал: общий в Supabase (если задан SUPABASE_URL/KEY в equipment.js), без сети — очередь на телефоне.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EQ = window.EQUIPMENT || [];
  const byId = {}; EQ.forEach(d => { byId[d.id.toUpperCase()] = d; });
  const norm = s => String(s || "").trim().toUpperCase().replace(/\s+/g, "");
  const fmt = t => { const d = new Date(t); const p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };
  const ls = { get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const raz = n => n + (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? " раза" : " раз");
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---- Supabase (REST, без библиотек) ----
  const SB_URL = String(window.SUPABASE_URL || "").replace(/\/+$/, "");
  const SB_KEY = String(window.SUPABASE_KEY || "");
  const SB = !!(SB_URL && SB_KEY);
  function sbHeaders(extra) {
    const h = { apikey: SB_KEY, "Content-Type": "application/json" };
    if (!SB_KEY.startsWith("sb_")) h.Authorization = "Bearer " + SB_KEY; // старый anon-ключ (JWT)
    return Object.assign(h, extra || {});
  }
  async function sbGet(path) {
    const r = await fetch(SB_URL + "/rest/v1/" + path, { headers: sbHeaders(), cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status); return r.json();
  }
  async function sbPost(table, rows, extraQuery) {
    const r = await fetch(SB_URL + "/rest/v1/" + table + (extraQuery || ""), { method: "POST",
      headers: sbHeaders({ Prefer: "return=minimal,resolution=ignore-duplicates" }), body: JSON.stringify(rows) });
    if (!r.ok) throw new Error("HTTP " + r.status);
  }

  // ---- очередь: записи, ещё не отправленные на сервер ----
  // Без Supabase очередь и есть журнал (хранится только на этом телефоне).
  const QKEY = "kipia-queue";
  const queue = () => ls.get(QKEY, []);
  // перенос старых записей пилота (kipia-log-<id>) в очередь
  (function migrate() {
    try {
      const q = queue(); let moved = false;
      Object.keys(localStorage).filter(k => k.startsWith("kipia-log-")).forEach(k => {
        const id = k.slice(10); ls.get(k, []).forEach(e => q.push({ client_id: uid(), device_id: id, kind: e.kind, text: e.text || "", who: e.who || "", t: e.t }));
        localStorage.removeItem(k); moved = true;
      });
      if (moved) ls.set(QKEY, q);
    } catch (e) {}
  })();
  let flushing = false;
  async function flush() {
    setStatus(statusState);
    if (!SB || flushing || !navigator.onLine) return;
    const q = queue(); if (!q.length) return;
    flushing = true;
    try {
      await sbPost("kip_log", q.map(e => ({ client_id: e.client_id, device_id: e.device_id, kind: e.kind, text: e.text, who: e.who, created_at: new Date(e.t).toISOString() })), "?on_conflict=client_id");
      const sent = new Set(q.map(e => e.client_id));
      ls.set(QKEY, queue().filter(e => !sent.has(e.client_id)));
      setStatus("ok");
    } catch (e) { setStatus("err"); }
    flushing = false;
    if (current) drawLog(current);
  }
  addEventListener("online", flush);
  addEventListener("offline", () => setStatus(statusState));

  // открытия карточек — тоже копим и отправляем пачкой
  const VKEY = "kipia-views";
  async function flushViews() {
    if (!SB || !navigator.onLine) return;
    const v = ls.get(VKEY, []); if (!v.length) return;
    try { await sbPost("kip_view", v); ls.set(VKEY, ls.get(VKEY, []).slice(v.length)); } catch (e) {}
  }
  function trackView(id) {
    if (!SB) return;
    const v = ls.get(VKEY, []); v.push({ device_id: id, created_at: new Date().toISOString() }); ls.set(VKEY, v.slice(-500));
    flushViews();
  }
  addEventListener("online", flushViews);

  let statusState = "";
  function setStatus(s) { statusState = s; const el = $("sbStatus"); if (el) el.innerHTML = statusText(); }
  function statusText() {
    if (!SB) return 'Журнал хранится только на этом телефоне. Общий журнал включается в <code>equipment.js</code> (Supabase).';
    const n = queue().length;
    if (!navigator.onLine) return "Нет интернета. " + (n ? "Не отправлено записей: " + n + ". Уйдут сами, когда появится сеть." : "");
    if (statusState === "err") return "Сервер недоступен. " + (n ? "Не отправлено: " + n + ". Повторим автоматически." : "");
    return "Общий журнал: записи видят все сотрудники." + (n ? " Отправляется: " + n + "…" : "");
  }

  // ---- список оборудования + сводка ----
  function renderList() {
    const g = $("obrGrid"); if (!g) return;
    const places = {}; EQ.forEach(d => { (places[d.place] = places[d.place] || []).push(d); });
    g.innerHTML = Object.keys(places).map(p =>
      '<div class="card"><span class="tag">' + esc(p) + '</span><ul class="eq-list">' +
      places[p].map(d => '<li><a href="#d/' + esc(d.id) + '"><code>' + esc(d.id) + '</code> ' + (d.tag ? "<b>" + esc(d.tag) + "</b> · " : "") + esc(d.name) +
        ' <span class="views" data-views="' + esc(d.id) + '"></span></a></li>').join("") +
      '</ul></div>').join("");
  }
  async function renderSummary() {
    const box = $("obrSummary"); if (!box) return;
    if (!SB) { box.hidden = true; return; }
    box.hidden = false;
    try {
      const since = new Date(Date.now() - 30 * 864e5).toISOString();
      const [log, views] = await Promise.all([
        sbGet("kip_log?select=device_id,kind,text,who,created_at&order=created_at.desc&limit=30"),
        sbGet("kip_view?select=device_id&created_at=gte." + encodeURIComponent(since) + "&limit=5000")
      ]);
      const cnt = {}; views.forEach(v => { cnt[v.device_id] = (cnt[v.device_id] || 0) + 1; });
      document.querySelectorAll("[data-views]").forEach(el => { const n = cnt[el.dataset.views] || 0; el.textContent = n ? "· открыт " + raz(n) : ""; });
      const used = Object.keys(cnt).length;
      $("obrStats").innerHTML = "За 30 дней: карточки открыты <b>" + raz(views.length) + "</b>, использовано приборов <b>" + used + "</b> из " + EQ.length + ".";
      $("obrLog").innerHTML = log.length ? logTable(log.map(e => Object.assign({}, e, { t: e.created_at })), true) : '<p class="muted">Записей пока нет.</p>';
    } catch (e) { $("obrStats").textContent = "Не удалось загрузить общий журнал (нет сети?)."; }
  }

  function logTable(a, withDevice) {
    return '<div class="tbl"><table><thead><tr><th>Дата</th>' + (withDevice ? "<th>Прибор</th>" : "") + '<th>Что</th><th>Описание</th><th>Кто</th></tr></thead><tbody>' +
      a.map(e => { const d = byId[String(e.device_id).toUpperCase()];
        return '<tr><td class="mono">' + fmt(e.t) + (e.pending ? '<br><span class="pend">не отправлено</span>' : "") + '</td>' +
          (withDevice ? '<td><a href="#d/' + esc(e.device_id) + '"><code>' + esc(e.device_id) + '</code></a>' + (d && d.tag ? " " + esc(d.tag) : "") + '</td>' : "") +
          '<td>' + esc(e.kind) + '</td><td>' + esc(e.text) + '</td><td>' + esc(e.who) + '</td></tr>'; }).join("") +
      '</tbody></table></div>';
  }

  // ---- карточка прибора ----
  let current = null;
  function renderDevice(rawId) {
    const box = $("devBody"); const id = norm(rawId); const d = byId[id];
    if (!d) {
      current = null;
      box.innerHTML = '<h1>Прибор не найден</h1><p class="lead">Номера <code>' + esc(rawId) + '</code> нет в списке. Проверьте номер на наклейке или откройте <a href="#obr">список оборудования</a>.</p>';
      return;
    }
    if (current !== d.id) trackView(d.id);
    current = d.id;
    const rows = [["Позиция", d.tag], ["Тип", d.kind], ["Где стоит", d.place], ["Модель", d.model]]
      .concat(d.motor ? [["Мощность", d.motor.power], ["Номинальный ток", d.motor.current], ["Напряжение", d.motor.voltage], ["Обороты", d.motor.rpm],
        ["Подшипник DE (привод)", d.motor.bearingDE], ["Подшипник NDE", d.motor.bearingNDE], ["Смазка", d.motor.grease], ["Питание", d.motor.drive]]
        : [["Диапазон", d.range], ["Сигнал", d.signal]])
      .map(r => '<tr><th scope="row">' + r[0] + '</th><td>' + (r[1] ? esc(r[1]) : '<span class="muted">не указано</span>') + '</td></tr>').join("");
    const link = d.view ? '<a class="btn ghost" href="#' + esc(d.view) + '">Справочник по этому прибору →</a>' : "";
    box.innerHTML =
      '<p class="tag">' + esc(d.id) + '</p><h1>' + esc(d.name) + '</h1>' +
      '<div class="grid" style="margin-top:16px">' +
        '<div class="card"><h2>Паспорт</h2><div class="tbl"><table class="kv"><tbody>' + rows + '</tbody></table></div>' + (d.note ? '<p class="note">' + esc(d.note) + '</p>' : "") + link + '</div>' +
        '<div class="card"><h2>Что проверить</h2><ol class="steps">' + (d.check || []).map(s => '<li><span>' + esc(s) + '</span></li>').join("") + '</ol></div>' +
        '<div class="card wide"><h2>Записать или отправить заявку</h2>' +
          '<div class="calc">' +
            '<div class="row"><label>Кто (ФИО)<input id="devWho" value="' + esc(ls.get("kipia-who2", "")) + '" autocomplete="name" maxlength="80"></label>' +
            '<label>Что случилось / что сделано<select id="devKind"><option>Неисправность</option><option>Осмотр — норма</option><option>Ремонт выполнен</option><option>Поверка / калибровка</option></select></label></div>' +
            '<div class="row"><label style="flex-basis:100%">Описание<textarea id="devText" rows="3" maxlength="1000" placeholder="Например: показывает 0, ток 2 мА, обрыв кабеля у коробки"></textarea></label></div>' +
            '<div class="row btns"><button class="btn" id="devWa" type="button">Записать и отправить в WhatsApp</button><button class="btn ghost" id="devSave" type="button">Только записать в журнал</button></div>' +
            '<p class="muted small" id="sbStatus"></p>' +
          '</div>' +
          '<h2 style="margin-top:8px">Журнал прибора</h2><div id="devLog"></div>' +
        '</div>' +
      '</div>';
    setStatus(statusState);
    drawLog(d.id);
    const entry = () => {
      const w = $("devWho").value.trim(); ls.set("kipia-who2", w);
      return { client_id: uid(), device_id: d.id, t: Date.now(), who: w, kind: $("devKind").value, text: $("devText").value.trim() };
    };
    const save = e => { const q = queue(); q.push(e); ls.set(QKEY, q); $("devText").value = ""; drawLog(d.id); flush(); };
    $("devSave").onclick = () => { const e = entry(); if (e.kind === "Неисправность" && !e.text) { $("devText").focus(); return; } save(e); };
    $("devWa").onclick = () => {
      const e = entry();
      const msg = "КИПиА · " + e.kind + "\n" + d.id + (d.tag ? " (" + d.tag + ")" : "") + " — " + d.name + "\nГде: " + d.place +
        (e.text ? "\nОписание: " + e.text : "") + (e.who ? "\nОт: " + e.who : "") + "\n" + fmt(e.t) + "\n" + (window.SITE_URL || "") + "#d/" + d.id;
      save(e);
      const ph = String(window.MASTER_PHONE || "").replace(/\D/g, "");
      // небольшая пауза, чтобы запись успела уйти на сервер до перехода в WhatsApp
      setTimeout(() => { location.href = "https://wa.me/" + ph + "?text=" + encodeURIComponent(msg); }, SB && navigator.onLine ? 600 : 0);
    };
  }
  async function drawLog(id) {
    const el = $("devLog"); if (!el) return;
    const pending = queue().filter(e => e.device_id === id).map(e => Object.assign({ pending: SB }, e));
    let server = [];
    if (SB && navigator.onLine) {
      try { server = (await sbGet("kip_log?select=client_id,kind,text,who,created_at&device_id=eq." + encodeURIComponent(id) + "&order=created_at.desc&limit=50"))
              .map(e => Object.assign({}, e, { t: e.created_at })); setStatus(statusState === "err" ? "" : statusState); }
      catch (e) { setStatus("err"); }
    }
    if (current !== id || !$("devLog")) return;
    const seen = new Set(server.map(e => e.client_id));
    const all = pending.filter(e => !seen.has(e.client_id)).concat(server).sort((a, b) => new Date(b.t) - new Date(a.t));
    $("devLog").innerHTML = all.length ? logTable(all, false) : '<p class="muted">Записей пока нет.</p>';
  }

  // ---- ввод номера вручную (если наклейка повреждена) ----
  function bindManual() {
    const f = $("obrForm"); if (!f) return;
    f.addEventListener("submit", e => { e.preventDefault(); const v = norm($("obrId").value); if (!v) return;
      const id = /^\d+$/.test(v) ? "KIP-" + v.padStart(4, "0") : v; location.hash = "d/" + id; });
  }

  window.QRPILOT = { renderDevice, renderSummary, leave() { current = null; } };
  renderList(); bindManual(); flush(); flushViews();
})();
