"use strict";
/* ---------- 작은 도구 ---------- */
function h(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (let i = 2; i < arguments.length; i++) {
    const c = arguments[i];
    if (c == null || c === false) continue;
    if (Array.isArray(c)) c.forEach(function (x) { if (x) e.append(x); });
    else e.append(c);
  }
  return e;
}
const $app = document.getElementById("app");
/* 빈 값(null·false)은 건너뛰고 내용을 바꿉니다. replaceChildren에 null을 넘기면 "null" 글자가 찍힙니다. */
function put(el) {
  const list = [];
  (function add(a) { a.forEach(function (x) { if (Array.isArray(x)) add(x); else if (x != null && x !== false) list.push(x); }); })([].slice.call(arguments, 1));
  el.replaceChildren.apply(el, list);
}
function fieldsOf(st) {
  const out = [];
  st.blocks.forEach(function (b) { if (b.t === "f") out.push(b); else if (b.t === "card") b.fields.forEach(function (f) { out.push(f); }); });
  return out;
}
function filled(v) { return v != null && String(v).trim() !== ""; }
/* 0 없음 · 1 작성 중 · 2 완료(저장했고 필수 칸을 모두 채움) */
function stageStatus(d, st) {
  const fs = fieldsOf(st);
  const any = fs.some(function (f) { return filled(d[f.key]); });
  const reqOk = fs.filter(function (f) { return f.req; }).every(function (f) { return filled(d[f.key]); });
  if (filled(d[st.id]) && reqOk) return 2;
  return any || filled(d[st.id]) ? 1 : 0;
}
const STATUS = [["○", "아직"], ["◐", "작성 중"], ["●", "완료"]];
let toastTimer = null;
function toast(msg, err) {
  document.querySelectorAll(".toast").forEach(function (t) { t.remove(); });
  const t = h("div", { class: "toast" + (err ? " err" : ""), role: "status", text: msg });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.remove(); }, err ? 6000 : 2500);
}
function store(key, val) {
  try {
    if (val === undefined) { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; }
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
  } catch (e) { /* 저장소를 못 쓰는 환경에서는 조용히 넘어갑니다 */ }
  return null;
}

/* ---------- 서버 통신 ---------- */
const DEMO = !API_URL;
/* 다시 보내면 되는 오류(인터넷 끊김, 서버 응답 없음)는 net 표시를 붙인다 */
function netErr(m) { const e = new Error(m); e.net = true; return e; }
async function api(req) {
  if (DEMO) return demoApi(req);
  let res;
  try {
    res = await fetch(API_URL, { method: "POST", body: JSON.stringify(req), redirect: "follow" });
  } catch (e) { throw netErr("서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요."); }
  let out;
  try { out = await res.json(); } catch (e) { throw netErr("서버 응답을 읽지 못했습니다. 잠시 뒤 다시 시도하세요."); }
  if (!out.ok) throw new Error(out.error || "처리하지 못했습니다.");
  return out;
}
/* 미리보기 모드: 서버 없이 이 기기에서만 동작합니다. 교사 비밀번호는 demo 입니다. */
let demoMem = null;
function demoApi(req) {
  const db = demoMem || store("bum_demo") || { rows: {} };
  demoMem = db;
  const now = new Date().toLocaleString("ko-KR", { hour12: false });
  const fail = function (m) { throw new Error(m); };
  const pub = function (r) { const o = {}; for (const k in r) if (k !== "pin" && k !== "t_memo" && k !== "t_note" && !/^t_r/.test(k)) o[k] = r[k]; return o; };
  let out;
  if (req.action === "change_pin") {
    const r = db.rows[req.id];
    if (!r || r.pin !== req.pin) fail("비밀번호가 다릅니다.");
    if (String(req.newpin).length < 4) fail("새 비밀번호는 4~12자로 정하세요.");
    r.pin = req.newpin; store("bum_demo", db);
    return Promise.resolve({ ok: true });
  }
  if (req.action === "login" || req.action === "save") {
    let r = db.rows[req.id];
    if (!r) {
      if (req.action === "save") fail("먼저 로그인하세요.");
      r = db.rows[req.id] = { id: req.id, name: req.name, pin: req.pin, created: now };
    } else if (!r.pin) { r.pin = req.pin; }
    else if (r.pin !== req.pin) fail("비밀번호가 다릅니다. 잊었으면 선생님께 초기화를 요청하세요.");
    else if (req.action === "login" && r.name !== req.name) fail("이 학번은 다른 이름으로 등록되어 있습니다. 학번을 확인하세요.");
    if (req.action === "save") {
      if (CLOSED) fail("제출이 마감되어 저장할 수 없습니다.");
      for (const k in req.data) if (!/^(t_|s[1-5]$)/.test(k)) r[k] = String(req.data[k]);
      r[req.stage] = now; r.updated = now;
      out = { ok: true, saved: now };
    } else out = { ok: true, data: pub(r) };
  } else {
    if (req.tpw !== "demo") fail("교사 비밀번호가 다릅니다. (미리보기 모드에서는 demo)");
    if (req.action === "teacher_list") {
      const classes = {};
      Object.keys(db.rows).forEach(function (k) { const c = k.slice(0, -2); classes[c] = (classes[c] || 0) + 1; });
      out = { ok: true, classes: classes, total: Object.keys(db.rows).length, roster: -1, maxFails: 10, lockMinutes: 5, now: Date.now(),
        rows: Object.keys(db.rows).sort().filter(function (k) { return !req.cls || k.slice(0, -2) === req.cls; })
          .map(function (k) { const o = Object.assign({}, db.rows[k]); o.hasPin = !!o.pin; delete o.pin; return o; }) };
    }
    else if (req.action === "teacher_save") { for (const k in req.data) if (/^t_/.test(k)) db.rows[req.id][k] = String(req.data[k]); out = { ok: true }; }
    else if (req.action === "teacher_reset") { db.rows[req.id].pin = ""; out = { ok: true }; }
    else if (req.action === "teacher_backup" || req.action === "teacher_clear") {
      if (req.action === "teacher_clear" && req.confirm !== "초기화") fail("확인 글자가 맞지 않습니다.");
      const name = "백업 " + now + (req.action === "teacher_clear" ? " 초기화 전" : "");
      db.backups = db.backups || {}; db.backups[name] = JSON.parse(JSON.stringify(db.rows));
      let removed = 0;
      if (req.action === "teacher_clear") Object.keys(db.rows).forEach(function (k) {
        if (req.scope === "all" || k.slice(0, -2) === req.cls) { delete db.rows[k]; removed++; }
      });
      out = { ok: true, backup: name, removed: removed };
    }
    else fail("알 수 없는 요청입니다.");
  }
  store("bum_demo", db);
  return Promise.resolve(JSON.parse(JSON.stringify(out)));
}

/* ---------- 읽기 전용 보기 (전체 보기, 교사 화면에서 함께 씀) ---------- */
function answersView(d) {
  const box = h("div", { class: "view" });
  STAGES.forEach(function (st) {
    box.append(h("h3", { class: "c-" + st.id }, h("span", { class: "em", "aria-hidden": "true", text: LOOK[st.id] }), st.badge + " " + st.nick + " · " + st.title, h("small", { text: filled(d[st.id]) ? "저장 " + d[st.id] : "저장 전" })));
    const dl = h("dl", { class: "c-" + st.id });
    const add = function (f, pre) {
      dl.append(h("dt", { text: (pre ? pre + " · " : "") + f.label }), h("dd", { class: filled(d[f.key]) ? "" : "empty", text: filled(d[f.key]) ? String(d[f.key]) : "—" }));
    };
    st.blocks.forEach(function (b) {
      if (b.t === "f") add(b);
      else if (b.t === "card") b.fields.forEach(function (f) { add(f, b.title === "스스로 평가하기" ? "" : b.title.split(" · ")[0]); });
    });
    box.append(dl);
  });
  return box;
}

/* ============================================================
   학생 화면
   ============================================================ */
const S = { id: "", name: "", pin: "", data: {}, cur: "s1", dirty: false, busy: false, browse: false };
function startBrowse() {
  S.browse = true; S.id = ""; S.name = ""; S.pin = ""; S.data = {}; S.cur = "s1"; S.dirty = false;
  renderStudent(); window.scrollTo(0, 0);
}
/* 비밀번호 바꾸기: 처음 비밀번호(생년월일)는 친구가 알 수 있으므로 바꾸기를 권한다 */
async function changePin() {
  const a = prompt("새 비밀번호를 정해 주세요 (4~12자, 생년월일은 안 돼요)");
  if (a == null) return;
  if (a.length < 4 || a.length > 12) return toast("새 비밀번호는 4~12자로 정하세요.", true);
  const b = prompt("확인을 위해 새 비밀번호를 한 번 더 써 주세요");
  if (b == null) return;
  if (a !== b) return toast("두 번 쓴 비밀번호가 달라요. 다시 해 주세요.", true);
  try {
    await api({ action: "change_pin", id: S.id, name: S.name, pin: S.pin, newpin: a });
    S.pin = a; S.initial = false; renderStudent();
    toast("🔑 비밀번호를 바꿨어요. 다음부터는 새 비밀번호로 들어와요.");
  } catch (e) { toast(e.message, true); }
}
/* 선생님이 확인했거나 한마디를 남긴 단계 */
function feedbackItems() {
  return STAGES.filter(function (st) { return st.check; }).map(function (st) {
    const fb = filled(S.data["t_f" + st.check]) ? String(S.data["t_f" + st.check]).trim() : "";
    return { st: st, done: filled(S.data["t_c" + st.check]), fb: fb };
  }).filter(function (x) { return x.done || x.fb; });
}
/* 필수 칸 진행률: 모든 단계의 필수 칸 가운데 쓴 칸의 비율 */
function reqProgress() {
  let all = 0, done = 0;
  STAGES.forEach(function (st) { reqItems(st).forEach(function (x) { all++; if (filled(S.data[x[0]])) done++; }); });
  return { all: all, done: done, pct: all ? Math.round(done / all * 100) : 0 };
}
/* 내 보고서 점검 창: 지금까지 쓴 내용을 단계별로 모아 보고, 빈 필수 칸으로 바로 간다 */
const RV = { el: null };
function closeReview() {
  if (!RV.el) return;
  RV.el.remove(); RV.el = null; document.body.classList.remove("modal-open");
  document.removeEventListener("keydown", reviewKey, true);
}
function reviewKey(e) { if (e.key === "Escape" && RV.el) { e.preventDefault(); e.stopPropagation(); closeReview(); } }
function openReview() {
  closeReview();
  const pg = reqProgress();
  const go = async function (sid, key) {
    closeReview();
    if (sid !== S.cur) await goStage(sid);
    if (S.cur === sid && key) setTimeout(function () { jumpTo(key); }, 50);
  };
  const stages = STAGES.map(function (st) {
    const req = reqItems(st), got = req.filter(function (x) { return filled(S.data[x[0]]); }).length;
    const n = stageStatus(S.data, st);
    const fs = fieldsOf(st);
    const optDone = fs.filter(function (f) { return !f.req && filled(S.data[f.key]); }).length;
    const cardTitle = {};
    st.blocks.forEach(function (b) { if (b.t === "card") b.fields.forEach(function (f) { cardTitle[f.key] = b.title.replace(/\s*\(.*$/, ""); }); });
    const rows = fs.filter(function (f) { return f.req || filled(S.data[f.key]); }).map(function (f) {
      const v = S.data[f.key], has = filled(v);
      return h("li", { class: has ? "has" : "miss" },
        h("button", { type: "button", class: "rv-key", onclick: function () { go(st.id, f.key); } },
          h("span", { class: "rv-mark", "aria-hidden": "true", text: has ? "✓" : "!" }),
          (cardTitle[f.key] ? cardTitle[f.key] + " · " : "") + f.label, f.req ? h("span", { class: "req must", text: "필수" }) : null),
        h("p", { class: "rv-val", text: has ? String(v) : "아직 비어 있어요 · 눌러서 쓰러 가기" }));
    });
    return h("section", { class: "rv-st c-" + st.id },
      h("div", { class: "rv-sh" },
        h("span", { class: "big", "aria-hidden": "true", text: LOOK[st.id] }),
        h("b", { text: st.badge + " " + st.nick }),
        h("span", { class: "rv-st-s s" + n, text: STATUS[n][0] + " " + STATUS[n][1] }),
        h("span", { class: "rv-bar", role: "img", "aria-label": "필수 " + got + "/" + req.length }, h("i", { style: "width:" + (req.length ? Math.round(got / req.length * 100) : 0) + "%" })),
        h("span", { class: "rv-n", text: "필수 " + got + "/" + req.length + (optDone ? " · 선택 " + optDone + "칸" : "") }),
        h("button", { type: "button", class: "btn ghost small", text: "이 단계로", onclick: function () { go(st.id); } })),
      rows.length ? h("ul", { class: "rv-list" }, rows) : h("p", { class: "hint", text: "아직 쓴 칸이 없어요." }));
  });
  /* 선생님 피드백: 확인했거나 한마디를 남긴 단계를 모두 펼쳐서 맨 위에 보여 준다 */
  const fbs = feedbackItems();
  const fbBox = fbs.length
    ? h("section", { class: "rv-fb", "aria-label": "선생님 피드백" },
        h("h3", { text: "💬 선생님 피드백 " + fbs.length + "개" }),
        fbs.map(function (x) {
          return h("div", { class: "rv-fbi c-" + x.st.id },
            h("div", { class: "rv-fbh" },
              h("span", { "aria-hidden": "true", text: LOOK[x.st.id] }),
              h("b", { text: x.st.badge + " " + x.st.nick + " · 선생님 확인 " + "①②③"[x.st.check - 1] }),
              h("span", { class: "rv-fbs" + (x.done ? " ok" : ""), text: x.done ? "확인 완료 👍" : "확인 전" }),
              h("button", { type: "button", class: "btn ghost small", text: "이 단계로", onclick: function () { go(x.st.id); } })),
            x.fb ? h("p", { class: "rv-fbt", text: x.fb }) : h("p", { class: "rv-fbt none", text: "선생님이 확인했어요. 남긴 말은 없어요." }));
        }))
    : h("section", { class: "rv-fb empty" }, h("p", { text: "💬 아직 선생님 피드백이 없어요. 1·3·5단계를 저장하면 선생님이 확인하고 한마디를 남겨요." }));
  const missing = [];
  STAGES.forEach(function (st) { reqItems(st).forEach(function (x) { if (!filled(S.data[x[0]])) missing.push([st, x]); }); });
  RV.el = h("div", { class: "rv-back", onclick: function (e) { if (e.target === e.currentTarget) closeReview(); } },
    h("div", { class: "rv", role: "dialog", "aria-modal": "true", "aria-labelledby": "rv-title" },
      h("div", { class: "rv-head" },
        h("h2", { id: "rv-title", text: "📋 내 보고서 점검" }),
        h("div", { class: "rv-total" },
          h("span", { class: "rv-pct", text: pg.pct + "%" }),
          h("span", { class: "rv-bar big", role: "img", "aria-label": "필수 칸 " + pg.done + "/" + pg.all }, h("i", { style: "width:" + pg.pct + "%" })),
          h("span", { class: "rv-n", text: "필수 칸 " + pg.done + " / " + pg.all + " · " + doneCount() + "/" + STAGES.length + "단계 완료" })),
        h("button", { type: "button", class: "btn ghost small", text: "✕ 닫기", "aria-label": "점검 창 닫기 (Esc)", onclick: closeReview })),
      h("div", { class: "rv-body" },
        fbBox,
        missing.length
          ? h("div", { class: "rv-todo" }, h("b", { text: "✋ 아직 비어 있는 필수 칸 " + missing.length + "개" }),
              h("div", null, missing.slice(0, 8).map(function (m) { return h("button", { type: "button", class: "linkbtn", text: m[0].badge + " · " + m[1][1], onclick: function () { go(m[0].id, m[1][0]); } }); }),
                missing.length > 8 ? h("span", { class: "hint", text: " 외 " + (missing.length - 8) + "개" }) : null))
          : h("div", { class: "rv-todo ok" }, h("b", { text: "🎉 필수 칸을 모두 썼어요! 아래에서 내용을 한 번 더 읽어 보고, 고칠 곳은 눌러서 고쳐요." })),
        S.dirty ? h("p", { class: "hint", text: "✋ 지금 단계에 저장하지 않은 내용이 있어요. 단계를 옮기면 저절로 저장돼요." }) : null,
        stages)));
  document.body.append(RV.el); document.body.classList.add("modal-open");
  document.addEventListener("keydown", reviewKey, true);
  const c = RV.el.querySelector(".rv-head button"); if (c) c.focus();
}
function goHome() { leaveStudent(); window.scrollTo(0, 0); }
function goLogin() {
  leaveStudent();
  const id = document.getElementById("lid");
  if (id) { id.closest("form").scrollIntoView({ block: "center" }); id.focus({ preventScroll: true }); }
}
function leaveStudent() {
  closeReview(); const be = document.querySelector(".be-back"); if (be) { be.remove(); document.body.classList.remove("modal-open"); }
  /* 공용 컴퓨터를 생각해 이 기기에 남은 임시 저장과 화면의 글을 지운다 */
  if (S.id && !CLOSED) store("bum_draft_" + S.id, null);
  clearTimeout(S.autoT); clearTimeout(S.retryT);
  if (S.id && !CLOSED && pendGet()) toast("📶 아직 못 보낸 내용은 이 기기에 보관했다가, 다음에 로그인하면 보내요.");
  S.browse = false; S.id = S.name = S.pin = ""; S.data = {}; S.dirty = false;
  renderLogin();
}

function demoBanner() {
  return DEMO ? h("div", { class: "demo" }, h("b", { text: "미리보기 모드 " }), "입력한 내용은 이 기기에만 저장되고 선생님께 전달되지 않습니다.") : null;
}
/* ---------- 제출 마감: 저장된 보고서를 보기만 한다 ---------- */
function closedBanner() {
  if (!CLOSED) return h("div", { class: "warnbox noprint", role: "status" }, h("b", { text: "📅 제출 마감: " + CLOSE_LABEL + ". " }), "그 뒤에는 쓰거나 고칠 수 없고, 저장된 보고서만 볼 수 있어요.");
  return h("div", { class: "warnbox noprint", role: "status" }, h("b", { text: "🔒 제출이 마감되었어요. " }), "이제 쓰거나 고칠 수 없고, 로그인하면 저장된 내 보고서와 선생님 피드백을 볼 수 있어요.");
}
function renderClosed() {
  const who = S.id + " " + S.name;
  const fbs = feedbackItems();
  PRINT_WHO = who;
  document.body.classList.remove("has-bar");
  $app.className = "wrap";
  put($app,
    h("div", { class: "top noprint" },
      h("h1", { text: "진로 빌드업 맵 탐구 보고서" }),
      h("span", { class: "who", text: "🙂 " + who }),
      h("button", { class: "btn small", type: "button", text: "🖨️ 인쇄", onclick: function () { setPrintMeta(who); window.print(); } }),
      h("button", { class: "btn ghost small", type: "button", text: "🔑 비밀번호 바꾸기", onclick: changePin }),
      h("button", { class: "btn ghost small", type: "button", text: "나가기", onclick: function () { PRINT_WHO = ""; leaveStudent(); } })),
    demoBanner(),
    h("div", { class: "warnbox noprint", role: "status" }, h("b", { text: "🔒 제출이 마감되었어요. " }), "저장된 보고서를 볼 수만 있고 고칠 수는 없어요. 문의할 것이 있으면 선생님께 말해 주세요."),
    fbs.map(function (x) {
      return h("div", { class: "tfb noprint" },
        h("b", { text: "💬 " + x.st.badge + " " + x.st.nick + " · 선생님 확인 " + "①②③"[x.st.check - 1] + (x.done ? " · 확인 완료 👍" : "") }),
        x.fb ? h("p", { style: "margin:4px 0 0; white-space:pre-wrap", text: x.fb }) : null);
    }),
    h("div", { class: "panel" }, sheet(Object.assign({}, S.data, { id: S.id, name: S.name }), false)));
}
function renderLogin() {
  document.body.classList.remove("has-bar");
  window.scrollTo(0, 0);
  $app.className = "wrap";
  const id = h("input", { type: "text", id: "lid", inputmode: "numeric", autocomplete: "off", maxlength: "5", placeholder: "예: 10312" });
  const name = h("input", { type: "text", id: "lname", autocomplete: "off", maxlength: "10" });
  const goText = CLOSED ? "내 보고서 보기 📖" : "출발하기 🚀";
  const pin = h("input", { type: "password", id: "lpin", autocomplete: "off", maxlength: "12" });
  const go = h("button", { class: "btn", type: "submit", style: "width:100%", text: goText });
  const form = h("form", { class: "panel start", onsubmit: async function (ev) {
    ev.preventDefault();
    const v = { id: id.value.trim(), name: name.value.trim(), pin: pin.value };
    if (!/^\d{4,5}$/.test(v.id)) return toast("학번은 숫자 4~5자리로 입력하세요.", true);
    if (!v.name) return toast("이름을 입력하세요.", true);
    if (v.pin.length < 3) return toast("비밀번호를 확인하세요. 생년월일이면 0310처럼 4자리로 써요.", true);
    go.disabled = true; go.textContent = "확인하는 중…";
    try {
      const out = await api({ action: "login", id: v.id, name: v.name, pin: v.pin });
      S.id = v.id; S.name = v.name; S.pin = v.pin; S.data = out.data || {}; S.initial = !!out.initial;
      if (CLOSED) { S.browse = false; S.dirty = false; renderClosed(); window.scrollTo(0, 0); return; }   // 마감 뒤에는 서버에 저장된 내용만 보여 준다
      let draft = store("bum_draft_" + S.id);
      if (draft && !(draft.at > Date.now() - 3 * 86400000)) { store("bum_draft_" + S.id, null); draft = null; }   // 3일 지난 임시 저장은 버린다
      S.browse = false;
      if (draft && draft.data) { Object.assign(S.data, draft.data); S.dirty = true; S.cur = draft.cur || "s1"; }
      else { const next = STAGES.find(function (st) { return stageStatus(S.data, st) < 2; }); S.cur = next ? next.id : "s5"; }
      const pend = pendGet();
      if (pend) Object.keys(pend).forEach(function (k) { if (/^s\d$/.test(k)) Object.assign(S.data, pend[k]); });
      renderStudent(); window.scrollTo(0, 0);
      if (S.initial) setTimeout(function () { toast("🔑 처음 비밀번호(생년월일)는 친구도 알 수 있어요. 위의 '비밀번호 바꾸기'로 나만 아는 비밀번호로 바꿔 두세요."); }, 2500);
      if (pend) flushPending();
      else if (draft && draft.data) toast("저장하지 않은 내용을 불러왔습니다. 1분 뒤 자동으로 저장되고, 💾를 눌러 바로 저장해도 돼요.");
      if (draft && draft.data) scheduleAuto();
    } catch (e) { toast(e.message, true); go.disabled = false; go.textContent = goText; }
  } },
    h("h2", { text: CLOSED ? "📖 내 보고서 보기" : "👋 시작해 볼까요?" }),
    h("label", { class: "fl", for: "lid", text: "학번" }), id,
    h("label", { class: "fl", for: "lname", text: "이름" }), name,
    h("label", { class: "fl", for: "lpin", text: "비밀번호" }),
    h("p", { class: "hint", text: "처음 비밀번호는 생년월일 4자리(월일)예요. 예: 3월 10일 → 0310. 들어온 뒤 '🔑 비밀번호 바꾸기'로 나만 아는 비밀번호로 바꿀 수 있어요. 선생님이 생년월일을 정해 두지 않았다면 처음 들어올 때 내가 쓸 비밀번호(4자 이상)를 정해요." }), pin,
    h("div", { style: "margin-top:20px" }, go),
    h("button", { class: "btn ghost", type: "button", style: "width:100%; margin-top:8px", text: "👀 먼저 둘러볼래요 (저장 안 됨)", onclick: startBrowse }),
    h("p", { class: "hint", style: "margin:12px 0 0", text: "비밀번호를 잊었으면 선생님께 초기화를 부탁하세요. 쓰던 내용은 지워지지 않아요." }));
  put($app,
    h("header", { class: "hero" },
      h("div", null,
        h("span", { class: "kick", text: "🗺️ 1학년 중점 진로 활동" }),
        h("h1", null, "진로 빌드업 맵", h("br"), h("em", { text: "탐구 보고서" })),
        h("p", { class: "lead", text: "내가 궁금한 것을 질문 하나로 만들고, 자료를 찾아 내 힘으로 답해 보는 활동이에요. 정답은 없어요!" }),
        h("ul", { class: "chips" }, h("li", { text: "🏫 수업 3번 + 🏠 과제 2번" }), h("li", { text: "💾 단계마다 저장" }), h("li", { text: "🙆 정답 없음" })),
        h("button", { class: "btn ghost browse-btn", type: "button", text: "👀 로그인 없이 둘러보기", onclick: startBrowse })),
      h("img", { class: "art", src: "img/map.svg?v=2", width: "620", height: "380", alt: "탐구 지도: 출발해서 다섯 정거장을 지나 도착 깃발까지 가는 그림" })),
    demoBanner(), closedBanner(),
    h("div", { class: "login" },
      h("section", { class: "panel" },
        h("h2", { text: "🧭 이렇게 진행해요" }),
        h("p", { class: "hint", text: "다섯 정거장을 하나씩 지나가요. 단계마다 저장하고, 다음에 이어서 쓰면 돼요." }),
        kindLegend(),
        h("ol", { class: "flow" }, STAGES.map(function (st) {
          return h("li", { class: "c-" + st.id + " " + kcls(st) }, h("span", { class: "em", "aria-hidden": "true", text: LOOK[st.id] }),
            h("b", null, h("span", { class: "kpill", text: st.kind === "과제" ? "🏠 과제" : "🏫 수업" }), st.badge + " · " + st.nick), h("span", { text: st.title + " — " + st.goal + " · " + st.time }));
        }))),
      form),
    h("div", { style: "margin-top:16px" }, collegeBox(false)));
}
/* 드롭다운 대신 눌러서 고르는 버튼 묶음. 같은 버튼을 다시 누르면 선택이 풀린다 */
const SEG_EMO = { "잘함": "🌟", "보통": "🙂", "노력 필요": "💪" };
function segEl(opts, val, onPick, label) {
  const box = h("div", { class: "seg", role: "radiogroup", "aria-label": label });
  box.dataset.v = val || "";
  const sync = function () {
    box.querySelectorAll("button").forEach(function (b) {
      const on = b.dataset.v === box.dataset.v;
      b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false");
    });
  };
  opts.forEach(function (o) {
    const b = h("button", { type: "button", role: "radio", text: (SEG_EMO[o] ? SEG_EMO[o] + " " : "") + o, onclick: function () {
      box.dataset.v = box.dataset.v === o ? "" : o; sync(); onPick(box.dataset.v);
    } });
    b.dataset.v = o; box.append(b);
  });
  sync();
  return box;
}
/* 단어 끝 글자에 받침이 있으면 은·을·과, 없으면 는·를·와를 고른다(한글이 아니면 두 가지를 다 둔다) */
function withJosa(t, w) {
  return t.replace(/\{w\}(은\(는\)|을\(를\)|와\(과\))/, function (m, pair) {
    const c = w.charCodeAt(w.length - 1);
    if (w === "~" || c < 0xAC00 || c > 0xD7A3) return w + pair;
    const has = (c - 0xAC00) % 28 > 0;
    const a = pair.slice(0, 1), b = pair.slice(2, 3);   // 예: "은(는)" → 은, 는
    return w + (has ? (a === "와" ? "과" : a) : (a === "와" ? "와" : b));
  });
}
const QTPL_LABEL = ["왜 ~일까?", "어떤 영향을 줄까?", "무엇이 다를까?", "줄이려면(늘리려면)?", "앞으로 어떻게?"];
/* "모두 합쳐 5개 이상"처럼 묶어서 채우는 칸은 '선택' 표시를 붙이지 않는다(건너뛰어도 된다고 읽히지 않게) */
const NO_OPT = ["career", "k1", "k2", "k3", "k4", "word"];
function fieldEl(f) {
  const idv = "f_" + f.key;
  let inp;
  const val = S.data[f.key] == null ? "" : String(S.data[f.key]);
  const set = function (v) { S.data[f.key] = v; markDirty(); if (inp && inp.tagName === "TEXTAREA") autoGrow(inp); };
  if (f.kind === "select") inp = segEl(f.opts, val, set, f.label);
  else {
    /* 한 줄 칸도 글이 길어지면 아래로 늘어나는 글상자로 쓴다(저장되는 값은 예전과 같은 글자) */
    if (f.kind === "area") inp = h("textarea", { id: idv, rows: Math.max(3, f.rows || 3), maxlength: "3000", class: "grow" });
    else inp = h("textarea", { id: idv, rows: 1, maxlength: "300", class: "grow one", enterkeyhint: "done" });
    inp.value = val;
    const on = function () { set(inp.value); autoGrow(inp); };
    inp.addEventListener("input", on); inp.addEventListener("change", on);
    if (f.kind !== "area") inp.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) e.preventDefault(); });
    requestAnimationFrame(function () { autoGrow(inp); });
  }
  let helper = null;
  if (f.chips) helper = h("div", { class: "pick" }, h("span", { class: "plabel", text: "막히면 골라 봐요" }), f.chips.map(function (c) {
    return h("button", { type: "button", text: "+ " + c, onclick: function () {
      const parts = inp.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
      if (parts.indexOf(c) < 0) parts.push(c);
      inp.value = parts.join(", "); set(inp.value); inp.focus();
    } });
  }));
  if (f.qtpl) helper = h("div", { class: "pick" }, h("span", { class: "plabel", text: "질문 틀 넣기" }), QTPL.map(function (t, k) {
    return h("button", { type: "button", text: QTPL_LABEL[k], onclick: function () {
      const w = filled(S.data.word) ? String(S.data.word).trim() : "~";
      if (filled(inp.value) && !confirm("지금 쓴 질문을 이 틀로 바꿀까요?")) return;
      inp.value = withJosa(t, w); set(inp.value); inp.focus();
    } });
  }));
  const tag = f.req ? h("span", { class: "req must", text: "필수" }) : f.challenge ? h("span", { class: "req ch", text: "🚀 도전" }) : f.link ? h("span", { class: "req lk", text: "🔗 연결" }) : NO_OPT.indexOf(f.key) >= 0 ? null : h("span", { class: "req opt", text: "선택" });
  /* 질문 카드: 질문(제목·설명) → 예시(참고) → 내 답(가장 뚜렷하게) 순서로 구역을 나눈다 */
  return h("div", { class: "fwrap" + (f.req ? " isreq" : "") + (f.challenge ? " challenge" : "") + (f.link ? " linked" : "") + (filled(val) ? " done" : ""), "data-k": f.key },
    h("div", { class: "qhead" },
      f.kind === "select" ? h("p", { class: "fl" }, f.label, tag) : h("label", { class: "fl", for: idv }, f.label, tag),
      h("span", { class: "qdone", "aria-hidden": "true", text: "✓ 썼어요" })),
    f.hint ? h("p", { class: "hint", text: f.hint }) : null,
    exBox(f),
    h("div", { class: "ans" },
      h("p", { class: "anslabel" }, f.kind === "select" ? "👆 하나 골라요" : "✏️ 내 답", f.ph ? h("span", { class: "tpl", text: f.ph }) : null,
        f.kind === "select" ? null : h("button", { type: "button", class: "bigbtn", text: "⤢ 크게 쓰기", "aria-label": f.label + " 칸을 크게 열어 쓰기", onclick: function () { bigEdit(f, inp); } })),
      inp, helper));
}
/* 글상자를 내용 길이에 맞춰 늘린다(화면 높이의 60%까지, 그 뒤로는 칸 안에서 스크롤) */
function autoGrow(t) {
  if (!t || t.tagName !== "TEXTAREA" || !t.isConnected) return;
  t.style.height = "auto";
  const max = Math.max(240, Math.round(window.innerHeight * 0.6));
  t.style.height = Math.min(t.scrollHeight + 2, max) + "px";
  t.style.overflowY = t.scrollHeight + 2 > max ? "auto" : "hidden";
}
window.addEventListener("resize", function () { document.querySelectorAll("textarea.grow").forEach(autoGrow); });
/* 크게 쓰기: 칸 하나를 화면 가득 열어, 긴 글을 한눈에 보며 쓴다. 쓰는 대로 원래 칸에도 들어간다 */
function bigEdit(f, inp) {
  const back = h("div", { class: "be-back" });
  const ta = h("textarea", { class: "be-ta", maxlength: inp.getAttribute("maxlength") || "3000", "aria-label": f.label });
  ta.value = inp.value;
  const cnt = h("span", { class: "be-cnt" });
  const upd = function () { cnt.textContent = ta.value.length + "자"; };
  ta.addEventListener("input", function () { inp.value = ta.value; S.data[f.key] = ta.value; markDirty(); upd(); });
  upd();
  const close = function () { back.remove(); document.removeEventListener("keydown", esc, true); document.body.classList.remove("modal-open"); autoGrow(inp); updReq(); inp.focus(); };
  const esc = function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener("keydown", esc, true);
  const ex = f.ex ? h("details", { class: "be-ex" }, h("summary", { text: "예시 보기" }),
    PEOPLE.map(function (p, i) { return f.ex[i] ? h("p", null, h("b", { text: p[1] + ": " }), f.ex[i]) : null; })) : null;
  put(back, h("div", { class: "be", role: "dialog", "aria-modal": "true", "aria-label": f.label + " 크게 쓰기" },
    h("div", { class: "be-head" }, h("b", { text: f.label }), f.req ? h("span", { class: "req must", text: "필수" }) : null,
      h("button", { type: "button", class: "btn small", text: "✓ 다 썼어요", onclick: close })),
    f.hint ? h("p", { class: "hint", text: f.hint }) : null,
    f.ph ? h("p", { class: "be-tpl" }, h("span", { class: "tpl", text: f.ph })) : null,
    ta,
    h("div", { class: "be-foot" }, cnt, ex)));
  document.body.append(back); document.body.classList.add("modal-open");
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}
/* 이 단계의 필수 칸과 도전 과제 */
function reqItems(st) {
  const out = [];
  st.blocks.forEach(function (b) {
    if (b.t === "f" && b.req) out.push([b.key, b.label]);
    else if (b.t === "card") b.fields.forEach(function (f) { if (f.req) out.push([f.key, b.title.split(" · ")[0].replace("자료 카드 ", "카드 ") + " " + f.label]); });
  });
  return out;
}
function levelsBox(st) {
  const items = reqItems(st);
  return h("div", { class: "levels one" },
    h("div", { class: "lv base" }, h("b", { text: "✅ 이 단계에서 할 일" }), h("span", { class: "lcnt", id: "reqcnt" }),
      h("p", { class: "lvhint", text: "아래 '필수' 칸만 쓰고 💾 저장하면 이 단계 완성이에요. 누르면 그 칸으로 가요." }),
      h("ul", { id: "reqlist" }, items.map(function (x) { return h("li", { "data-k": x[0] }, h("button", { type: "button", class: "linkbtn", text: x[1], onclick: function () { jumpTo(x[0]); } })); }))));
}
/* 가이드·더 해 보기·예시 친구 소개는 접어 둔다(첫 질문이 빨리 보이게) */
function moreInfo(st, lead) {
  /* 휴대폰에서는 접고, 태블릿·PC에서는 펼친다 */
  return h("details", { class: "moreinfo", open: window.matchMedia("(min-width: 641px)").matches || null },
    h("summary", null, h("span", { text: "📖 안내 더 보기" }), h("small", { text: "가이드 · 더 해 보고 싶다면 · 예시 친구" })),
    lead.map(blockEl),
    st.more ? h("div", { class: "lv more" }, h("b", { text: "🚀 더 해 보고 싶다면" }),
      h("ul", null, st.more.map(function (m) { return h("li", { text: m }); }))) : null);
}
function jumpTo(k) {
  const el = document.querySelector('.fwrap[data-k="' + k + '"]');
  if (!el) return;
  for (let p = el.parentElement; p; p = p.parentElement) if (p.tagName === "DETAILS") p.open = true;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  const inp = el.querySelector("textarea, input, .seg button");
  if (inp) inp.focus({ preventScroll: true });
}
/* 단계 맨 아래: 저장하고 다음 단계로 (마지막 단계는 저장하고 전체 보기) */
/* 저장 오류는 사라지는 알림과 함께 단계 맨 위에도 남긴다 */
function showErr(msg) {
  const old = document.getElementById("errsum"); if (old) old.remove();
  const head = document.querySelector(".stage .levels");
  if (!head) return;
  const box = h("div", { id: "errsum", class: "errsum", role: "alert", tabindex: "-1" },
    h("h3", { text: "⚠️ 저장하지 못했어요" }), h("p", { text: msg }));
  head.before(box); box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "center" });
}
function stageEnd(st) {
  const i = STAGES.indexOf(st), next = STAGES[i + 1];
  return h("div", { class: "stage-end noprint" },
    h("p", { text: next ? "여기까지 썼으면 저장하고 다음 단계로 가요. 다 못 썼어도 괜찮아요. 나중에 돌아와서 이어 쓸 수 있어요." : "마지막 단계예요. 저장하고 내 보고서 전체를 확인해요." }),
    h("button", { class: "btn big", type: "button",
      text: next ? "💾 저장하고 다음으로 넘어가기 → " + next.badge + " " + next.nick : "💾 저장하고 내 보고서 전체 보기",
      onclick: async function () {
        if (next) { await goStage(next.id); return; }
        if (await saveStage(false)) renderAll();
      } }));
}
function nextReq() {
  const st = STAGES.find(function (s) { return s.id === S.cur; });
  const left = reqItems(st).filter(function (x) { return !filled(S.data[x[0]]); });
  if (left.length) jumpTo(left[0][0]);
}
function updReq() {
  const ul = document.getElementById("reqlist"); if (!ul) return;
  let n = 0, all = 0;
  ul.querySelectorAll("li").forEach(function (li) { const ok = filled(S.data[li.dataset.k]); li.classList.toggle("ok", ok); all++; if (ok) n++; });
  const c = document.getElementById("reqcnt"); if (c) c.textContent = n + " / " + all + (n === all ? " · 저장하면 완성! 🎉" : "");
  document.querySelectorAll(".fwrap[data-k]").forEach(function (el) { el.classList.toggle("done", filled(S.data[el.dataset.k])); });
  const nb = document.getElementById("nextreq");
  if (nb) { nb.textContent = n === all ? "필수 " + n + "/" + all + " 🎉" : "필수 " + n + "/" + all + " · 빈 칸 ↓"; nb.disabled = n === all; }
}
function markDirty() {
  updReq();
  if (S.browse || !S.id) return;
  S.dirty = true;
  store("bum_draft_" + S.id, { cur: S.cur, data: stageData(S.cur), at: Date.now() });
  const st = document.getElementById("savestate");
  if (st) { st.textContent = "✋ 저장 안 됨 · 1분 뒤 자동 저장"; st.className = "state dirty"; }
  scheduleAuto();
}
/* 자동 저장: 마지막으로 고친 뒤 1분 동안 손을 멈추면 저장한다 */
const AUTO_MS = 60000;
function scheduleAuto() {
  clearTimeout(S.autoT);
  if (S.browse || !S.id) return;
  S.autoT = setTimeout(function () {
    if (!S.dirty || S.browse || !S.id) return;
    if (S.busy) return scheduleAuto();
    saveStage("auto");
  }, AUTO_MS);
}
/* 보관함: 인터넷이 끊겨 못 보낸 단계 내용을 이 기기에 두었다가 연결되면 다시 보낸다 */
function pendKey() { return "bum_pend_" + S.id; }
function pendGet() { if (!S.id) return null; const p = store(pendKey()); return p && Object.keys(p).some(function (k) { return /^s\d$/.test(k); }) ? p : null; }
function pendPut(sid, data) { const p = store(pendKey()) || {}; p[sid] = Object.assign(p[sid] || {}, data); p.at = Date.now(); store(pendKey(), p); }
function pendDrop(sid) { const p = store(pendKey()); if (!p) return; delete p[sid]; store(pendKey(), Object.keys(p).some(function (k) { return /^s\d$/.test(k); }) ? p : null); }
function scheduleRetry() { clearTimeout(S.retryT); S.retryT = setTimeout(flushPending, 30000); }
async function flushPending() {
  clearTimeout(S.retryT);
  if (CLOSED) return;
  const p = pendGet();
  if (!p || S.browse) return;
  if (S.busy) return scheduleRetry();
  S.busy = true;
  let sent = 0;
  try {
    for (const sid of Object.keys(p).filter(function (k) { return /^s\d$/.test(k); })) {
      const out = await api({ action: "save", id: S.id, name: S.name, pin: S.pin, stage: sid, data: p[sid] });
      S.data[sid] = out.saved; pendDrop(sid); sent++;
    }
    toast("📶 보관해 두었던 내용을 선생님께 보냈어요.");
  } catch (e) {
    if (e.net) scheduleRetry(); else toast(e.message, true);
  } finally { S.busy = false; if (sent || !pendGet()) { renderBar(); renderNav(); } }
}
window.addEventListener("online", function () { if (S.id && !S.browse) flushPending(); });
function stageData(sid) {
  const o = {};
  fieldsOf(STAGES.find(function (s) { return s.id === sid; })).forEach(function (f) { if (S.data[f.key] != null) o[f.key] = S.data[f.key]; });
  return o;
}
async function saveStage(quiet) {
  if ((CLOSED || Date.now() >= Date.parse(CLOSE_AT)) && !S.browse) { if (!quiet) toast("🔒 제출이 마감되어 저장할 수 없어요. 새로고침하면 저장된 보고서를 볼 수 있어요.", true); return false; }
  if (S.browse) { if (!quiet) toast("👀 둘러보기 중에는 저장되지 않아요. 로그인하고 써 주세요."); return true; }
  if (S.busy) return false;
  S.busy = true;
  const btn = document.getElementById("savebtn");
  if (btn) { btn.disabled = true; btn.textContent = "저장하는 중…"; }
  try {
    const st = STAGES.find(function (x) { return x.id === S.cur; });
    const before = stageStatus(S.data, st);
    clearTimeout(S.autoT);
    const out = await api({ action: "save", id: S.id, name: S.name, pin: S.pin, stage: S.cur, data: stageData(S.cur) });
    const eb = document.getElementById("errsum"); if (eb) eb.remove();
    S.data[S.cur] = out.saved; S.dirty = false; S.autoAt = quiet === "auto"; store("bum_draft_" + S.id, null);
    pendDrop(S.cur);
    if (before < 2 && stageStatus(S.data, st) === 2) celebrate(st);
    else if (!quiet) toast("💾 저장했어요.");
    if (pendGet()) setTimeout(flushPending, 0);
    return true;
  } catch (e) {
    if (e.net) {
      /* 연결이 끊겼으면 이 기기에 보관하고, 연결되면 저절로 보낸다. 다음 단계로 넘어가도 된다 */
      pendPut(S.cur, stageData(S.cur)); S.dirty = false; store("bum_draft_" + S.id, null);
      if (quiet !== "auto") toast("📶 인터넷이 끊겨 이 기기에 보관했어요. 연결되면 자동으로 보내요. 창을 닫지 말아 주세요.", true);
      scheduleRetry();
      return true;
    }
    toast(e.message, true); showErr(e.message); return false;
  }
  finally { S.busy = false; renderBar(); renderNav(); }
}
function doneCount() { return STAGES.filter(function (st) { return stageStatus(S.data, st) === 2; }).length; }
function celebrate(st) {
  const all = doneCount() === STAGES.length;
  const i = STAGES.indexOf(st), next = STAGES[i + 1];
  toast(all ? "🏆 다섯 정거장을 모두 지났어요! 보고서 완성!" : "🎉 " + st.badge + " '" + st.nick + "' 완료!" + (next ? " 다음은 " + next.badge + " '" + next.nick + "' " + LOOK[next.id] : ""));
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#f59e0b", "#0ea5e9", "#22c55e", "#ec4899", "#8b5cf6", "#facc15"];
  const box = h("div", { class: "confetti", "aria-hidden": "true" });
  for (let k = 0; k < (all ? 70 : 36); k++) {
    const c = h("i");
    c.style.left = (Math.random() * 100) + "%";
    c.style.background = colors[k % colors.length];
    c.style.animationDelay = (Math.random() * 0.4) + "s";
    c.style.setProperty("--dx", (Math.random() * 160 - 80) + "px");
    c.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg");
    box.append(c);
  }
  document.body.append(box);
  setTimeout(function () { box.remove(); }, 2600);
  if (all && S.cur === st.id) renderStudent();
}
async function goStage(sid) {
  if (sid === S.cur) return;
  if (S.dirty && !(await saveStage(true))) return;
  S.cur = sid; renderStudent(); window.scrollTo(0, 0);
}
function renderNav() {
  const nav = document.getElementById("nav");
  if (!nav) return;
  put(nav, STAGES.map(function (st) {
    const n = stageStatus(S.data, st), s = STATUS[n];
    return h("button", { type: "button", class: "c-" + st.id + " s" + n + " " + kcls(st), "aria-current": st.id === S.cur ? "true" : null,
      "aria-label": st.badge + " " + st.nick + "(" + st.kind + ") " + s[1], onclick: function () { goStage(st.id); } },
      h("span", { class: "em", "aria-hidden": "true", text: LOOK[st.id] }), h("b", { text: st.nick }), h("span", null, h("i", { class: "kemo", "aria-hidden": "true", text: st.kind === "과제" ? "🏠 " : "🏫 " }), st.badge + " · " + s[1]));
  }));
  const pr = document.getElementById("prog");
  if (pr) {
    const dc = doneCount();
    const pg = reqProgress();
    put(pr, h("b", { text: "🗺️ 나의 탐구 지도" }),
      h("span", { class: "cnt", text: dc === STAGES.length ? "다섯 정거장 모두 통과! 🏁" : "5단계 중 " + dc + "단계 완료 · 필수 칸 " + pg.pct + "%" }),
      h("span", { class: "track", "aria-hidden": "true" }, STAGES.map(function (st) {
        const n = stageStatus(S.data, st); return h("i", { class: "c-" + st.id + (n === 2 ? " on" : n === 1 ? " half" : "") });
      })),
      (function () {
        const n = feedbackItems().filter(function (x) { return x.fb; }).length;
        return h("button", { type: "button", class: "btn small" + (n ? " has-fb" : " ghost"), text: "📋 한눈에 점검" + (n ? " · 💬 선생님 피드백 " + n : ""), onclick: openReview });
      })());
  }
}
function renderBar() {
  const bar = document.getElementById("bar");
  if (!bar) return;
  const st = STAGES.find(function (s) { return s.id === S.cur; });
  const saved = S.data[S.cur];
  const i = STAGES.indexOf(st);
  if (S.browse) {
    put(bar, h("div", { class: "bar-in" },
      h("span", { class: "state", text: "👀 둘러보기 · 저장되지 않아요" }),
      i < STAGES.length - 1 ? h("button", { class: "btn ghost", type: "button", text: "다음 " + LOOK[STAGES[i + 1].id], onclick: function () { goStage(STAGES[i + 1].id); } }) : null,
      h("button", { class: "btn ghost", type: "button", text: "🏠 처음", "aria-label": "처음 화면으로", onclick: goHome }),
      h("button", { class: "btn", type: "button", text: "🔑 로그인", onclick: goLogin })));
    return;
  }
  put(bar, h("div", { class: "bar-in" },
    (function () {
      const pend = pendGet() && pendGet()[S.cur];
      const txt = pend ? "📶 기기에 보관 중 · 연결되면 자동 전송" : S.dirty ? "✋ 저장 안 됨 · 1분 뒤 자동 저장" : saved ? (S.autoAt ? "✅ 자동 저장됨 · " : "✅ 저장됨 · ") + saved : "아직 저장 전";
      return h("span", { id: "savestate", class: "state" + (pend || S.dirty ? " dirty" : saved ? " ok" : ""), role: "status", text: txt });
    })(),
    h("button", { id: "nextreq", class: "btn ghost todo-btn", type: "button", "aria-label": "아직 안 쓴 필수 칸으로 가기", onclick: nextReq }),
    i < STAGES.length - 1 ? h("button", { class: "btn ghost", type: "button", text: "다음 " + LOOK[STAGES[i + 1].id], onclick: function () { goStage(STAGES[i + 1].id); } }) : null,
    h("button", { id: "savebtn", class: "btn", type: "button", text: "💾 저장하기", onclick: function () { saveStage(false); } })));
}
function teacherNote(st) {
  if (!st.check) return null;
  const done = filled(S.data["t_c" + st.check]);
  const fb = S.data["t_f" + st.check];
  if (!done && !filled(fb)) return h("div", { class: "tfb wait", text: "🙋 이 단계를 저장한 뒤 선생님 확인 " + "①②③"[st.check - 1] + "을 받아요. 선생님 한마디가 여기에 나타나요." });
  return h("div", { class: "tfb" },
    h("b", { text: "💬 선생님 확인 " + "①②③"[st.check - 1] + (done ? " · 확인 완료 👍" : " · 확인 전") }),
    filled(fb) ? h("p", { style: "margin:4px 0 0; white-space:pre-wrap", text: String(fb) }) : null);
}
function refBlock() {
  const keys = ["r1", "r2", "r3", "r4", "r5", "r6", "r7"];
  const have = keys.filter(function (k) { return filled(S.data[k]); });
  if (!have.length) return h("div", { class: "tfb wait", text: "🧩 3단계의 ①~⑦을 먼저 저장하면 여기에 불러올 수 있어요." });
  return h("details", { class: "ref", open: true },
    h("summary", { text: "🧩 3단계에서 내가 쓴 ①~⑦ 보기" }),
    h("ol", null, keys.map(function (k) { return h("li", { text: filled(S.data[k]) ? String(S.data[k]) : "(비어 있음)" }); })),
    h("button", { class: "btn ghost small", type: "button", text: "아래 칸에 이어 붙이기", onclick: function () {
      const ta = document.getElementById("f_para");
      if (filled(ta.value) && !confirm("이미 쓴 글이 있습니다. 지우고 ①~⑦을 다시 붙일까요?")) return;
      ta.value = have.map(function (k) { return String(S.data[k]).trim(); }).join(" ");
      S.data.para = ta.value; markDirty(); ta.focus();
    } }),
    h("p", { class: "hint", style: "margin:6px 0 0", text: "붙인 뒤에는 이음말을 넣고 어색한 곳을 다듬습니다." }));
}
function kcls(st) { return st.kind === "과제" ? "k-hw" : "k-cls"; }
function kindLegend() {
  return h("p", { class: "klegend" }, h("span", { class: "k-cls" }, "🏫 수업 시간에 해요"), h("span", { class: "k-hw" }, "🏠 집에서 해 오는 과제"));
}
function exBox(f) {
  if (!f.ex) return null;
  /* 휴대폰에서는 예시를 접어 두어 '내 답' 칸이 바로 보이게 하고, 태블릿·PC에서는 펼친다 */
  const wide = window.matchMedia("(min-width: 641px)").matches;
  return h("details", { class: "exbox", open: wide || null }, h("summary", null, h("span", { class: "exlabel", text: "예시" }), h("small", { text: wide ? "참고만 하고 내 말로 써요 · 누르면 접혀요" : "눌러서 예시 보기 · 참고만 해요" })),
    PEOPLE.map(function (p, i) {
      return f.ex[i] ? h("div", { class: "exrow" }, h("span", { class: "pchip", text: p[0] + " " + p[1] }), h("p", { text: f.ex[i] })) : null;
    }));
}
function peopleBox() {
  return h("div", { class: "people" }, h("b", { text: "예시에 나오는 친구들" }),
    PEOPLE.map(function (p) { return h("span", { class: "pchip" }, p[0] + " " + p[1], h("small", { text: " · " + p[2] })); }),
    h("small", { class: "pnote", text: "이해를 돕기 위해 지어낸 친구들이고, 예시 속 자료 내용도 형식을 보여 주려고 만든 것이에요." }));
}
function linksBox(compact) {
  const out = h("div", { class: "links" + (compact ? " compact" : "") }, h("h3", null, h("i", { class: "ico", "aria-hidden": "true", text: "🔗" }), compact ? "자료 찾는 곳 (새 창으로 열려요)" : "자료는 여기서 찾아요 (누르면 새 창으로 열려요)"));
  Object.keys(LINKS).forEach(function (sec) {
    out.append(h("div", { class: "lsec" }, h("p", { class: "lhead", text: sec }),
      h("ul", null, LINKS[sec].map(function (x) {
        const ext = !/^\//.test(x[1]);
        return h("li", null, h("a", { href: x[1], target: ext ? "_blank" : null, rel: ext ? "noopener" : null, text: x[0] + (ext ? " ↗" : " →") }), compact ? null : h("span", { text: x[2] }));
      }))));
  });
  return out;
}
const BLOOM = [
  ["1 기억", "사실 떠올리기", "간호사는 몇 시간씩 교대로 일할까?", "검색 한 번이면 끝나요"],
  ["2 이해", "뜻과 까닭 설명하기", "교대 근무란 무엇이고 병원은 왜 교대 근무를 할까?", "1학년 추천"],
  ["3 적용", "배운 것을 상황에 써 보기", "우리 가족이 밤 근무표대로 산다면 하루가 어떻게 바뀔까?", "1학년 추천"],
  ["4 분석", "원인과 관계 나누어 보기", "야간 근무는 간호사의 건강에 어떤 영향을 줄까?", "1학년 추천"],
  ["5 평가", "기준을 세워 판단하기", "지금의 교대 근무 방식은 간호사와 환자 모두에게 좋은 방식일까?", "도전"],
  ["6 창안", "새로운 것 만들기", "간호사의 피로를 줄이는 근무표를 내가 만든다면?", "다음 탐구로"]
];
function bloomBox() {
  return h("details", { class: "bloom" },
    h("summary", null, h("i", { class: "ico", "aria-hidden": "true", text: "🔭" }), "질문 수준 올려 보기 · 블룸의 여섯 수준", h("span", { class: "more", "aria-hidden": "true" })),
    h("p", { text: "같은 주제라도 질문을 어떻게 묻느냐에 따라 탐구의 깊이가 달라져요. 1학년은 2~4수준 질문이 알맞아요. 1수준 질문은 검색 한 번이면 끝나서 탐구가 짧아지고, 5~6수준은 다음 탐구에서 도전해 봐요." }),
    h("ol", { class: "blist" }, BLOOM.map(function (x) {
      return h("li", { class: /추천/.test(x[3]) ? "rec" : "" }, h("b", { text: x[0] }), h("span", { class: "bd", text: x[1] }), h("span", { class: "bq", text: "🩺 " + x[2] }), h("em", { text: x[3] }));
    })),
    h("p", { class: "hint", style: "margin:8px 0 0" }, "더 알아보기: ", h("a", { href: "/matrix/", text: "블룸 교과탐구활동 매트릭스 →" }),
      " 과목을 고르면 그 과목 성취기준에 맞는 탐구 활동과 '탐구 첫걸음' 예시(국어·수학·영어 등)를 볼 수 있어요."));
}
function collegeBox(open) {
  return h("details", { class: "college", open: open ? true : null },
    h("summary", null, h("i", { class: "ico", "aria-hidden": "true", text: "🎓" }), "이 활동, 대학은 어떻게 볼까요? (학생부종합전형)", h("span", { class: "more", "aria-hidden": "true" })),
    h("p", { text: "학생부종합전형에서 대학은 학교생활기록부를 읽고 크게 세 가지 역량을 살펴요. 여러 대학의 학생부종합전형 가이드북이 이 세 가지 틀로 평가 방법을 설명해요." }),
    h("div", { class: "cgrid" },
      h("div", null, h("b", { text: "📘 학업역량" }), h("p", { text: "배운 것을 스스로 더 알아보려는 태도와 탐구력" }), h("p", { class: "here", text: "이 활동에서는 → 질문을 세우고, 믿을 만한 자료로 답을 찾는 과정" })),
      h("div", null, h("b", { text: "🧭 진로역량" }), h("p", { text: "관심 분야를 탐색한 활동과 경험, 관련 과목을 고르려는 노력" }), h("p", { class: "here", text: "이 활동에서는 → 관심에서 출발한 질문, '더 배우고 싶은 과목'과 '다음 질문'" })),
      h("div", null, h("b", { text: "🤝 공동체역량" }), h("p", { text: "협업과 소통, 배려, 맡은 일을 끝까지 하는 성실함" }), h("p", { class: "here", text: "이 활동에서는 → 발표하고 질문에 답하기, 친구들과 의견 나누기, 기한 지켜 제출하기" }))),
    h("div", { class: "case" }, h("b", { text: "📝 학생부에는 이렇게 남을 수 있어요 (예시)" }),
      h("p", { text: "병원 실습 영상을 보고 간호사의 근무 환경에 관심을 가져 '야간 교대 근무는 간호사의 건강에 어떤 영향을 줄까'라는 질문을 스스로 세움. 직업 정보와 신문 기사를 찾아 내용을 자신의 말로 정리하고, 처음 예상과 달리 근무 제도의 문제이기도 하다는 점을 근거를 들어 발표함. 친구의 질문을 계기로 다른 교대 근무 직업과 비교하는 다음 탐구를 계획함." }),
      h("p", { class: "hint", style: "margin:6px 0 0", text: "어려운 지식을 많이 쓰는 것보다 '왜 궁금했고 → 어떻게 알아봤고 → 무엇이 달라졌는지'가 보이는 것이 중요해요. 학생부는 선생님이 실제로 본 활동만 기록해요." })),
    h("p", { class: "hint", style: "margin:10px 0 0" }, "더 알아보기: ",
      h("a", { href: "https://drive.google.com/file/d/1Xln5IVLgr7FpCeKdh7DBY4UTSKo5m1E3/view", target: "_blank", rel: "noopener", text: "2027 경희대 학생부종합 가이드북 ↗" }), " · ",
      h("a", { href: "/jinhak/", text: "진로진학부 추천 자료의 대학별 가이드북 →" }), " · ",
      h("a", { href: "https://snuarori.snu.ac.kr", target: "_blank", rel: "noopener", text: "서울대 웹진 아로리 ↗" })));
}
function linkHead() {
  return h("div", { class: "linkhead" },
    h("h3", null, h("i", { class: "ico", "aria-hidden": "true", text: "🔗" }), "이전 활동과 이어 보기", h("span", { class: "req lk", text: "선택 · 강력 추천" })),
    h("p", { text: "대학은 활동 하나보다 관심이 이어지는 흐름을 봐요. 예전 수업, 특강, 동아리, 독서에서 생긴 궁금증을 이번 탐구로 풀었다면 꼭 적어 두세요. 다른 과목에서 배운 개념과 이어 설명하면 더 좋아요." }),
    h("div", { class: "lkex" },
      h("p", null, h("b", { text: "이렇게 이어져요 " }), "~에 관심이 있어서 ~ 특강을 들었는데, 해결되지 않았던 궁금증을 이번에 알아보았다."),
      h("p", null, h("b", { text: "이렇게도 이어져요 " }), "○○ 과목 시간에 조사했던 ○○ 문제를 다른 과목의 ○○ 개념과 연결해 탐구해 보았다.")));
}
/* 선택·도전 칸은 접어 두고, 이미 쓴 내용이 있으면 펼친다. 인쇄할 때는 모두 펼친다 */
function foldBox(title, inner, open) {
  return h("details", { class: "fold", open: open || null },
    h("summary", null, h("span", { class: "ft", text: "🚀 " + title }), h("span", { class: "fs", text: open ? "쓴 내용 있음" : "선택 · 눌러서 펼치기" })), inner);
}
function blockEl(b) {
  if (b.t === "guide") return h("div", { class: "note" }, h("h3", null, h("i", { class: "ico", "aria-hidden": "true", text: b.title === "가이드" ? "🧭" : "📌" }), b.title), h("ul", null, b.items.map(function (x) { return h("li", { text: x }); })));
  if (b.t === "ex") return h("div", { class: "ex" }, h("h3", null, h("i", { class: "ico", "aria-hidden": "true", text: "👀" }), b.title), b.lines.map(function (l) { return h("p", null, l[0] ? h("b", { text: l[0] + "  " }) : null, l[1]); }));
  if (b.t === "warn") return h("div", { class: "warn" }, h("i", { class: "ico", "aria-hidden": "true", text: "🚫" }), b.text);
  if (b.t === "h") {
    const m = /^(.+?) · (.+)$/.exec(b.text);
    return h("h3", { class: "step" }, m ? [h("span", { class: "no", text: m[1] }), m[2]] : b.text, b.sub ? h("small", { text: b.sub }) : null);
  }
  if (b.t === "f" && b.challenge) return foldBox("도전 칸 · " + b.label, fieldEl(b), filled(S.data[b.key]));
  if (b.t === "f") return fieldEl(b);
  if (b.t === "card") {
    const ic = /자료 카드/.test(b.title) ? "🗂️" : /친구|피드백/.test(b.title) ? "🙋" : /평가/.test(b.title) ? "⭐" : "📝";
    const cardEl = h("div", { class: "card" }, h("h3", null, h("i", { class: "ico", "aria-hidden": "true", text: ic }), b.title), h("div", null, b.fields.map(fieldEl)));
    if (/\(선택/.test(b.title)) return foldBox(b.title.replace(/\s*\(.*$/, "") + " (선택)", cardEl, b.fields.some(function (f) { return filled(S.data[f.key]); }));
    return cardEl;
  }
  if (b.t === "ref") return refBlock();
  if (b.t === "people") return peopleBox();
  if (b.t === "link") return linkHead();
  if (b.t === "links") return linksBox(b.compact);
  if (b.t === "bloom") return bloomBox();
  if (b.t === "college") return collegeBox(true);
  return null;
}
function renderStudent() {
  if (CLOSED && !S.browse) return renderClosed();
  document.body.classList.add("has-bar");
  const st = STAGES.find(function (s) { return s.id === S.cur; });
  $app.className = "wrap";
  put($app, 
    h("div", { class: "top noprint" },
      h("h1", { text: "진로 빌드업 맵 탐구 보고서" }),
      S.browse ? h("span", { class: "who browse", text: "👀 둘러보기 중" }) : h("span", { class: "who", text: "🙂 " + S.id + " " + S.name }),
      h("button", { class: "btn ghost small", type: "button", text: "전체 보기·인쇄", onclick: async function () { if (S.dirty && !(await saveStage(true))) return; renderAll(); } }),
      S.browse ? h("button", { class: "btn ghost small", type: "button", text: "🏠 처음 화면으로", onclick: goHome }) : null,
      S.browse ? null : h("button", { class: "btn small" + (S.initial ? "" : " ghost"), type: "button", text: "🔑 비밀번호 바꾸기", onclick: changePin }),
      h("button", { class: "btn ghost small", type: "button", text: S.browse ? "🔑 로그인" : "나가기", onclick: function () {
        if (S.browse) return goLogin();
        if (S.dirty && !confirm("저장하지 않은 내용은 지워집니다. 그래도 나갈까요?")) return;
        leaveStudent();
      } })),
    demoBanner(),
    S.browse ? h("div", { class: "browsing" }, h("b", { text: "👀 둘러보기 중이에요." }),
      " 다섯 단계와 예시를 모두 볼 수 있고 칸에 써 볼 수도 있지만, 저장되지 않아요. 내 보고서를 쓰려면 ",
      h("button", { class: "linkbtn", type: "button", text: "로그인", onclick: goLogin }), "하고, 처음 소개로 돌아가려면 ",
      h("button", { class: "linkbtn", type: "button", text: "처음 화면으로", onclick: goHome }), " 가요.") : null,
    !S.browse && doneCount() === STAGES.length ? h("div", { class: "finish" }, h("img", { src: "img/done.svg?v=1", alt: "" }),
      h("div", null, h("b", { text: "🏁 다섯 정거장을 모두 지났어요!" }), h("span", { text: "보고서를 완성했어요. '전체 보기·인쇄'로 내 보고서를 한눈에 볼 수 있어요." }))) : null,
    h("div", { id: "prog", class: "prog" }),
    h("div", { id: "nav", class: "nav" }),
    h("div", { class: "panel stage c-" + st.id + " " + kcls(st) },
      h("div", { class: "shead" },
        h("span", { class: "big", "aria-hidden": "true", text: LOOK[st.id] }),
        h("span", { class: "tag" + (st.kind === "과제" ? " hw" : ""), text: st.badge + " · " + st.nick + (st.kind === "과제" ? " · 🏠 과제" : " · 🏫 수업") }),
        h("h2", { text: st.title }),
        h("p", null, h("b", { text: "🎯 목표 " }), st.goal + "  ·  ⏱ " + st.time),
        h("div", { class: "kband" }, st.kind === "과제"
          ? [h("b", { text: "🏠 집에서 해 오는 과제예요." }), " 다음 수업 전까지 이 단계를 채우고 💾 저장해요. 학교 컴퓨터실이나 휴대폰으로 해도 돼요."]
          : [h("b", { text: "🏫 수업 시간에 하는 단계예요." }), " 선생님 안내에 맞춰 함께 쓰고, 끝나기 전에 💾 저장해요."])),
      (function () {
        /* 맨 앞의 '가이드'와 예시 친구 소개는 '안내 더 보기'로 접는다 */
        let n = 0;
        while (n < st.blocks.length && ((st.blocks[n].t === "guide" && st.blocks[n].title === "가이드") || st.blocks[n].t === "people")) n++;
        return [levelsBox(st), teacherNote(st), moreInfo(st, st.blocks.slice(0, n))].concat(st.blocks.slice(n).map(blockEl));
      })(),
      S.browse ? null : stageEnd(st)),
    h("div", { id: "bar", class: "bar noprint" }));
  renderNav(); renderBar(); updReq();
  requestAnimationFrame(function () { document.querySelectorAll("textarea.grow").forEach(autoGrow); });
}
/* ---------- 인쇄: 머리말(제목·학생)·꼬리말(출력 일시·쪽수)은 @page 여백 칸에 넣는다 ---------- */
let PRINT_WHO = "";
function nowStr() {
  const d = new Date(), z = function (n) { return String(n).padStart(2, "0"); };
  return d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + ". " + z(d.getHours()) + ":" + z(d.getMinutes());
}
function setPrintMeta(who) {
  let el = document.getElementById("printmeta");
  if (!el) { el = h("style", { id: "printmeta" }); document.head.append(el); }
  const q = function (x) { return '"' + String(x).replace(/["\\\n]/g, " ") + '"'; };
  const small = "font-family: 'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif; font-size: 8.5pt; color: #555;";
  el.textContent = "@page { size: A4; margin: 17mm 14mm 16mm; " +
    "@top-left { content: " + q("진로 빌드업 맵 탐구 보고서 · 봉일천고 1학년") + "; " + small + " } " +
    "@top-right { content: " + q(who || "") + "; " + small + " } " +
    "@bottom-left { content: " + q("출력 " + nowStr() + " · 봉일천고등학교 진로진학부") + "; " + small + " } " +
    "@bottom-right { content: counter(page) \" / \" counter(pages) \" 쪽\"; " + small + " } }";
}
window.addEventListener("beforeprint", function () {
  setPrintMeta(PRINT_WHO || (S.id ? S.id + " " + S.name : ""));
  document.querySelectorAll(".pdate").forEach(function (e) { e.textContent = nowStr(); });
});
function sheet(rec, teacher) {
  const stages = STAGES.map(function (st) { return st.badge + " " + STATUS[stageStatus(rec, st)][0]; }).join("  ");
  const sec = h("section", { class: "sheet" },
    h("h2", { style: "margin:0 0 4px; font-size:1.3rem", text: "📘 진로 빌드업 맵 탐구 보고서" }),
    h("table", { class: "ptab" },
      h("tr", null, h("th", { text: "학번" }), h("td", { text: rec.id || "" }), h("th", { text: "이름" }), h("td", { text: rec.name || "" })),
      h("tr", null, h("th", { text: "관심 진로" }), h("td", { text: rec.career || "" }), h("th", { text: "출력 일시" }), h("td", { class: "pdate", text: nowStr() })),
      h("tr", null, h("th", { text: "탐구 질문" }), h("td", { colspan: "3", text: rec.question || "" })),
      h("tr", null, h("th", { text: "진행" }), h("td", { colspan: "3", text: stages }))),
    answersView(rec));
  if (teacher) {
    const lines = [1, 2, 3].map(function (n) {
      return h("p", null, h("b", { text: "확인 " + "①②③"[n - 1] + " " }), (filled(rec["t_c" + n]) ? "확인" : "—") + (filled(rec["t_f" + n]) ? " · " + rec["t_f" + n] : ""));
    });
    sec.append(h("div", { class: "tview" }, h("p", null, h("b", { text: "선생님 기록" })), lines,
      rubText(rec) ? h("p", null, h("b", { text: "기준표 " }), rubText(rec)) : null,
      filled(rec.t_memo) ? h("p", null, h("b", { text: "관찰 메모 " }), String(rec.t_memo)) : null));
  }
  return sec;
}
function renderPrint(recs, who, back, teacher) {
  PRINT_WHO = who;
  document.body.classList.remove("has-bar");
  window.scrollTo(0, 0);
  put($app,
    h("div", { class: "top noprint" },
      h("h1", { text: "📖 보고서 미리보기" + (recs.length > 1 ? " (" + recs.length + "명)" : "") }),
      h("button", { class: "btn small", type: "button", text: "🖨️ 인쇄", onclick: function () { setPrintMeta(who); window.print(); } }),
      h("button", { class: "btn ghost small", type: "button", text: "돌아가기", onclick: function () { PRINT_WHO = ""; back(); } })),
    h("p", { class: "hint noprint", text: "인쇄하면 쪽마다 위에 보고서 이름과 학생, 아래에 출력 일시와 쪽수가 들어가요. 인쇄 창의 '머리글과 바닥글'은 끄면 깔끔해요. 학생마다 새 쪽에서 시작해요." }),
    h("div", { class: "panel" }, recs.map(function (r) { return sheet(r, teacher); })));
}
function renderAll() {
  const rec = Object.assign({}, S.data, { id: S.id || "둘러보기", name: S.name || "" });
  renderPrint([rec], S.browse ? "둘러보기" : S.id + " " + S.name, renderStudent, false);
}
window.addEventListener("beforeunload", function (e) { if (!CLOSED && (S.dirty || pendGet()) && !S.browse) { e.preventDefault(); e.returnValue = ""; } });

/* ============================================================
   교사 화면
   ============================================================ */
const T = { pw: "", rows: [], cls: "", tab: "status", sel: "", idle: null, sample: 0, meta: {}, partial: false, all: false, todo: false, skew: 0 };
/* 교사 화면을 30분 동안 쓰지 않으면 비밀번호를 지우고 로그인 화면으로 돌아간다 */
function teacherLogout(msg) {
  closeDetail(true);
  T.pw = ""; T.rows = []; T.sel = ""; T.meta = {}; T.partial = T.all = false; clearTimeout(T.idle);
  if (location.hash === "#teacher") renderTeacherLogin();
  if (msg) toast(msg);
}
function touchTeacher() {
  if (!T.pw) return;
  clearTimeout(T.idle);
  T.idle = setTimeout(function () { teacherLogout("30분 동안 쓰지 않아 선생님 화면에서 로그아웃했어요."); }, 30 * 60000);
}
["click", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { if (location.hash === "#teacher") touchTeacher(); }, true); });
function clsOf(id) { return String(id).slice(0, -2); }
function clsName(c) { return c.length >= 2 ? c[0] + "학년 " + Number(c.slice(1)) + "반" : c + "반"; }

function renderTeacherLogin() {
  document.body.classList.remove("has-bar");
  $app.className = "wrap";
  const pw = h("input", { type: "password", id: "tpw", autocomplete: "off" });
  const go = h("button", { class: "btn", type: "submit", style: "width:100%", text: "들어가기" });
  put($app,
    h("div", { class: "tlogin" },
    h("div", { class: "lock", "aria-hidden": "true", text: "🔐" }),
    h("h1", { text: "탐구 보고서 · 선생님용" }),
    h("p", { class: "hint", text: "제출 현황, 확인·피드백, 평가 기록, 완성 예시, 백업·초기화를 다루는 화면이에요." }),
    DEMO ? h("div", { class: "demo" }, h("b", { text: "미리보기 모드 " }), "교사 비밀번호는 demo 입니다. 이 기기에서 학생 화면으로 입력한 내용만 보입니다.") : null,
    h("form", { class: "panel", onsubmit: async function (ev) {
      ev.preventDefault(); go.disabled = true;
      try { T.pw = pw.value; await loadRows(); touchTeacher(); renderTeacher(); }
      catch (e) { T.pw = ""; toast(e.message, true); go.disabled = false; }
    } }, h("label", { class: "fl", for: "tpw", text: "교사 비밀번호" }), pw, h("div", { style: "margin-top:16px" }, go)),
    h("p", { class: "hint", style: "margin-top:12px", text: "학생 앞에서 비밀번호를 입력하지 마세요. 30분 동안 쓰지 않으면 자동으로 로그아웃돼요." })));
}
/* 학생이 많으면(서버 기준 120명 초과) 반 단위로 불러온다 */
async function loadRows() {
  const req = { action: "teacher_list", tpw: T.pw };
  if (T.partial && T.cls) req.cls = T.cls;
  if (T.all) req.all = true;
  let out = await api(req);
  if (out.partial) {
    T.partial = true;
    const cs = Object.keys(out.classes || {}).sort();
    if (!T.cls || cs.indexOf(T.cls) < 0) T.cls = cs[0] || "";
    if (T.cls) out = await api({ action: "teacher_list", tpw: T.pw, cls: T.cls });
  }
  T.meta = out;
  T.skew = out.now ? out.now - Date.now() : 0;
  T.rows = (out.rows || []).map(function (r) { const o = {}; for (const k in r) o[k] = r[k] == null ? "" : r[k]; o.id = String(o.id); return o; });
}
function classList() {
  const m = T.meta.classes || {};
  T.rows.forEach(function (r) { const c = clsOf(r.id); if (!(c in m)) m[c] = 0; });
  return Object.keys(m).sort().map(function (c) { return [c, m[c] || T.rows.filter(function (r) { return clsOf(r.id) === c; }).length]; });
}
/* 저장했는데 선생님 확인을 아직 안 한 단계가 있는 학생 */
function needsCheck(r) { return STAGES.some(function (st) { return st.check && filled(r[st.id]) && !filled(r["t_c" + st.check]); }); }
function isLocked(r) {
  const mf = T.meta.maxFails || 10, lm = T.meta.lockMinutes || 5;
  return Number(r.fails) >= mf && (Date.now() + T.skew - Number(r.lockt)) < lm * 60000;
}
function shownRows() {
  const rs = T.rows.filter(function (r) { return (!T.cls || clsOf(r.id) === T.cls) && (!T.todo || T.tab !== "status" || needsCheck(r)); });
  return sortRows(rs);
}
/* 정렬: 표 머리글을 누르거나 '정렬' 목록에서 고른다. 같으면 학번 순 */
const SORTS = [
  ["id", "학번 순", 1], ["done", "완성한 단계 많은 순", -1], ["chk", "교사 확인 많은 순", -1], ["unchk", "확인할 단계 많은 순", -1],
  ["q", "탐구 질문 입력 순 (먼저 쓴 학생부터)", 1], ["upd", "최근 저장 순", -1], ["name", "이름 순", 1]
];
function rowDone(r) { return STAGES.filter(function (st) { return stageStatus(r, st) === 2; }).length; }
function progScore(r) { return STAGES.reduce(function (a, st) { return a + stageStatus(r, st); }, 0); }
function chkCount(r) { return [1, 2, 3].filter(function (n) { return filled(r["t_c" + n]); }).length; }
function unchkCount(r) { return STAGES.filter(function (st) { return st.check && filled(r[st.id]) && !filled(r["t_c" + st.check]); }).length; }
function sortVal(r, k) {
  if (k === "done") return rowDone(r) * 100 + progScore(r);
  if (k === "chk") return chkCount(r);
  if (k === "unchk") return unchkCount(r);
  if (k === "q") return filled(r.question) ? String(r.s1 || "9999") : "";   /* 질문을 쓴 학생만 1단계 저장 시각 순, 안 쓴 학생은 맨 뒤 */
  if (k === "upd") return String(r.updated || "");
  if (/^s\d$/.test(k)) return stageStatus(r, STAGES.find(function (st) { return st.id === k; }));
  return String(r[k] || "");
}
function sortRows(rs) {
  const k = T.sortK || "id", dir = T.sortD || 1;
  return rs.slice().sort(function (a, b) {
    let x = sortVal(a, k), y = sortVal(b, k);
    if (k === "q") { if (!x !== !y) return x ? -1 : 1; }
    if (x !== y) return (x < y ? -1 : 1) * dir;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
function setSort(k, dir) {
  if (dir == null) {
    const def = (SORTS.find(function (x) { return x[0] === k; }) || [0, 0, /^s\d$/.test(k) ? -1 : 1])[2];
    dir = T.sortK === k ? -(T.sortD || def) : def;
  }
  T.sortK = k; T.sortD = dir; renderTeacher();
}
function renderTeacher() {
  document.body.classList.remove("has-bar");
  if (DM.el && T.tab !== "status") closeDetail(true);
  $app.className = "wrap wide";
  const classes = classList();
  if (T.cls && !classes.some(function (c) { return c[0] === T.cls; })) T.cls = "";
  const total = T.meta.total != null ? T.meta.total : T.rows.length;
  const sel = h("select", { "aria-label": "반 고르기", onchange: async function () {
    const v = sel.value;
    if (T.partial && !v && !confirm("학생이 " + total + "명이라 전체를 불러오면 느릴 수 있어요. 불러올까요?")) { sel.value = T.cls; return; }
    T.cls = v; T.sel = ""; T.all = T.partial && !v;
    if (T.partial) { sel.disabled = true; try { await loadRows(); } catch (e) { toast(e.message, true); } }
    renderTeacher();
  } },
    h("option", { value: "", text: "전체 (" + total + "명)" + (T.partial ? " · 느릴 수 있음" : "") }),
    classes.map(function (c) { return h("option", { value: c[0], text: clsName(c[0]) + " (" + c[1] + "명)" }); }));
  sel.value = T.cls;
  const sortSel = h("select", { "aria-label": "정렬", class: "sortsel", onchange: function () { const x = SORTS.find(function (y) { return y[0] === sortSel.value; }); setSort(x[0], x[2]); } },
    SORTS.map(function (x) { return h("option", { value: x[0], text: "↕ " + x[1] }); }),
    SORTS.some(function (x) { return x[0] === (T.sortK || "id"); }) ? null : h("option", { value: T.sortK, text: "↕ 표 머리글 기준" }));
  sortSel.value = T.sortK || "id";
  const todo = h("label", { class: "todo" }, h("input", { type: "checkbox", checked: T.todo || null, onchange: function (e) { T.todo = e.target.checked; T.sel = ""; renderTeacher(); } }), " 확인 안 한 학생만");
  const tabBtn = function (id, label) { return h("button", { type: "button", role: "tab", "aria-selected": T.tab === id ? "true" : "false", text: label, onclick: function () { T.tab = id; renderTeacher(); } }); };
  put($app, 
    h("div", { class: "top" }, h("h1", { text: "탐구 보고서 · 선생님용" }),
      h("button", { class: "btn ghost small", type: "button", text: "로그아웃", onclick: function () { teacherLogout("로그아웃했어요."); } }),
      h("button", { class: "btn ghost small", type: "button", text: "새로 고침", onclick: async function () { try { await loadRows(); renderTeacher(); toast("새로 불러왔습니다."); } catch (e) { toast(e.message, true); } } })),
    DEMO ? h("div", { class: "demo" }, h("b", { text: "미리보기 모드 " }), "이 기기에 저장된 연습 자료입니다.") : null,
    !DEMO && T.meta.roster === 0 ? h("div", { class: "warnbox", role: "alert" }, h("b", { text: "⚠️ '명단' 시트가 비어 있어요. " }), "지금은 학번과 이름만 알면 누구나 가입할 수 있어요. 구글 시트의 '명단' 시트에 학생 학번·이름을 넣어 두면 명단에 있는 학생만 들어올 수 있어요.") : null,
    h("div", { class: "tools" }, (T.tab === "sample" || T.tab === "admin") ? null : sel, T.tab === "status" ? todo : null, (T.tab === "status" || T.tab === "summary") ? sortSel : null,
      h("div", { class: "tabs", role: "tablist" }, tabBtn("status", "제출 현황·확인"), tabBtn("summary", "학생부 작성용 요약"), tabBtn("sample", "📚 완성 예시"), tabBtn("admin", "⚙️ 관리")),
      (T.tab === "status" || T.tab === "summary") && shownRows().length ? h("button", { class: "btn ghost small", type: "button", text: "🖨️ 보이는 학생 모두 인쇄 (" + shownRows().length + "명)", onclick: function () {
        const rs = shownRows(); renderPrint(rs, (T.cls ? clsName(T.cls) : "전체") + " " + rs.length + "명", renderTeacher, true);
      } }) : null),
    T.tab === "status" ? statusTab() : T.tab === "summary" ? summaryTab() : T.tab === "sample" ? sampleTab() : adminTab());
}
/* 정렬 머리글 */
function sth(k, label, cls, span) {
  const on = (T.sortK || "id") === k, dir = T.sortD || 1;
  return h("th", { class: cls || null, colspan: span ? String(span) : null, "aria-sort": on ? (dir > 0 ? "ascending" : "descending") : "none" },
    h("button", { type: "button", class: "sortb" + (on ? " on" : ""), title: "눌러서 정렬 (한 번 더 누르면 반대로)", onclick: function () { setSort(k); } },
      label, h("span", { class: "arr", "aria-hidden": "true", text: on ? (dir > 0 ? " ▲" : " ▼") : " ↕" })));
}
function statusTab() {
  const rows = shownRows();
  if (!rows.length) return h("div", { class: "panel", text: T.todo ? "확인할 학생이 없어요. 👍" : "아직 접속한 학생이 없습니다." });
  const locked = rows.filter(isLocked);
  const tb = h("tbody");
  rows.forEach(function (r) {
    const tr = h("tr", { class: "row" + (r.id === T.sel ? " sel" : ""), tabindex: "0", "data-id": r.id, onclick: function () { openDetail(r.id); },
      onkeydown: function (e) { if (e.key === "Enter") tr.click(); } },
      h("td", { class: "l", text: r.id }), h("td", { class: "l" }, r.name, isLocked(r) ? h("span", { class: "lockb", title: "비밀번호를 여러 번 틀려 잠김", text: "🔒 잠김" }) : null),
      h("td", { class: "done" }, h("b", { text: rowDone(r) }), "/" + STAGES.length),
      STAGES.map(function (st) { const s = stageStatus(r, st); return h("td", { class: "s" + s, title: STATUS[s][1], text: STATUS[s][0] + " " + STATUS[s][1] }); }),
      [1, 2, 3].map(function (n) { return h("td", { class: filled(r["t_c" + n]) ? "s2" : "s0", text: filled(r["t_c" + n]) ? "확인" : "—" }); }),
      h("td", { class: "q", text: filled(r.question) ? String(r.question) : "" }));
    tb.append(tr);
  });
  const done = STAGES.map(function (st) { return rows.filter(function (r) { return stageStatus(r, st) === 2; }).length; });
  const out = h("div", null,
    locked.length ? h("div", { class: "warnbox", role: "status" }, h("b", { text: "🔒 잠긴 학생 " + locked.length + "명 (" + locked.map(function (r) { return r.name; }).join(", ") + ") " }),
      (T.meta.lockMinutes || 5) + "분 뒤 저절로 풀려요. 바로 풀려면 학생 줄을 눌러 '학생 비밀번호 초기화'를 누르세요.") : null,
    h("div", { class: "panel" },
      h("div", { class: "tblwrap" }, h("table", { class: "st" },
        h("thead", null, h("tr", null, sth("id", "학번", "l"), sth("name", "이름", "l"), sth("done", "완성", ""),
          STAGES.map(function (st, i) { return sth(st.id, [h("span", { class: "em", "aria-hidden": "true", text: LOOK[st.id] }), st.nick, h("br"), st.badge + " " + st.kind + " (" + done[i] + "/" + rows.length + ")"], ""); }),
          sth("chk", "교사 확인", "", 3), sth("q", "탐구 질문", "l"))),
        tb)),
      h("p", { class: "legend", text: "● 완료: 저장했고 필수 칸을 모두 채움 · ◐ 작성 중 · ○ 아직.  표 머리글을 누르면 정렬돼요(한 번 더 누르면 반대로).  학생 줄을 누르면 창이 열려 왼쪽에 학생 보고서, 오른쪽에 확인·피드백 칸이 나옵니다." })));
  return out;
}
/* ---------- 학생 상세 창(팝업): 왼쪽 학생 보고서, 오른쪽 교사 확인·피드백 ----------
   학생이 쓴 칸은 읽기만 하고, 저장하는 것은 교사 칸(t_로 시작)뿐이다 */
const DM = { el: null, dirty: false, id: "", ret: null };
function openDetail(id) {
  const r = T.rows.find(function (x) { return x.id === id; });
  if (!r) return;
  if (!DM.el) DM.ret = document.activeElement;
  closeDetail(true);
  T.sel = id;
  document.querySelectorAll("table.st tr.row").forEach(function (tr) { tr.classList.toggle("sel", tr.dataset.id === id); });
  DM.id = id; DM.dirty = false;
  DM.el = detailModal(r);
  document.body.append(DM.el);
  document.body.classList.add("modal-open");
  const f = DM.el.querySelector(".dm-close"); if (f) f.focus();
}
function closeDetail(force) {
  if (!DM.el) return true;
  if (!force && DM.dirty && !confirm("저장하지 않은 확인·피드백이 있어요. 저장하지 않고 닫을까요?")) return false;
  DM.el.remove(); DM.el = null; DM.dirty = false;
  document.body.classList.remove("modal-open");
  if (!force) {
    const tr = document.querySelector('table.st tr.row[data-id="' + DM.id + '"]');
    const back = tr || DM.ret;
    if (back && back.focus) back.focus();
  }
  return true;
}
document.addEventListener("keydown", function (e) {
  if (!DM.el) return;
  if (e.key === "Escape") { e.preventDefault(); closeDetail(false); }
  else if (e.key === "Tab") {           /* 창 안에서만 포커스가 돌게 */
    const fs = Array.from(DM.el.querySelectorAll("button, textarea, input, select, a[href], [tabindex='0']")).filter(function (x) { return !x.disabled && x.offsetParent !== null; });
    if (!fs.length) return;
    const a = fs[0], z = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
/* 학생부 작성용 요약(학생이 쓴 칸만)과 AI 평가 요청문 */
function sumItems(r) { return SUM.filter(function (x) { return !/^t_/.test(x[1]) && filled(r[x[1]]); }); }
/* 기준마다 근거가 되는 단계(그 단계가 아직이면 AI에게 '평가 보류'로 하라고 알린다) */
const RUB_STAGE = { t_r1: ["s1"], t_r2: ["s2"], t_r3: ["s3"], t_r4: ["s3", "s4"], t_r5: ["s5"] };
function aiPrompt(r) {
  const lines = sumItems(r).map(function (x) { return "- " + x[0] + ": " + String(r[x[1]]).replace(/\s+/g, " ").trim(); });
  const stName = function (id) { const st = STAGES.find(function (x) { return x.id === id; }); return st.badge + "(" + st.nick + ")"; };
  const prog = STAGES.map(function (st) {
    const s = stageStatus(r, st);
    return "- " + st.badge + " " + st.nick + ": " + ["아직 안 함", "쓰는 중(필수 칸이 비어 있음)", "완료"][s];
  });
  const rubLines = RUBRIC.map(function (x) {
    const need = RUB_STAGE[x[0]] || [];
    const ready = need.some(function (id) { return stageStatus(r, STAGES.find(function (s) { return s.id === id; })) > 0; });
    return "- " + x[1] + " (근거 단계: " + need.map(stName).join(", ") + ")" + (ready ? "" : " → 이 단계가 아직이므로 '평가 보류'로 쓰기");
  });
  return [
    "다음은 고등학교 1학년 학생이 '진로 빌드업 맵' 탐구 활동(관심에서 질문 만들기 → 자료 찾기 → 답 정리 → 글쓰기 → 발표·성찰)에서 쓴 보고서 요약입니다.",
    "학생 이름과 학번은 뺐습니다. 아래 내용에 있는 사실만 근거로, 없는 활동을 지어내지 말고 평가해 주세요.",
    "",
    "[단계별 진행 상태]", prog.join("\n"),
    "",
    "[학생이 쓴 내용]", lines.join("\n") || "- (아직 쓴 내용 없음)",
    "",
    "[평가 기준] 각 항목을 잘함 / 보통 / 노력 필요 / 평가 보류 중 하나로 고르고 근거를 한 문장으로. 근거 단계가 '아직 안 함'이면 반드시 '평가 보류'로 쓰고, '쓰는 중'이면 지금까지 쓴 내용만으로 평가하되 그렇다고 밝혀 주세요:",
    rubLines.join("\n"),
    "",
    "[출력 형식]",
    "1. 기준별 평가와 근거",
    "2. 잘한 점 2가지, 보완하면 좋을 점 2가지 (학생에게 건넬 수 있는 친절한 말투)",
    "3. 진로활동 특기사항 초안 (250자 안팎, '~함'체, 동기 → 질문 → 과정 → 배운 점 → 후속 순서, 평가어보다 한 일을 드러내는 동사 위주). 아직 하지 않은 단계의 내용(과정·배운 점 등)은 쓰지 말고, 계획은 계획으로만 쓰기",
    "4. 학생부 기재 시 주의할 점 (사실 확인이 필요한 부분)"
  ].join("\n");
}
function sumBox(r) {
  const items = sumItems(r);
  const ai = h("button", { class: "btn ghost small", type: "button", text: "🤖 AI 평가 요청문 복사", title: "이름·학번을 뺀 요약과 평가 기준을 묶어 복사해요. Claude 같은 AI 대화창에 붙여 넣으면 평가와 특기사항 초안을 받아 볼 수 있어요.",
    onclick: async function () {
      try { await navigator.clipboard.writeText(aiPrompt(r)); toast("복사했어요. AI 대화창에 붙여 넣으세요. 결과는 꼭 확인한 뒤 써 주세요."); }
      catch (e) { toast("복사하지 못했어요.", true); }
    } });
  return h("details", { class: "dm-sum", open: true },
    h("summary", null, h("span", { text: "📋 학생부 작성용 요약" }), h("small", { text: items.length ? " 학생이 쓴 칸 " + items.length + "개" : " 아직 요약할 내용이 없어요" })),
    items.length ? h("dl", null, [].concat.apply([], items.map(function (x) { return [h("dt", { text: x[0] }), h("dd", { text: String(r[x[1]]) })]; }))) : null,
    h("div", { class: "dm-sumtools" }, ai,
      h("span", { class: "hint", text: "AI 평가는 참고용이에요. 이름·학번은 빼고 복사돼요." })));
}
function neighbour(id, step) {
  const rs = shownRows(), i = rs.findIndex(function (x) { return x.id === id; });
  return rs[i + step] || null;
}
function detailModal(r) {
  const inputs = {};
  const dirty = function () { DM.dirty = true; st.textContent = "✋ 저장 안 됨"; st.className = "dm-state dirty"; };
  /* 왼쪽: 학생 보고서 */
  const view = answersView(r);
  const heads = view.querySelectorAll("h3");
  const goStageView = function (i) { const t = heads[i]; if (t) left.scrollTo({ top: t.offsetTop - left.offsetTop - 8, behavior: "smooth" }); };
  const jump = h("div", { class: "dm-jump" }, STAGES.map(function (st, i) {
    const s = stageStatus(r, st);
    return h("button", { type: "button", class: "s" + s, title: STATUS[s][1], onclick: function () { goStageView(i); } }, LOOK[st.id] + " " + st.badge, h("small", { text: " " + STATUS[s][0] }));
  }));
  const left = h("section", { class: "dm-left", "aria-label": "학생이 쓴 보고서", tabindex: "0" }, sumBox(r), view);
  /* 오른쪽: 교사 확인·피드백 */
  const CHK = [[1, 0, "1단계 질문"], [2, 2, "3단계 자료·근거"], [3, 4, "5단계 최종"]];
  const right = h("section", { class: "dm-right", "aria-label": "교사 확인과 피드백" });
  right.append(h("h3", { class: "dm-h", text: "✅ 단계 확인 · 학생에게 보이는 한마디" }));
  CHK.forEach(function (x) {
    const n = x[0];
    const c = h("input", { type: "checkbox", id: "tc" + n, onchange: dirty }); c.checked = filled(r["t_c" + n]);
    const f = h("textarea", { rows: 2, maxlength: "500", "aria-label": "확인 " + n + " 피드백", oninput: dirty }); f.value = r["t_f" + n] || "";
    inputs["t_c" + n] = function () { return c.checked ? "확인" : ""; };
    inputs["t_f" + n] = function () { return f.value; };
    right.append(h("div", { class: "dm-chk c-" + STAGES[x[1]].id },
      h("div", { class: "chk" }, c, h("label", { for: "tc" + n, text: "확인 " + "①②③"[n - 1] + " · " + x[2] }),
        h("button", { class: "linkbtn", type: "button", text: "← 학생 답 보기", onclick: function () { goStageView(x[1]); } })),
      f));
  });
  right.append(h("h3", { class: "dm-h", text: "📊 평가 기준표 · 학생에게 보이지 않음" }));
  const rub = h("div", { class: "rub" });
  RUBRIC.forEach(function (x) {
    const sg = segEl(LEVELS, r[x[0]] || "", dirty, x[1]);
    inputs[x[0]] = function () { return sg.dataset.v; };
    rub.append(h("span", { text: x[1] }), sg);
  });
  const memo = h("textarea", { rows: 4, maxlength: "1500", id: "tmemo", oninput: dirty }); memo.value = r.t_memo || "";
  inputs.t_memo = function () { return memo.value; };
  const note = h("textarea", { rows: 7, maxlength: "1000", id: "tnote" }); note.value = r.t_note || "";
  const cnt = h("span", { class: "cnt" });
  const upd = function () { const n = note.value.length; cnt.textContent = n + "자 / 진로활동 특기사항 전체 " + NOTE_LIMIT + "자"; cnt.className = "cnt" + (n > NOTE_LIMIT ? " over" : ""); };
  note.addEventListener("input", function () { upd(); dirty(); }); upd();
  inputs.t_note = function () { return note.value; };
  right.append(rub,
    h("h3", { class: "dm-h" }, h("label", { for: "tmemo", text: "📝 관찰 메모 · 학생에게 보이지 않음" })),
    h("p", { class: "hint", text: "발표 때 본 모습, 질문을 바꾼 과정 등 학생부에 쓸 사실을 적어 둡니다." }), memo,
    h("h3", { class: "dm-h" }, h("label", { for: "tnote", text: "✍️ 특기사항 초안 · 학생에게 보이지 않음" })),
    h("p", { class: "hint" }, "동기 → 질문 → 과정 → 배운 점 → 후속 순서로 써요. ", h("button", { class: "linkbtn", type: "button", text: "완성 예시 보기", onclick: function () { if (!closeDetail(false)) return; T.tab = "sample"; renderTeacher(); window.scrollTo(0, 0); } })),
    note, cnt);
  /* 저장 */
  const st = h("span", { class: "dm-state", role: "status", text: "" });
  const doSave = async function () {
    const data = {}; for (const k in inputs) data[k] = inputs[k]();
    btns.forEach(function (b) { b.disabled = true; });
    try {
      await api({ action: "teacher_save", tpw: T.pw, id: r.id, data: data });
      Object.assign(r, data); DM.dirty = false;
      st.textContent = "✅ 저장했어요 · " + nowStr().slice(-5); st.className = "dm-state ok";
      if (T.tab === "status") { const y = window.scrollY; renderTeacher(); window.scrollTo(0, y); document.querySelectorAll("table.st tr.row").forEach(function (tr) { tr.classList.toggle("sel", tr.dataset.id === r.id); }); }
      return true;
    } catch (e) { toast(e.message, true); return false; }
    finally { btns.forEach(function (b) { b.disabled = false; }); }
  };
  const next = neighbour(r.id, 1), prev = neighbour(r.id, -1);
  const save = h("button", { class: "btn", type: "button", text: "💾 저장", onclick: async function () { if (await doSave()) toast(r.name + " 저장했습니다."); } });
  const saveNext = next ? h("button", { class: "btn ghost", type: "button", text: "💾 저장하고 다음 학생 → " + next.name, onclick: async function () { if (await doSave()) openDetail(next.id); } }) : null;
  const btns = [save, saveNext].filter(Boolean);
  const move = function (o) { return function () { if (o && closeDetail(false)) openDetail(o.id); }; };
  const reset = h("button", { class: "btn danger small", type: "button", text: "비밀번호 초기화", onclick: async function () {
    if (!confirm(r.name + " 학생의 비밀번호를 초기화할까요? 명단에 생년월일이 있으면 생년월일(월일 4자리)로 다시 들어오고, 없으면 학생이 다음에 들어올 때 새 비밀번호를 정합니다. 보고서 내용은 그대로입니다.")) return;
    try { await api({ action: "teacher_reset", tpw: T.pw, id: r.id }); toast("초기화했습니다. 학생에게 생년월일 4자리(명단에 있으면)로 들어와 비밀번호를 바꾸라고 알려 주세요."); }
    catch (e) { toast(e.message, true); }
  } });
  /* 가운데 경계를 끌어 좌우 너비를 바꾼다(키보드 ←→도 가능). 비율은 이 기기에 기억 */
  const body = h("div", { class: "dm-body" });
  const setRatio = function (v) { v = Math.max(.3, Math.min(.75, v)); body.style.setProperty("--split", (v * 100).toFixed(1) + "%"); store("bum_split", v); split.setAttribute("aria-valuenow", Math.round(v * 100)); };
  const split = h("div", { class: "dm-split", role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": "왼쪽·오른쪽 너비 조절", "aria-valuemin": "30", "aria-valuemax": "75",
    onkeydown: function (e) { const v = Number(store("bum_split")) || .58; if (e.key === "ArrowLeft") { e.preventDefault(); setRatio(v - .03); } if (e.key === "ArrowRight") { e.preventDefault(); setRatio(v + .03); } },
    onpointerdown: function (e) {
      e.preventDefault(); split.setPointerCapture(e.pointerId); body.classList.add("dragging");
      const mv = function (ev) { const b = body.getBoundingClientRect(); setRatio((ev.clientX - b.left) / b.width); };
      const up = function () { split.removeEventListener("pointermove", mv); split.removeEventListener("pointerup", up); body.classList.remove("dragging"); };
      split.addEventListener("pointermove", mv); split.addEventListener("pointerup", up);
    } });
  body.append(left, split, right);
  setRatio(Number(store("bum_split")) || .58);
  const rowsN = shownRows(), pos = rowsN.findIndex(function (x) { return x.id === r.id; });
  return h("div", { class: "dm-back", onclick: function (e) { if (e.target === e.currentTarget) closeDetail(false); } },
    h("div", { class: "dm", role: "dialog", "aria-modal": "true", "aria-labelledby": "dm-title" },
      h("div", { class: "dm-head" },
        h("h2", { id: "dm-title" }, r.id + " " + r.name, isLocked(r) ? h("span", { class: "lockb", text: "🔒 잠김" }) : null,
          h("small", { text: (pos + 1) + " / " + rowsN.length + "명" })),
        jump,
        h("div", { class: "dm-tools" },
          h("button", { class: "btn ghost small", type: "button", text: "‹ 이전", disabled: !prev || null, "aria-label": "이전 학생", onclick: move(prev) }),
          h("button", { class: "btn ghost small", type: "button", text: "다음 ›", disabled: !next || null, "aria-label": "다음 학생", onclick: move(next) }),
          h("button", { class: "btn ghost small", type: "button", text: "🖨️ 인쇄", onclick: function () { if (!closeDetail(false)) return; renderPrint([r], r.id + " " + r.name, renderTeacher, true); } }),
          reset,
          h("button", { class: "btn ghost small dm-close", type: "button", text: "✕ 닫기", "aria-label": "창 닫기 (Esc)", onclick: function () { closeDetail(false); } }))),
      body,
      h("div", { class: "dm-foot" }, st, h("div", { class: "dm-btns" }, saveNext, save))));
}
const SUM = [["관심 진로", "career"], ["질문", "question"], ["고른 이유", "reason"],
  ["🔗 이어진 활동", "lk_type"], ["🔗 그 활동에서 한 일", "lk_what"], ["🔗 남은 궁금증·이어진 점", "lk_q"], ["🔗 다른 과목 개념 연결", "lk_sub"], ["찾은 답", "r2"], ["근거 1", "r3"], ["근거 2", "r4"], ["처음 예상과 비교", "r5"], ["내 생각", "r6"],
  ["달라진 생각", "v2"], ["관련 학과·직업", "v4"], ["더 배우고 싶은 과목", "v5"], ["다음 질문", "v6"], ["도전: 다른 의견·한계", "r8"], ["도전: 다음 탐구 계획", "v7"], ["관찰 메모", "t_memo"], ["특기사항 초안", "t_note"]];
function rubText(r) { return RUBRIC.map(function (x) { return filled(r[x[0]]) ? x[1] + " " + r[x[0]] : ""; }).filter(Boolean).join(" · "); }
function noteView(sm) {
  const total = sm.note.map(function (x) { return x[0]; }).join("").length;
  return h("div", { class: "notebox" },
    h("div", { class: "nhead" }, h("b", { text: "✍️ 진로활동 특기사항 예시" }), h("span", { class: "cnt", text: total + "자 (진로활동 특기사항 전체 " + NOTE_LIMIT + "자 가운데 이 활동 몫)" })),
    h("p", { class: "ntext" }, sm.note.map(function (x) {
      return x[1] ? h("mark", { class: "tag-" + x[1], title: NOTE_TAGS[x[1]][0] + ": " + NOTE_TAGS[x[1]][1], text: x[0] }) : x[0];
    })),
    h("p", { class: "nlegend" }, Object.keys(NOTE_TAGS).map(function (k) { return h("span", { class: "tag-" + k }, NOTE_TAGS[k][0] + " · " + NOTE_TAGS[k][1]); })),
    h("ul", { class: "nwhy" }, sm.why.map(function (w) { return h("li", { text: w }); })),
    h("button", { class: "btn ghost small", type: "button", text: "📋 특기사항 복사", onclick: async function () {
      const t = sm.note.map(function (x) { return x[0]; }).join("");
      try { await navigator.clipboard.writeText(t); toast("복사했어요."); } catch (e) { toast("복사하지 못했어요. 글을 직접 골라 복사해 주세요.", true); }
    } }));
}
function sampleTab() {
  const sm = SAMPLES[T.sample], rec = sampleRecord(sm);
  return h("div", null,
    h("div", { class: "panel" },
      h("p", { style: "margin:0 0 10px", text: "지어낸 학생 두 명의 완성 보고서와, 그 보고서를 바탕으로 쓴 평가 기록(기준표·관찰 메모·특기사항) 예시입니다. 학생 안내나 교사 협의 자료로 쓸 수 있습니다. 실제 특기사항은 선생님이 관찰한 사실로 직접 씁니다." }),
      h("div", { class: "tabs" }, SAMPLES.map(function (x, i) {
        return h("button", { type: "button", "aria-selected": T.sample === i ? "true" : "false", text: (i ? "🍱 " : "🩺 ") + x.name + " · " + x.level, onclick: function () { T.sample = i; renderTeacher(); } });
      })),
      h("p", { class: "hint", style: "margin:10px 0 0", text: sm.summary }),
      noteView(sm),
      h("div", { style: "display:flex; gap:8px; flex-wrap:wrap; margin-top:12px" },
        h("button", { class: "btn ghost small", type: "button", text: "🖨️ 이 예시 인쇄", onclick: function () { renderPrint([rec], "완성 예시 · " + sm.name, renderTeacher, true); } }))),
    h("div", { class: "panel" }, sheet(rec, true)));
}
function adminTab() {
  const scope = h("select", { "aria-label": "초기화 범위" },
    h("option", { value: "class", text: T.cls ? clsName(T.cls) + "만" : "반을 먼저 고르세요" }), h("option", { value: "all", text: "모든 학생" }));
  if (!T.cls) scope.value = "all";
  const conf = h("input", { type: "text", placeholder: "초기화", "aria-label": "확인 글자", autocomplete: "off" });
  const busy = function (b, on) { b.disabled = on; };
  const bk = h("button", { class: "btn ghost", type: "button", text: "💾 지금 백업 시트 만들기", onclick: async function () {
    busy(bk, true);
    try { const o = await api({ action: "teacher_backup", tpw: T.pw }); toast("'" + o.backup + "' 시트를 만들었어요."); }
    catch (e) { toast(e.message, true); } finally { busy(bk, false); }
  } });
  const clr = h("button", { class: "btn danger", type: "button", text: "🧹 백업하고 초기화", onclick: async function () {
    if (scope.value === "class" && !T.cls) return toast("위에서 반을 먼저 고르세요.", true);
    if (conf.value.trim() !== "초기화") return toast("확인 칸에 '초기화'라고 써 주세요.", true);
    const what = scope.value === "all" ? "모든 학생" : clsName(T.cls) + " 학생";
    if (!confirm(what + "의 보고서를 지웁니다. 지우기 전에 백업 시트를 만듭니다. 계속할까요?")) return;
    busy(clr, true);
    try {
      const o = await api({ action: "teacher_clear", tpw: T.pw, scope: scope.value, cls: T.cls, confirm: "초기화" });
      await loadRows(); T.sel = ""; renderTeacher();
      toast(o.removed + "명을 지웠어요. 백업: '" + o.backup + "'");
    } catch (e) { toast(e.message, true); busy(clr, false); }
  } });
  const clsSel = h("select", { "aria-label": "반 고르기", onchange: function () { T.cls = clsSel.value; renderTeacher(); } },
    h("option", { value: "", text: "반 고르기" }),
    classList().map(function (c) { return h("option", { value: c[0], text: clsName(c[0]) + " (" + c[1] + "명)" }); }));
  clsSel.value = T.cls;
  return h("div", { class: "admin" },
    h("section", { class: "panel" }, h("h2", { text: "💾 백업" }),
      h("p", { text: "구글 시트에 '백업 날짜 시각' 시트를 새로 만들어 지금의 '보고서' 시트를 그대로 복사해 둡니다. 학기 중간이나 큰 작업 전에 만들어 두세요." }), bk),
    h("section", { class: "panel danger-zone" }, h("h2", { text: "🧹 초기화" }),
      h("p", { text: "새 학기나 다른 반 운영을 위해 학생 보고서를 지웁니다. 지우기 직전에 백업 시트를 자동으로 만들고, 백업 시트는 지우지 않습니다. 되돌리려면 백업 시트의 학생 줄을 '보고서' 시트로 복사해 넣으면 됩니다." }),
      h("div", { class: "arow" }, h("label", { text: "반" }), clsSel),
      h("div", { class: "arow" }, h("label", { text: "범위" }), scope),
      h("div", { class: "arow" }, h("label", { text: "확인" }), conf, h("span", { class: "hint", text: "'초기화'라고 써요" })),
      clr),
    h("section", { class: "panel" }, h("h2", { text: "🔒 보안 점검표" }),
      h("ul", { class: "checklist" },
        h("li", { text: "교사 비밀번호는 Apps Script '스크립트 속성'의 TEACHER_PASSWORD에 10자 이상으로 둡니다. 코드에는 쓰지 않습니다." }),
        h("li", { text: "구글 시트는 다른 사람과 공유하지 않습니다. 웹 앱만 '모든 사용자'로 엽니다." }),
        h("li", { text: "'명단' 시트에 학번(A)·이름(B)·생년월일 월일 4자리(C)를 넣어 두면 명단에 있는 학생만, 생년월일을 처음 비밀번호로 들어올 수 있습니다. 310처럼 3자리로 바뀌어도 0310으로 맞춰 봅니다." }),
        h("li", { text: "학생이 비밀번호를 10번 틀리면 " + (T.meta.lockMinutes || 5) + "분 동안 잠기고(현황표에 🔒 표시), 학생 줄의 '학생 비밀번호 초기화'로 바로 풀 수 있습니다." }),
        h("li", { text: "교사 비밀번호를 10분 안에 8번 틀리면 10분 동안 교사 화면이 막힙니다. 누가 일부러 막아도 들어올 수 있게 스크립트 속성에 보조 비밀번호 TEACHER_PASSWORD2(10자 이상)를 따로 넣어 두세요." }),
        h("li", { text: "선생님 화면은 30분 동안 쓰지 않으면 저절로 로그아웃됩니다. 공용 컴퓨터에서는 다 쓰고 '로그아웃'을 누르세요." })),
      h("button", { class: "btn ghost small", type: "button", text: "로그아웃", onclick: function () { teacherLogout("로그아웃했어요."); } })));
}
function summaryTab() {
  const rows = shownRows();
  if (!rows.length) return h("div", { class: "panel", text: "아직 접속한 학생이 없습니다." });
  const copy = h("button", { class: "btn small", type: "button", text: "표로 복사 (엑셀·한글에 붙여넣기)", onclick: async function () {
    const clean = function (v) { return String(v == null ? "" : v).replace(/[\t\r\n]+/g, " ").trim(); };
    const lines = [["학번", "이름"].concat(SUM.map(function (x) { return x[0]; }), ["기준표"]).join("\t")];
    rows.forEach(function (r) { lines.push([r.id, r.name].concat(SUM.map(function (x) { return clean(r[x[1]]); }), [rubText(r)]).join("\t")); });
    const text = lines.join("\n");
    try { await navigator.clipboard.writeText(text); toast(rows.length + "명 복사했습니다."); }
    catch (e) {
      const ta = h("textarea"); ta.value = text; document.body.append(ta); ta.select();
      try { document.execCommand("copy"); toast(rows.length + "명 복사했습니다."); } catch (e2) { toast("복사하지 못했습니다. 구글 시트에서 직접 복사하세요.", true); }
      ta.remove();
    }
  } });
  return h("div", null,
    h("div", { class: "panel" },
      h("p", { style: "margin:0 0 8px", text: "학생이 쓴 내용 중 '동기 → 질문 → 과정 → 배운 점 → 후속'에 해당하는 칸만 모았습니다. 학생부 문장은 이 사실을 바탕으로 선생님이 직접 씁니다." }), copy),
    rows.map(function (r) {
      const anyStage = STAGES.some(function (st) { return stageStatus(r, st) > 0; });
      return h("div", { class: "sumcard" },
        h("h4", null, r.id + " " + r.name, rubText(r) ? h("small", { text: rubText(r) }) : null),
        h("p", { class: "progline" }, "진행 ", STAGES.map(function (st, i) {
          const s = stageStatus(r, st);
          return h("span", { class: "s" + s, text: (i ? "  ·  " : "") + st.badge + " " + STATUS[s][0] + " " + STATUS[s][1] });
        })),
        SUM.filter(function (x) { return filled(r[x[1]]); }).map(function (x) { return h("p", null, h("b", { text: x[0] + ": " }), String(r[x[1]])); }),
        SUM.some(function (x) { return x[1] !== "career" && filled(r[x[1]]); }) ? null :
          h("p", { class: "hint", text: anyStage
            ? "요약에 모으는 칸(탐구 질문, 3단계 결과 정리, 5단계 돌아보기)은 아직 비어 있습니다. 지금까지 쓴 내용은 '제출 현황·확인'에서 학생을 누르면 볼 수 있습니다."
            : "아직 저장한 내용이 없습니다." }));
    }));
}

/* ---------- 시작 ---------- */
function route() {
  const tch = location.hash === "#teacher";
  document.body.classList.toggle("is-wide", tch);
  const fl = document.getElementById("footlink");
  if (fl) { fl.href = tch ? "#" : "#teacher"; fl.textContent = tch ? "학생용 화면" : "선생님용 화면"; }
  if (location.hash !== "#teacher" || !T.pw) closeDetail(true);
  if (location.hash === "#teacher") { if (T.pw) renderTeacher(); else renderTeacherLogin(); }
  else if (S.id) renderStudent(); else renderLogin();
}
window.addEventListener("hashchange", route);
route();
