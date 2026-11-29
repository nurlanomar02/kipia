// ПИЛОТ QR: раздел «Оборудование», карточка прибора по ссылке #d/НОМЕР, журнал на телефоне, заявка в WhatsApp.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EQ = window.EQUIPMENT || [];
  const byId = {}; EQ.forEach(d => { byId[d.id.toUpperCase()] = d; });
  const norm = s => String(s || "").trim().toUpperCase().replace(/\s+/g, "");

  // ---- журнал (хранится только на этом телефоне) ----
  const key = id => "kipia-log-" + id;
  const getLog = id => { try { return JSON.parse(localStorage.getItem(key(id)) || "[]"); } catch (e) { return []; } };
  const setLog = (id, a) => { try { localStorage.setItem(key(id), JSON.stringify(a.slice(0, 50))); } catch (e) {} };
  const who = () => { try { return localStorage.getItem("kipia-who") || ""; } catch (e) { return ""; } };
  const fmt = t => { const d = new Date(t); const p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };

  // ---- список оборудования ----
  function renderList() {
    const g = $("obrGrid"); if (!g) return;
    const places = {}; EQ.forEach(d => { (places[d.place] = places[d.place] || []).push(d); });
    g.innerHTML = Object.keys(places).map(p =>
      '<div class="card"><span class="tag">' + esc(p) + '</span><ul class="eq-list">' +
      places[p].map(d => '<li><a href="#d/' + esc(d.id) + '"><code>' + esc(d.id) + '</code> ' + (d.tag ? "<b>" + esc(d.tag) + "</b> · " : "") + esc(d.name) + '</a></li>').join("") +
      '</ul></div>').join("");
  }

  // ---- карточка прибора ----
  function renderDevice(rawId) {
    const box = $("devBody"); const id = norm(rawId); const d = byId[id];
    if (!d) {
      box.innerHTML = '<h1>Прибор не найден</h1><p class="lead">Номера <code>' + esc(rawId) + '</code> нет в списке. Проверьте номер на наклейке или откройте <a href="#obr">список оборудования</a>.</p>';
      return;
    }
    const rows = [["Позиция", d.tag], ["Тип", d.kind], ["Где стоит", d.place], ["Модель", d.model], ["Диапазон", d.range], ["Сигнал", d.signal]]
      .map(r => '<tr><th scope="row">' + r[0] + '</th><td>' + (r[1] ? esc(r[1]) : '<span class="muted">не указано</span>') + '</td></tr>').join("");
    const link = d.view ? '<a class="btn ghost" href="#' + esc(d.view) + '">Справочник по этому прибору →</a>' : "";
    box.innerHTML =
      '<p class="tag">' + esc(d.id) + '</p><h1>' + esc(d.name) + '</h1>' +
      '<div class="grid" style="margin-top:16px">' +
        '<div class="card"><h2>Паспорт</h2><div class="tbl"><table class="kv"><tbody>' + rows + '</tbody></table></div>' + (d.note ? '<p class="note">' + esc(d.note) + '</p>' : "") + link + '</div>' +
        '<div class="card"><h2>Что проверить</h2><ol class="steps">' + (d.check || []).map(s => '<li><span>' + esc(s) + '</span></li>').join("") + '</ol></div>' +
        '<div class="card wide"><h2>Записать или отправить заявку</h2>' +
          '<div class="calc">' +
            '<div class="row"><label>Кто (ФИО)<input id="devWho" value="' + esc(who()) + '" autocomplete="name"></label>' +
            '<label>Что случилось / что сделано<select id="devKind"><option>Неисправность</option><option>Осмотр — норма</option><option>Ремонт выполнен</option><option>Поверка / калибровка</option></select></label></div>' +
            '<div class="row"><label style="flex-basis:100%">Описание<textarea id="devText" rows="3" placeholder="Например: показывает 0, ток 2 мА, обрыв кабеля у коробки"></textarea></label></div>' +
            '<div class="row btns"><button class="btn" id="devWa" type="button">Отправить мастеру в WhatsApp</button><button class="btn ghost" id="devSave" type="button">Только записать в журнал</button></div>' +
            '<p class="muted small">Журнал хранится на этом телефоне. Для общего журнала на всех — следующий этап (сервер).</p>' +
          '</div>' +
          '<h2 style="margin-top:8px">Журнал на этом телефоне</h2><div id="devLog"></div>' +
        '</div>' +
      '</div>';
    drawLog(d.id);
    const entry = () => {
      const w = $("devWho").value.trim(); try { localStorage.setItem("kipia-who", w); } catch (e) {}
      return { t: Date.now(), who: w, kind: $("devKind").value, text: $("devText").value.trim() };
    };
    const save = e => { const a = getLog(d.id); a.unshift(e); setLog(d.id, a); $("devText").value = ""; drawLog(d.id); };
    $("devSave").onclick = () => save(entry());
    $("devWa").onclick = () => {
      const e = entry();
      const msg = "КИПиА · " + e.kind + "\n" + d.id + (d.tag ? " (" + d.tag + ")" : "") + " — " + d.name + "\nГде: " + d.place +
        (e.text ? "\nОписание: " + e.text : "") + (e.who ? "\nОт: " + e.who : "") + "\n" + fmt(e.t) + "\n" + (window.SITE_URL || "") + "#d/" + d.id;
      save(e);
      const ph = String(window.MASTER_PHONE || "").replace(/\D/g, "");
      location.href = "https://wa.me/" + ph + "?text=" + encodeURIComponent(msg);
    };
  }
  function drawLog(id) {
    const a = getLog(id); const el = $("devLog"); if (!el) return;
    el.innerHTML = a.length ? '<div class="tbl"><table><thead><tr><th>Дата</th><th>Что</th><th>Описание</th><th>Кто</th></tr></thead><tbody>' +
      a.map(e => '<tr><td class="mono">' + fmt(e.t) + '</td><td>' + esc(e.kind) + '</td><td>' + esc(e.text) + '</td><td>' + esc(e.who) + '</td></tr>').join("") +
      '</tbody></table></div>' : '<p class="muted">Записей пока нет.</p>';
  }

  // ---- ввод номера вручную (если наклейка повреждена) ----
  function bindManual() {
    const f = $("obrForm"); if (!f) return;
    f.addEventListener("submit", e => { e.preventDefault(); const v = norm($("obrId").value); if (!v) return;
      const id = /^\d+$/.test(v) ? "KIP-" + v.padStart(4, "0") : v; location.hash = "d/" + id; });
  }

  window.QRPILOT = { renderDevice };
  renderList(); bindManual();
})();
