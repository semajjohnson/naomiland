// naomiland API — Cloudflare Worker + D1
//
// Secrets (set with `npx wrangler secret put NAME`, never committed):
//   NAOMI_PASS      Naomi's password   (username comes from NAOMI_USER var)
//   ADMIN_PASS      Semaj's password   (username comes from ADMIN_USER var)
//   SESSION_SECRET  any long random string, used to sign login tokens

const TOKEN_DAYS = 30;
const SLOT_RE = /^[0-6]-([01]?\d|2[0-3])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      const res = await route(request, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (err) {
      const status = err.status || 500;
      const msg = status === 500 ? "Something went wrong." : err.message;
      if (status === 500) console.error(err);
      return json({ error: msg }, status, cors);
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const m = request.method;

  if (path === "/" && m === "GET") return json({ ok: true, app: "naomiland" });
  if (path === "/login" && m === "POST") return login(request, env);

  // Everything below needs a valid token.
  const user = await authenticate(request, env);

  if (path === "/me" && m === "GET") return json({ user });

  // ---- Daily posts ----
  if (path === "/posts" && m === "GET") return listPosts(env);
  if (path === "/posts" && m === "POST") { admin(user); return createPost(request, env); }

  let mm;
  if ((mm = path.match(/^\/posts\/(\d+)$/))) {
    const id = Number(mm[1]);
    if (m === "PUT") { admin(user); return updatePost(request, env, id); }
    if (m === "DELETE") {
      admin(user);
      await env.DB.prepare("DELETE FROM comments WHERE post_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }
  }
  if ((mm = path.match(/^\/posts\/(\d+)\/comments$/)) && m === "POST") {
    return addComment(request, env, Number(mm[1]), user);
  }
  if ((mm = path.match(/^\/comments\/(\d+)$/)) && m === "DELETE") {
    const id = Number(mm[1]);
    const row = await env.DB.prepare("SELECT author FROM comments WHERE id = ?").bind(id).first();
    if (!row) throw httpError(404, "Comment not found.");
    if (user.role !== "admin" && row.author !== user.who) throw httpError(403, "You can only delete your own comments.");
    await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }

  // ---- The long document ----
  if (path === "/doc" && m === "GET") {
    const row = await env.DB.prepare("SELECT body, updated_at FROM doc WHERE id = 1").first();
    return json(row || { body: "", updated_at: null });
  }
  if (path === "/doc" && m === "PUT") {
    admin(user);
    const { body } = await readJson(request);
    if (typeof body !== "string" || body.length > 500_000) throw httpError(400, "Document text is missing or too long.");
    await env.DB.prepare(
      "INSERT INTO doc (id, body, updated_at) VALUES (1, ?, datetime('now')) " +
      "ON CONFLICT(id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at"
    ).bind(body).run();
    return json({ ok: true });
  }

  // ---- Availability + FaceTime ----
  if (path === "/availability" && m === "GET") {
    const week = url.searchParams.get("week");
    checkWeek(week);
    const { results } = await env.DB.prepare(
      "SELECT who, slot FROM availability WHERE week_start = ?"
    ).bind(week).all();
    const ft = await env.DB.prepare(
      "SELECT slot, note, set_by, updated_at FROM facetime WHERE week_start = ?"
    ).bind(week).first();
    const out = { naomi: [], semaj: [] };
    for (const r of results) (out[r.who] ||= []).push(r.slot);
    return json({ week, availability: out, facetime: ft || null });
  }
  if (path === "/availability" && m === "PUT") {
    // Each person edits only their own slots.
    const { week, slots } = await readJson(request);
    checkWeek(week);
    if (!Array.isArray(slots) || slots.length > 168 || !slots.every((s) => SLOT_RE.test(s))) {
      throw httpError(400, "Bad slot list.");
    }
    const stmts = [env.DB.prepare("DELETE FROM availability WHERE week_start = ? AND who = ?").bind(week, user.who)];
    for (const s of new Set(slots)) {
      stmts.push(env.DB.prepare("INSERT INTO availability (week_start, who, slot) VALUES (?, ?, ?)").bind(week, user.who, s));
    }
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  if (path === "/facetime" && m === "PUT") {
    const { week, slot, note } = await readJson(request);
    checkWeek(week);
    if (slot === null) {
      await env.DB.prepare("DELETE FROM facetime WHERE week_start = ?").bind(week).run();
      return json({ ok: true });
    }
    if (!SLOT_RE.test(slot || "")) throw httpError(400, "Bad time slot.");
    await env.DB.prepare(
      "INSERT INTO facetime (week_start, slot, note, set_by, updated_at) VALUES (?, ?, ?, ?, datetime('now')) " +
      "ON CONFLICT(week_start) DO UPDATE SET slot = excluded.slot, note = excluded.note, set_by = excluded.set_by, updated_at = excluded.updated_at"
    ).bind(week, slot, String(note || "").slice(0, 200), user.who).run();
    return json({ ok: true });
  }

  // ---- Feedback box ----
  if (path === "/feedback" && m === "GET") return listFeedback(env, user);
  if (path === "/feedback/summary" && m === "GET") return feedbackSummary(env, user);
  if (path === "/feedback" && m === "POST") { naomiOnly(user); return createFeedback(request, env); }
  if ((mm = path.match(/^\/feedback\/(\d+)$/)) && m === "DELETE") {
    naomiOnly(user);
    const id = Number(mm[1]);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM feedback_replies WHERE feedback_id = ?").bind(id),
      env.DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id),
    ]);
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/feedback\/(\d+)\/read$/)) && m === "PUT") {
    admin(user);
    const { read } = await readJson(request);
    const r = await env.DB.prepare(
      read ? "UPDATE feedback SET read_at = datetime('now') WHERE id = ?" : "UPDATE feedback SET read_at = NULL WHERE id = ?"
    ).bind(Number(mm[1])).run();
    if (!r.meta.changes) throw httpError(404, "Feedback not found.");
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/feedback\/(\d+)\/allow-reply$/)) && m === "PUT") {
    naomiOnly(user);
    const { allow_reply } = await readJson(request);
    const r = await env.DB.prepare("UPDATE feedback SET allow_reply = ? WHERE id = ?").bind(allow_reply ? 1 : 0, Number(mm[1])).run();
    if (!r.meta.changes) throw httpError(404, "Feedback not found.");
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/feedback\/(\d+)\/replies$/)) && m === "POST") {
    return addFeedbackReply(request, env, Number(mm[1]), user);
  }
  if ((mm = path.match(/^\/feedback-replies\/(\d+)$/)) && m === "DELETE") {
    const id = Number(mm[1]);
    const row = await env.DB.prepare("SELECT author FROM feedback_replies WHERE id = ?").bind(id).first();
    if (!row) throw httpError(404, "Reply not found.");
    if (row.author !== user.who) throw httpError(403, "You can only delete your own replies.");
    await env.DB.prepare("DELETE FROM feedback_replies WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }
  if (path === "/feedback-requests" && m === "POST") {
    admin(user);
    const { prompt } = await readJson(request);
    const text = String(prompt || "").trim();
    if (!text || text.length > 2000) throw httpError(400, "Write what you'd like feedback on (under 2000 characters).");
    const r = await env.DB.prepare("INSERT INTO feedback_requests (prompt) VALUES (?)").bind(text).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if (path === "/feedback-requests/seen" && m === "PUT") {
    naomiOnly(user);
    await env.DB.prepare("UPDATE feedback_requests SET seen_at = datetime('now') WHERE seen_at IS NULL").run();
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/feedback-requests\/(\d+|all)\/dismiss$/)) && m === "PUT") {
    naomiOnly(user);
    const { dismissed = true } = await readJson(request);
    const set = dismissed ? "dismissed_at = datetime('now'), seen_at = COALESCE(seen_at, datetime('now'))" : "dismissed_at = NULL";
    if (mm[1] === "all") {
      await env.DB.prepare(`UPDATE feedback_requests SET ${set} WHERE answered_at IS NULL AND dismissed_at IS NULL`).run();
    } else {
      const r = await env.DB.prepare(`UPDATE feedback_requests SET ${set} WHERE id = ?`).bind(Number(mm[1])).run();
      if (!r.meta.changes) throw httpError(404, "Request not found.");
    }
    return json({ ok: true });
  }
  if ((mm = path.match(/^\/feedback-requests\/(\d+)$/)) && m === "DELETE") {
    admin(user);
    await env.DB.prepare("DELETE FROM feedback_requests WHERE id = ?").bind(Number(mm[1])).run();
    return json({ ok: true });
  }
  if (path === "/rating" && m === "PUT") {
    naomiOnly(user);
    const { glasses, shared } = await readJson(request);
    const g = Number(glasses);
    if (!Number.isInteger(g) || g < 0 || g > 5) throw httpError(400, "Rating must be 0 to 5 glasses.");
    await env.DB.prepare(
      "INSERT INTO rating (id, glasses, shared, updated_at) VALUES (1, ?, ?, datetime('now')) " +
      "ON CONFLICT(id) DO UPDATE SET glasses = excluded.glasses, shared = excluded.shared, updated_at = excluded.updated_at"
    ).bind(g, shared ? 1 : 0).run();
    return json({ ok: true });
  }

  throw httpError(404, "Not found.");
}

// ---------- feedback ----------

async function listFeedback(env, user) {
  const [fb, replies, requests, rating] = await env.DB.batch([
    env.DB.prepare("SELECT f.id, f.body, f.allow_reply, f.request_id, f.read_at, f.created_at, r.prompt AS request_prompt FROM feedback f LEFT JOIN feedback_requests r ON r.id = f.request_id ORDER BY f.id DESC"),
    env.DB.prepare("SELECT id, feedback_id, author, body, created_at FROM feedback_replies ORDER BY id ASC"),
    env.DB.prepare("SELECT id, prompt, answered_at, seen_at, dismissed_at, created_at FROM feedback_requests ORDER BY id DESC"),
    env.DB.prepare("SELECT glasses, shared, updated_at FROM rating WHERE id = 1"),
  ]);
  const byFb = {};
  for (const r of replies.results) (byFb[r.feedback_id] ||= []).push(r);
  const items = fb.results.map((f) => ({ ...f, allow_reply: !!f.allow_reply, replies: byFb[f.id] || [] }));
  return json({ items, requests: requests.results, rating: visibleRating(rating.results[0], user) });
}

// The rating only leaves the server for Semaj if Naomi chose to share it.
function visibleRating(row, user) {
  const r = row || { glasses: 0, shared: 0, updated_at: null };
  if (user.who === "naomi" || r.shared) return { glasses: r.glasses, shared: !!r.shared, updated_at: r.updated_at };
  return { glasses: null, shared: false, updated_at: null };
}

async function feedbackSummary(env, user) {
  if (user.who === "semaj") {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n, MAX(id) AS latest FROM feedback WHERE read_at IS NULL").first();
    return json({ unread: row.n, latest: row.latest || 0 });
  }
  // Badge: requests not answered and not cleared. Pop-up: only ones never shown before.
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n, SUM(seen_at IS NULL) AS unseen FROM feedback_requests WHERE answered_at IS NULL AND dismissed_at IS NULL"
  ).first();
  return json({ openRequests: row.n, unseen: row.unseen || 0 });
}

async function createFeedback(request, env) {
  const { body, allow_reply, request_id } = await readJson(request);
  const text = String(body || "").trim();
  if (!text || text.length > 20_000) throw httpError(400, "Feedback is empty or too long.");
  const reqId = request_id ? Number(request_id) : null;
  if (reqId) {
    const req = await env.DB.prepare("SELECT id FROM feedback_requests WHERE id = ?").bind(reqId).first();
    if (!req) throw httpError(404, "That request no longer exists.");
  }
  const stmts = [
    env.DB.prepare("INSERT INTO feedback (body, allow_reply, request_id) VALUES (?, ?, ?)").bind(text, allow_reply ? 1 : 0, reqId),
  ];
  if (reqId) stmts.push(env.DB.prepare("UPDATE feedback_requests SET answered_at = datetime('now') WHERE id = ? AND answered_at IS NULL").bind(reqId));
  await env.DB.batch(stmts);
  return json({ ok: true }, 201);
}

async function addFeedbackReply(request, env, id, user) {
  const { body } = await readJson(request);
  const text = String(body || "").trim();
  if (!text || text.length > 5000) throw httpError(400, "Reply is empty or too long.");
  const fb = await env.DB.prepare("SELECT allow_reply FROM feedback WHERE id = ?").bind(id).first();
  if (!fb) throw httpError(404, "Feedback not found.");
  if (!fb.allow_reply) throw httpError(403, "Naomi turned replies off for this note.");
  await env.DB.prepare("INSERT INTO feedback_replies (feedback_id, author, body) VALUES (?, ?, ?)").bind(id, user.who, text).run();
  return json({ ok: true }, 201);
}

function naomiOnly(user) {
  if (user.who !== "naomi") throw httpError(403, "Only Naomi can do that.");
}

// ---------- posts ----------

async function listPosts(env) {
  const { results: posts } = await env.DB.prepare(
    "SELECT id, post_date, title, body, created_at, updated_at FROM posts ORDER BY post_date DESC, id DESC"
  ).all();
  const { results: comments } = await env.DB.prepare(
    "SELECT id, post_id, author, body, created_at FROM comments ORDER BY id ASC"
  ).all();
  const byPost = {};
  for (const c of comments) (byPost[c.post_id] ||= []).push(c);
  return json(posts.map((p) => ({ ...p, comments: byPost[p.id] || [] })));
}

function cleanPost(data) {
  const title = String(data.title || "").trim();
  const body = String(data.body || "").trim();
  const post_date = String(data.post_date || "");
  if (!title || title.length > 200) throw httpError(400, "Give the post a title (under 200 characters).");
  if (!body || body.length > 100_000) throw httpError(400, "The post needs some text.");
  if (!DATE_RE.test(post_date)) throw httpError(400, "Bad date.");
  return { title, body, post_date };
}

async function createPost(request, env) {
  const p = cleanPost(await readJson(request));
  const r = await env.DB.prepare(
    "INSERT INTO posts (post_date, title, body) VALUES (?, ?, ?)"
  ).bind(p.post_date, p.title, p.body).run();
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

async function updatePost(request, env, id) {
  const p = cleanPost(await readJson(request));
  const r = await env.DB.prepare(
    "UPDATE posts SET post_date = ?, title = ?, body = ?, updated_at = datetime('now') WHERE id = ?"
  ).bind(p.post_date, p.title, p.body, id).run();
  if (!r.meta.changes) throw httpError(404, "Post not found.");
  return json({ ok: true });
}

async function addComment(request, env, postId, user) {
  const { body } = await readJson(request);
  const text = String(body || "").trim();
  if (!text || text.length > 5000) throw httpError(400, "Comment is empty or too long.");
  const post = await env.DB.prepare("SELECT id FROM posts WHERE id = ?").bind(postId).first();
  if (!post) throw httpError(404, "Post not found.");
  await env.DB.prepare("INSERT INTO comments (post_id, author, body) VALUES (?, ?, ?)").bind(postId, user.who, text).run();
  return json({ ok: true }, 201);
}

// ---------- auth ----------

async function login(request, env) {
  const { username, password } = await readJson(request);
  const u = String(username || "").trim().toLowerCase();
  const p = String(password || "");

  let user = null;
  if (u === String(env.NAOMI_USER).toLowerCase() && (await safeEqual(p, env.NAOMI_PASS, env))) {
    user = { who: "naomi", role: "reader" };
  } else if (u === String(env.ADMIN_USER).toLowerCase() && (await safeEqual(p, env.ADMIN_PASS, env))) {
    user = { who: "semaj", role: "admin" };
  }
  if (!user) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    throw httpError(401, "Wrong username or password.");
  }
  const exp = Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400;
  const token = await sign({ ...user, exp }, env.SESSION_SECRET);
  return json({ token, user });
}

async function authenticate(request, env) {
  const h = request.headers.get("Authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const payload = token && (await verify(token, env.SESSION_SECRET));
  if (!payload || payload.exp < Date.now() / 1000) throw httpError(401, "Please log in.");
  return { who: payload.who, role: payload.role };
}

function admin(user) {
  if (user.role !== "admin") throw httpError(403, "Only Semaj can do that.");
}

const enc = new TextEncoder();
const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret) {
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function sign(payload, secret) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

async function verify(token, secret) {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(body));
    return ok ? JSON.parse(new TextDecoder().decode(fromB64url(body))) : null;
  } catch {
    return null;
  }
}

// Compare passwords without leaking length/timing: HMAC both, compare digests.
async function safeEqual(a, b, env) {
  if (!b) return false;
  const key = await hmacKey(env.SESSION_SECRET);
  const [x, y] = await Promise.all([
    crypto.subtle.sign("HMAC", key, enc.encode(a)),
    crypto.subtle.sign("HMAC", key, enc.encode(b)),
  ]);
  const ax = new Uint8Array(x), by = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < ax.length; i++) diff |= ax[i] ^ by[i];
  return diff === 0;
}

// ---------- helpers ----------

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "null",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function checkWeek(week) {
  if (!DATE_RE.test(week || "")) throw httpError(400, "Bad week.");
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw httpError(400, "Expected JSON.");
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
