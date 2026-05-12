const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const PORT = Number(process.env.PORT || 3000);
const ADMIN_LOGIN = process.env.ADMIN_LOGIN || "zavuch";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "#407812!";
const SESSION_COOKIE = "school_music_session";
const sessions = new Map();

const playlistDefinitions = [
  { id: "playlist_1", title: "Плейлист 1", description: "Можно назначить на любую перемену" },
  { id: "playlist_2", title: "Плейлист 2", description: "Можно назначить на любую перемену" },
  { id: "playlist_3", title: "Плейлист 3", description: "Можно назначить на любую перемену" }
];

const defaultConfig = {
  school_name: "Школа",
  timezone: "Europe/Riga",
  default_playlist: "playlist_1",
  volume: 60,
  schedule: [
    {
      name: "Обычный учебный день",
      days: ["mon", "tue", "wed", "thu", "fri"],
      lessons: [
        { lesson_number: 1, start: "08:30", end: "09:15" },
        { lesson_number: 2, start: "09:25", end: "10:10" },
        { lesson_number: 3, start: "10:30", end: "11:15" },
        { lesson_number: 4, start: "11:25", end: "12:10" },
        { lesson_number: 5, start: "12:30", end: "13:15" },
        { lesson_number: 6, start: "14:00", end: "14:45" },
        { lesson_number: 7, start: "14:55", end: "15:40" },
        { lesson_number: 8, start: "16:00", end: "16:45" },
        { lesson_number: 9, start: "16:55", end: "17:40" }
      ],
      breaks: [
        { after_lesson: 1, start: "09:15", end: "09:25", playlist: "playlist_1", volume: 55 },
        { after_lesson: 2, start: "10:10", end: "10:30", playlist: "playlist_2", volume: 60 },
        { after_lesson: 3, start: "11:15", end: "11:25", playlist: "playlist_1", volume: 55 },
        { after_lesson: 4, start: "12:10", end: "12:30", playlist: "playlist_2", volume: 60 },
        { after_lesson: 5, start: "13:15", end: "14:00", playlist: "playlist_3", volume: 60 },
        { after_lesson: 6, start: "14:45", end: "14:55", playlist: "playlist_1", volume: 55 },
        { after_lesson: 7, start: "15:40", end: "16:00", playlist: "playlist_2", volume: 60 },
        { after_lesson: 8, start: "16:45", end: "16:55", playlist: "playlist_1", volume: 55 }
      ]
    }
  ],
  playlists: playlistDefinitions.map((playlist) => ({ id: playlist.id, name: playlist.title, tracks: [] })),
  special_days: [],
  holidays: [],
  playback_rules: {
    start_on_break_start: true,
    stop_on_lesson_start: true,
    fade_in_seconds: 3,
    fade_out_seconds: 2,
    shuffle: true,
    repeat: true
  },
  browser_playback: {
    enabled: true,
    requires_page_open: true,
    requires_user_click_to_start_audio: true
  }
};

function ensureStorage() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(CONFIG_PATH)) {
    writeConfig(defaultConfig);
  }
}

function readConfig() {
  ensureStorage();
  const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  return normalizeConfig(saved);
}

function writeConfig(config) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(normalizeConfig(config), null, 2), "utf8");
}

function normalizeConfig(config) {
  const merged = { ...defaultConfig, ...config };
  const existing = new Map((config.playlists || []).map((playlist) => [playlist.id, playlist]));
  merged.playlists = playlistDefinitions.map((definition) => {
    const saved = existing.get(definition.id) || {};
    return {
      id: definition.id,
      name: saved.name || definition.title,
      tracks: Array.isArray(saved.tracks) ? saved.tracks : []
    };
  });
  return merged;
}

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value, null, 2), "utf8");
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": body.length
  });
  res.end(body);
}

function sendText(res, status, value) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(value);
}

function redirect(res, location) {
  res.writeHead(302, { location });
  res.end();
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  return Object.fromEntries(header.split(";").map((item) => {
    const [key, ...value] = item.trim().split("=");
    return [key, decodeURIComponent(value.join("=") || "")];
  }).filter(([key]) => key));
}

function isAuthenticated(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  const session = token ? sessions.get(token) : null;
  if (!session) return false;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  session.expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  return true;
}

function constantEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function setSession(res) {
  const token = crypto.randomUUID();
  sessions.set(token, {
    login: ADMIN_LOGIN,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000
  });
  res.setHeader("set-cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`);
}

function clearSession(req, res) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (token) sessions.delete(token);
  res.setHeader("set-cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

function sendLoginPage(res, errorText = "") {
  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Вход - школьная музыка</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #f4f6f9;
      color: #172033;
      font: 15px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    form {
      width: min(390px, calc(100% - 32px));
      background: #fff;
      border: 1px solid #dde3ec;
      border-radius: 8px;
      box-shadow: 0 12px 28px rgba(16, 24, 40, 0.08);
      padding: 24px;
    }
    h1 { margin: 0 0 6px; font-size: 28px; letter-spacing: 0; }
    p { margin: 0 0 18px; color: #667085; }
    label { display: grid; gap: 7px; margin-bottom: 14px; font-weight: 650; color: #354054; }
    input {
      width: 100%;
      border: 1px solid #dde3ec;
      border-radius: 6px;
      min-height: 42px;
      padding: 9px 10px;
      font: inherit;
    }
    button {
      width: 100%;
      min-height: 44px;
      border: 0;
      border-radius: 6px;
      background: #2563eb;
      color: #fff;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .error {
      margin: 0 0 14px;
      padding: 10px 12px;
      border-radius: 6px;
      background: #fff0f0;
      color: #a72222;
      border: 1px solid #e0b6b6;
    }
  </style>
</head>
<body>
  <form method="post" action="/api/login">
    <h1>Вход</h1>
    <p>Панель школьной музыки</p>
    ${errorText ? `<div class="error">${errorText}</div>` : ""}
    <label>Логин <input name="login" autocomplete="username" required autofocus></label>
    <label>Пароль <input name="password" type="password" autocomplete="current-password" required></label>
    <button type="submit">Войти</button>
  </form>
</body>
</html>`;
  const body = Buffer.from(html, "utf8");
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "content-length": body.length,
    "cache-control": "no-store"
  });
  res.end(body);
}

function readBody(req, limitBytes = 250 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error("Файл слишком большой"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sanitizeFileName(name) {
  const parsed = path.parse(name || "track");
  const safeBase = parsed.name.replace(/[^\wа-яА-ЯёЁ.-]+/g, "_").slice(0, 80) || "track";
  const safeExt = (parsed.ext || ".mp3").replace(/[^\w.]+/g, "").slice(0, 12);
  return `${safeBase}${safeExt}`;
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac"
  };
  return types[ext] || "application/octet-stream";
}

function safeJoin(base, requestPath) {
  const decoded = decodeURIComponent(requestPath);
  const target = path.normalize(path.join(base, decoded));
  if (!target.startsWith(base)) return null;
  return target;
}

function parseMultipart(buffer, contentTypeHeader) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentTypeHeader || "");
  if (!boundaryMatch) throw new Error("Не найден boundary multipart-запроса");

  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const parts = [];
  let cursor = buffer.indexOf(boundary);

  while (cursor !== -1) {
    cursor += boundary.length;
    if (buffer[cursor] === 45 && buffer[cursor + 1] === 45) break;
    if (buffer[cursor] === 13 && buffer[cursor + 1] === 10) cursor += 2;

    const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), cursor);
    if (headerEnd === -1) break;

    const headers = buffer.slice(cursor, headerEnd).toString("utf8");
    let next = buffer.indexOf(boundary, headerEnd + 4);
    if (next === -1) break;

    let content = buffer.slice(headerEnd + 4, next);
    if (content.length >= 2 && content[content.length - 2] === 13 && content[content.length - 1] === 10) {
      content = content.slice(0, content.length - 2);
    }

    const name = /name="([^"]+)"/i.exec(headers)?.[1] || "";
    const filename = /filename="([^"]*)"/i.exec(headers)?.[1] || "";
    const type = /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1] || "application/octet-stream";
    if (filename) parts.push({ name, filename, type, content });
    cursor = next;
  }

  return parts;
}

function playlistById(config, playlistId) {
  return config.playlists.find((playlist) => playlist.id === playlistId);
}

async function handleApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/login") {
    const body = await readBody(req, 64 * 1024);
    const params = new URLSearchParams(body.toString("utf8"));
    const login = params.get("login") || "";
    const password = params.get("password") || "";
    if (constantEqual(login, ADMIN_LOGIN) && constantEqual(password, ADMIN_PASSWORD)) {
      setSession(res);
      redirect(res, "/");
    } else {
      sendLoginPage(res, "Неверный логин или пароль.");
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/logout") {
    clearSession(req, res);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/config") {
    sendJson(res, 200, readConfig());
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/time") {
    const config = readConfig();
    sendJson(res, 200, {
      epoch_ms: Date.now(),
      iso: new Date().toISOString(),
      timezone: config.timezone
    });
    return;
  }

  if (req.method === "PUT" && url.pathname === "/api/config") {
    const body = await readBody(req, 5 * 1024 * 1024);
    const incoming = JSON.parse(body.toString("utf8"));
    const current = readConfig();
    const byId = new Map(current.playlists.map((playlist) => [playlist.id, playlist.tracks]));
    incoming.playlists = playlistDefinitions.map((definition) => ({
      id: definition.id,
      name: definition.title,
      tracks: byId.get(definition.id) || []
    }));
    writeConfig(incoming);
    sendJson(res, 200, readConfig());
    return;
  }

  const uploadMatch = /^\/api\/playlists\/([^/]+)\/tracks$/.exec(url.pathname);
  if (req.method === "POST" && uploadMatch) {
    const playlistId = uploadMatch[1];
    const config = readConfig();
    const playlist = playlistById(config, playlistId);
    if (!playlist) {
      sendJson(res, 404, { error: "Плейлист не найден" });
      return;
    }

    const body = await readBody(req);
    const parts = parseMultipart(body, req.headers["content-type"]);
    const savedTracks = [];

    for (const part of parts) {
      const originalName = sanitizeFileName(part.filename);
      const storedName = `${Date.now()}-${crypto.randomUUID()}-${originalName}`;
      const filePath = path.join(UPLOAD_DIR, storedName);
      fs.writeFileSync(filePath, part.content);
      const track = {
        id: crypto.randomUUID(),
        name: part.filename,
        file: storedName,
        url: `/uploads/${encodeURIComponent(storedName)}`,
        size: part.content.length,
        type: part.type,
        uploaded_at: new Date().toISOString()
      };
      playlist.tracks.push(track);
      savedTracks.push(track);
    }

    writeConfig(config);
    sendJson(res, 201, { tracks: savedTracks, config: readConfig() });
    return;
  }

  const deleteMatch = /^\/api\/playlists\/([^/]+)\/tracks\/([^/]+)$/.exec(url.pathname);
  if (req.method === "DELETE" && deleteMatch) {
    const [, playlistId, trackId] = deleteMatch;
    const config = readConfig();
    const playlist = playlistById(config, playlistId);
    if (!playlist) {
      sendJson(res, 404, { error: "Плейлист не найден" });
      return;
    }

    const index = playlist.tracks.findIndex((track) => track.id === trackId);
    if (index === -1) {
      sendJson(res, 404, { error: "Трек не найден" });
      return;
    }

    const [track] = playlist.tracks.splice(index, 1);
    if (track.file) {
      const filePath = path.join(UPLOAD_DIR, track.file);
      if (filePath.startsWith(UPLOAD_DIR) && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    writeConfig(config);
    sendJson(res, 200, { ok: true, config: readConfig() });
    return;
  }

  sendJson(res, 404, { error: "API endpoint not found" });
}

function serveFile(req, res, url) {
  let filePath;
  if (url.pathname === "/" || url.pathname === "/index.html") {
    filePath = path.join(ROOT, "index.html");
  } else if (url.pathname.startsWith("/uploads/")) {
    filePath = safeJoin(UPLOAD_DIR, url.pathname.slice("/uploads/".length));
  } else {
    filePath = safeJoin(ROOT, url.pathname.slice(1));
  }

  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendText(res, 404, "Not found");
    return;
  }

  const stat = fs.statSync(filePath);
  res.writeHead(200, {
    "content-type": contentType(filePath),
    "content-length": stat.size,
    "cache-control": url.pathname.startsWith("/uploads/") ? "public, max-age=3600" : "no-cache"
  });
  fs.createReadStream(filePath).pipe(res);
}

ensureStorage();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (req.method === "GET" && url.pathname === "/login") {
      if (isAuthenticated(req)) {
        redirect(res, "/");
      } else {
        sendLoginPage(res);
      }
      return;
    }

    const isLoginRequest = req.method === "POST" && url.pathname === "/api/login";
    if (!isLoginRequest && !isAuthenticated(req)) {
      if (url.pathname.startsWith("/api/")) {
        sendJson(res, 401, { error: "Требуется вход" });
      } else {
        redirect(res, "/login");
      }
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveFile(req, res, url);
    }
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(PORT, () => {
  console.log(`School music server: http://localhost:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
});
