// naomiland front end
const API =
  location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8787"
    : "https://naomiland-api.semajjohnson.workers.dev";

const HOURS = range(8, 24);            // grid rows: 8 AM through 11 PM
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAMES = { naomi: "Naomi", semaj: "Semaj" };

const $ = (s) => document.querySelector(s);
const state = { token: null, user: null, posts: [], doc: null, week: mondayOf(new Date()), cal: null, editingPostId: null };

// ---------- storage (wrapped: can throw in some browsers) ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ---------- API ----------
async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    method: opts.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: "Bearer " + state.token } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/login") { logout(); throw new Error("Please log in again."); }
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

// ---------- boot ----------
init();
async function init() {
  state.token = store.get("nl_token");
  if (state.token) {
    try {
      const { user } = await api("/me");
      return enterApp(user);
    } catch { /* fall through to login */ }
  }
  showLogin();
}

function showLogin() {
  $("#app-view").hidden = true;
  $("#login-view").hidden = false;
  $("#login-user").focus();
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  $("#login-error").textContent = "";
  try {
    const { token, user } = await api("/login", {
      method: "POST",
      body: { username: $("#login-user").value, password: $("#login-pass").value },
    });
    state.token = token; store.set("nl_token", token);
    $("#login-pass").value = "";
    enterApp(user);
  } catch (err) {
    $("#login-error").textContent = err.message;
  } finally { btn.disabled = false; }
});

$("#logout-btn").addEventListener("click", logout);
function logout() {
  state.token = null; state.user = null; store.del("nl_token");
  showLogin();
}

function enterApp(user) {
  state.user = user;
  const isAdmin = user.role === "admin";
  $("#login-view").hidden = true;
  $("#app-view").hidden = false;
  $("#who-label").innerHTML = isAdmin ? `hi semaj <span class="badge">editor</span>` : "hi naomi ♥";
  $("#composer").hidden = !isAdmin;
  $("#doc-edit").hidden = !isAdmin;
  $("#them-name").textContent = isAdmin ? NAMES.naomi : NAMES.semaj;
  $("#post-date").value = isoDate(new Date());
  showTab(location.hash.slice(1) || store.get("nl_tab") || "letters");
}

// ---------- tabs ----------
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
function showTab(name) {
  if (!["letters", "promises", "facetime"].includes(name)) name = "letters";
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
  store.set("nl_tab", name);
  history.replaceState(null, "", "#" + name);
  if (name === "letters") loadPosts();
  if (name === "promises") loadDoc();
  if (name === "facetime") loadWeek();
}

// =====================================================
// DAILY LETTERS
// =====================================================
async function loadPosts() {
  try {
    state.posts = await api("/posts");
    renderPosts();
  } catch (err) { toast(err.message); }
}

function renderPosts() {
  const box = $("#posts");
  if (!state.posts.length) {
    box.innerHTML = `<div class="window"><div class="window-body empty muted">no letters yet... check back soon ♥</div></div>`;
    return;
  }
  const isAdmin = state.user.role === "admin";
  box.innerHTML = state.posts.map((p) => `
    <article class="window" id="post-${p.id}">
      <div class="titlebar"><span>letter_${p.post_date}.txt</span><span class="dots"><i></i><i></i><i></i></span></div>
      <div class="window-body">
        <div class="post-head">
          <h2 class="post-title">${esc(p.title)}</h2>
          <span class="stamp">${prettyDate(p.post_date)}</span>
        </div>
        <div class="prose" style="margin-top:14px">${md(p.body)}</div>
        ${isAdmin ? `<div class="post-actions">
            <button class="btn small" data-edit="${p.id}">edit</button>
            <button class="btn small ghost" data-del="${p.id}">delete</button>
          </div>` : ""}
        <div class="comments">
          <h4>${p.comments.length ? p.comments.length + " comment" + (p.comments.length > 1 ? "s" : "") : "comments"}</h4>
          ${p.comments.map((c) => `
            <div class="comment ${c.author}">
              <div class="meta"><span>${NAMES[c.author] || c.author} · ${prettyStamp(c.created_at)}</span>
                ${isAdmin || c.author === state.user.who ? `<button class="del" data-cdel="${c.id}" title="delete">✕</button>` : ""}
              </div>
              <p>${esc(c.body)}</p>
            </div>`).join("")}
          <form class="comment-form" data-post="${p.id}">
            <textarea rows="1" placeholder="${state.user.who === "naomi" ? "write back..." : "reply..."}" required></textarea>
            <button class="btn small primary" type="submit">send</button>
          </form>
        </div>
      </div>
    </article>`).join("");
}

$("#posts").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.dataset.edit) startEditPost(Number(t.dataset.edit));
  if (t.dataset.del && confirmInline(t, "sure? tap again")) {
    await guard(() => api(`/posts/${t.dataset.del}`, { method: "DELETE" }), "letter deleted");
    loadPosts();
  }
  if (t.dataset.cdel && confirmInline(t, "delete?")) {
    await guard(() => api(`/comments/${t.dataset.cdel}`, { method: "DELETE" }));
    loadPosts();
  }
});

$("#posts").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const ta = form.querySelector("textarea");
  const ok = await guard(() => api(`/posts/${form.dataset.post}/comments`, { method: "POST", body: { body: ta.value } }), "sent ♥");
  if (ok) loadPosts();
});

// enter = send, shift+enter = newline, in comment boxes
$("#posts").addEventListener("keydown", (e) => {
  if (e.target.matches(".comment-form textarea") && e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});

function startEditPost(id) {
  const p = state.posts.find((x) => x.id === id);
  if (!p) return;
  state.editingPostId = id;
  $("#post-title").value = p.title;
  $("#post-date").value = p.post_date;
  $("#post-body").value = p.body;
  $("#composer-title").textContent = `editing letter_${p.post_date}.txt`;
  $("#post-submit").textContent = "save changes";
  $("#post-cancel").hidden = false;
  $("#composer").scrollIntoView({ behavior: "smooth" });
}

function resetComposer() {
  state.editingPostId = null;
  $("#post-form").reset();
  $("#post-date").value = isoDate(new Date());
  $("#composer-title").textContent = "new_letter.txt";
  $("#post-submit").textContent = "post letter ♥";
  $("#post-cancel").hidden = true;
}
$("#post-cancel").addEventListener("click", resetComposer);

$("#post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = { title: $("#post-title").value, post_date: $("#post-date").value, body: $("#post-body").value };
  const id = state.editingPostId;
  const ok = await guard(
    () => api(id ? `/posts/${id}` : "/posts", { method: id ? "PUT" : "POST", body }),
    id ? "letter updated" : "letter posted ♥"
  );
  if (ok) { resetComposer(); loadPosts(); }
});

// =====================================================
// PROMISES DOC
// =====================================================
async function loadDoc() {
  try {
    state.doc = await api("/doc");
    renderDoc();
  } catch (err) { toast(err.message); }
}

function renderDoc() {
  const body = state.doc?.body || "";
  $("#doc-view").innerHTML = `<div class="prose">${md(body, true)}</div>`;
  $("#doc-updated").textContent = state.doc?.updated_at ? "last updated " + prettyStamp(state.doc.updated_at) : "";
  // table of contents from ## / ### headings
  const heads = [...$("#doc-view").querySelectorAll("h2, h3")];
  const toc = $("#doc-toc");
  toc.hidden = heads.length < 3;
  toc.innerHTML = "<b>contents</b>" + heads.map((h) => `<a href="#" data-jump="${h.id}" class="${h.tagName === "H3" ? "sub" : ""}">${h.textContent}</a>`).join("");
}

$("#doc-toc").addEventListener("click", (e) => {
  const id = e.target.dataset.jump;
  if (!id) return;
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
});

function setDocEditing(on) {
  $("#doc-editor").hidden = !on;
  $("#doc-view").hidden = on;
  $("#doc-toc").hidden = on || $("#doc-toc").children.length < 4;
  $("#doc-edit").hidden = on;
  $("#doc-save").hidden = !on;
  $("#doc-cancel").hidden = !on;
}

$("#doc-edit").addEventListener("click", () => {
  $("#doc-text").value = state.doc?.body || "";
  $("#doc-preview").innerHTML = `<div class="prose">${md($("#doc-text").value)}</div>`;
  setDocEditing(true);
  $("#doc-text").focus();
});
$("#doc-text").addEventListener("input", debounce(() => {
  $("#doc-preview").innerHTML = `<div class="prose">${md($("#doc-text").value)}</div>`;
}, 200));
$("#doc-cancel").addEventListener("click", () => setDocEditing(false));
$("#doc-save").addEventListener("click", async (e) => {
  e.target.disabled = true;
  const ok = await guard(() => api("/doc", { method: "PUT", body: { body: $("#doc-text").value } }), "saved ♥");
  e.target.disabled = false;
  if (ok) { setDocEditing(false); loadDoc(); }
});

// =====================================================
// FACETIME PLANNER
// =====================================================
$("#wk-prev").addEventListener("click", () => { state.week = addDays(state.week, -7); loadWeek(); });
$("#wk-next").addEventListener("click", () => { state.week = addDays(state.week, 7); loadWeek(); });
$("#wk-today").addEventListener("click", () => { state.week = mondayOf(new Date()); loadWeek(); });

async function loadWeek() {
  const wk = isoDate(state.week);
  $("#wk-label").textContent = "week of " + prettyDate(wk);
  try {
    const data = await api("/availability?week=" + wk);
    if (isoDate(state.week) !== wk) return; // user clicked away meanwhile
    state.cal = { week: wk, mine: new Set(data.availability[state.user.who] || []),
      theirs: new Set(data.availability[state.user.who === "naomi" ? "semaj" : "naomi"] || []),
      facetime: data.facetime };
    renderCal();
  } catch (err) { toast(err.message); }
}

function renderCal() {
  const { mine, theirs, facetime } = state.cal;
  const todayIso = isoDate(new Date());
  let html = `<div class="hd"></div>`;
  DAYS.forEach((d, i) => {
    const date = addDays(state.week, i);
    html += `<div class="hd ${isoDate(date) === todayIso ? "today" : ""}">${d}<br>${date.getMonth() + 1}/${date.getDate()}</div>`;
  });
  for (const h of HOURS) {
    html += `<div class="hr">${hourLabel(h)}</div>`;
    for (let d = 0; d < 7; d++) {
      const s = `${d}-${h}`;
      const a = mine.has(s), b = theirs.has(s);
      const cls = facetime?.slot === s ? "locked" : a && b ? "both" : a ? "me" : b ? "them" : "";
      html += `<button class="cell ${cls}" data-slot="${s}" aria-label="${DAYS[d]} ${hourLabel(h)}${a ? ", you're free" : ""}${b ? ", they're free" : ""}"></button>`;
    }
  }
  $("#cal-grid").innerHTML = html;

  // banner
  const banner = $("#ft-banner");
  if (facetime) {
    banner.className = "banner";
    banner.innerHTML = `<span>☎ FaceTime locked in: <strong>${slotLabel(facetime.slot)}</strong> <span class="muted">(set by ${NAMES[facetime.set_by]})</span></span>
      <button class="btn small ghost" id="ft-clear">un-lock</button>`;
  } else {
    banner.className = "banner none";
    banner.innerHTML = `<span>no FaceTime set for this week yet.</span>`;
  }

  // overlap list
  const overlap = [...mine].filter((s) => theirs.has(s)).sort(slotSort);
  $("#overlap-list").innerHTML = overlap.length
    ? overlap.map((s) => `<button class="btn small ${facetime?.slot === s ? "primary" : ""}" data-lock="${s}">♥ ${slotLabel(s)}</button>`).join("")
    : `<span class="muted">no overlap yet — fill in your hours above.</span>`;
}

// click or drag to paint cells
let painting = null;
$("#cal-grid").addEventListener("pointerdown", (e) => {
  const cell = e.target.closest(".cell");
  if (!cell) return;
  e.preventDefault();
  painting = !state.cal.mine.has(cell.dataset.slot); // add or remove mode
  paint(cell);
});
$("#cal-grid").addEventListener("pointerover", (e) => {
  if (painting === null) return;
  const cell = e.target.closest(".cell");
  if (cell) paint(cell);
});
window.addEventListener("pointerup", () => {
  if (painting !== null) { painting = null; renderCal(); saveAvailability(); }
});
// keyboard toggle
$("#cal-grid").addEventListener("keydown", (e) => {
  const cell = e.target.closest(".cell");
  if (cell && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    painting = !state.cal.mine.has(cell.dataset.slot); paint(cell); painting = null;
    renderCal(); saveAvailability();
    document.querySelector(`[data-slot="${cell.dataset.slot}"]`)?.focus();
  }
});
function paint(cell) {
  const s = cell.dataset.slot;
  painting ? state.cal.mine.add(s) : state.cal.mine.delete(s);
  cell.classList.toggle("me", painting && !state.cal.theirs.has(s));
  cell.classList.toggle("both", painting && state.cal.theirs.has(s));
  if (!painting) cell.classList.toggle("them", state.cal.theirs.has(s));
}

const saveAvailability = debounce(async () => {
  $("#save-status").textContent = "saving...";
  const { week, mine } = state.cal;
  try {
    await api("/availability", { method: "PUT", body: { week, slots: [...mine] } });
    $("#save-status").textContent = "saved ✓";
  } catch (err) {
    $("#save-status").textContent = "";
    toast(err.message);
  }
}, 600);

$("#overlap-list").addEventListener("click", async (e) => {
  const s = e.target.dataset.lock;
  if (!s) return;
  const ok = await guard(() => api("/facetime", { method: "PUT", body: { week: state.cal.week, slot: s } }), "FaceTime locked in ☎");
  if (ok) loadWeek();
});
$("#ft-banner").addEventListener("click", async (e) => {
  if (e.target.id !== "ft-clear") return;
  const ok = await guard(() => api("/facetime", { method: "PUT", body: { week: state.cal.week, slot: null } }), "un-locked");
  if (ok) loadWeek();
});

// =====================================================
// helpers
// =====================================================

// Tiny, safe markdown: escapes HTML first, then adds a few formats.
function md(src, withIds = false) {
  const lines = esc(src || "").split(/\r?\n/);
  let out = "", para = [], list = false, n = 0;
  const flushPara = () => { if (para.length) { out += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
  const closeList = () => { if (list) { out += "</ul>"; list = false; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flushPara(); closeList();
      const lvl = m[1].length, id = withIds ? ` id="sec-${++n}"` : "";
      out += `<h${lvl}${id}>${inline(m[2])}</h${lvl}>`;
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushPara(); closeList(); out += "<hr>";
    } else if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))) {
      flushPara(); if (!list) { out += "<ul>"; list = true; }
      out += `<li class="check">${m[1] === " " ? "☐" : "☑"} ${inline(m[2])}</li>`;
    } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
      flushPara(); if (!list) { out += "<ul>"; list = true; }
      out += `<li>${inline(m[1])}</li>`;
    } else if ((m = line.match(/^&gt;\s?(.*)$/))) {
      flushPara(); closeList(); out += `<blockquote>${inline(m[1])}</blockquote>`;
    } else {
      closeList(); para.push(line);
    }
  }
  flushPara(); closeList();
  return out;
}
function inline(s) {
  return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*]+?)\*/g, "$1<em>$2</em>");
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function confirmInline(btn, text) {
  if (btn.dataset.armed) return true;
  const old = btn.textContent;
  btn.dataset.armed = "1"; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 2500);
  return false;
}

async function guard(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (err) { toast(err.message); return false; }
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2400);
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function range(a, b) { return Array.from({ length: b - a }, (_, i) => a + i); }
function pad(n) { return String(n).padStart(2, "0"); }
function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function hourLabel(h) { return h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`; }
function slotSort(a, b) { const [d1, h1] = a.split("-").map(Number), [d2, h2] = b.split("-").map(Number); return d1 - d2 || h1 - h2; }
function slotLabel(s) {
  const [d, h] = s.split("-").map(Number);
  const date = addDays(state.week, d);
  return `${DAYS[d]} ${date.getMonth() + 1}/${date.getDate()}, ${hourLabel(h)}`;
}
function prettyDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }).toLowerCase();
}
function prettyStamp(sqlUtc) {
  const d = new Date(sqlUtc.replace(" ", "T") + "Z");
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).toLowerCase();
}
