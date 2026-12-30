// 麻酱Party · HTTP + WebSocket 服务
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Room, RoomError } from './room.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.disable('x-powered-by');
// 允许不同浏览器、跨端口或 file:// 场景访问同一房间服务
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '32kb' }));
// 零依赖 gzip 压缩文本资源（加速公网隧道首屏加载）
app.use((req, res, next) => {
  const ae = String(req.headers['accept-encoding'] || '');
  if (!ae.includes('gzip') || req.method === 'HEAD') return next();
  const origEnd = res.end.bind(res);
  const chunks = [];
  res.write = (chunk, enc, cb) => {
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === 'string' ? enc : undefined));
    const done = typeof enc === 'function' ? enc : cb;
    if (typeof done === 'function') done();
    return true;
  };
  res.end = (chunk, enc, cb) => {
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === 'string' ? enc : undefined));
    const raw = Buffer.concat(chunks);
    const ctype = String(res.getHeader('Content-Type') || '');
    const cbFn = typeof enc === 'function' ? enc : cb;
    if (!res.headersSent && raw.length > 512 && /text\/html|text\/css|javascript|application\/json|image\/svg\+xml/.test(ctype) && !res.getHeader('Content-Encoding')) {
      const gz = zlib.gzipSync(raw, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', gz.length);
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('ETag');
      return origEnd(gz, cbFn);
    }
    return origEnd(raw, cbFn);
  };
  next();
});
function requestOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}
app.get('/robots.txt', (req, res) => {
  const origin = requestOrigin(req);
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`);
});
app.get('/sitemap.xml', (req, res) => {
  const origin = requestOrigin(req);
  const urls = ['/', '/?mode=tiaowen', '/?mode=tuidao'];
  const body = urls.map((u) => `  <url><loc>${origin}${u}</loc><changefreq>weekly</changefreq></url>`).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders(res, filePath) {
    if (/\.(png|jpg|jpeg|webp|ico|mp3|woff2)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=86400');
  },
}));
app.use('/shared', express.static(path.join(ROOT, 'shared')));

const rooms = new Map();
const sockets = new Map(); // clientId -> ws（同一玩家只保留最新连接）
const startedAt = Date.now();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function timingsFromEnv() {
  const out = {};
  for (const [key, env] of [['turn', 'TURN_MS'], ['claim', 'CLAIM_MS'], ['phase', 'PHASE_MS'], ['rule', 'RULE_MS'], ['botDelay', 'BOT_DELAY_MS'], ['autoDelay', 'AUTO_DELAY_MS'], ['step', 'STEP_MS']]) {
    if (process.env[env] && Number.isFinite(Number(process.env[env]))) out[key] = Number(process.env[env]);
  }
  return out;
}

function makeCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // 连接正在关闭，忽略
  }
}

function sendError(ws, err) {
  if (err instanceof RoomError) {
    safeSend(ws, { type: 'error', code: err.code, message: err.message });
  } else {
    console.error('[ws] unexpected error:', err);
    safeSend(ws, { type: 'error', code: 'INTERNAL', message: '服务器开小差了，请重试' });
  }
}

function broadcastRoom(room) {
  if (!room) return;
  for (const p of room.players) {
    if (p.isBot) continue;
    const ws = sockets.get(p.id);
    if (!ws || ws.roomCode !== room.code) continue;
    safeSend(ws, { type: 'state', state: room.getPublicState(p.id) });
  }
}

function createRoom() {
  const code = makeCode();
  const room = new Room(code, { timings: timingsFromEnv() });
  room.onUpdate = (r) => broadcastRoom(r);
  rooms.set(code, room);
  return room;
}

function roomOf(ws) {
  if (!ws.roomCode || !ws.clientId) throw new RoomError('NO_ROOM', '你还没有进入房间');
  const room = rooms.get(ws.roomCode);
  if (!room) throw new RoomError('NO_ROOM', '房间不存在或已解散');
  return room;
}

function unbindSocket(ws) {
  if (ws.clientId && sockets.get(ws.clientId) === ws) sockets.delete(ws.clientId);
}

function leaveCurrentRoom(ws) {
  const code = ws.roomCode;
  const clientId = ws.clientId;
  unbindSocket(ws);
  ws.roomCode = null;
  ws.clientId = null;
  if (!code || !clientId) return;
  const room = rooms.get(code);
  if (!room) return;
  const res = room.leave(clientId);
  if (res && res.empty) {
    room._clearAllTimers();
    rooms.delete(code);
  } else {
    broadcastRoom(room);
  }
}

function bindToRoom(ws, room, clientId, name) {
  // 若这个连接之前在别的房间，先退出
  if (ws.roomCode && ws.roomCode !== room.code) leaveCurrentRoom(ws);
  else if (ws.roomCode === room.code && ws.clientId && ws.clientId !== clientId) leaveCurrentRoom(ws);
  const joined = room.join(name, clientId);
  const old = sockets.get(clientId);
  if (old && old !== ws) {
    old.clientId = null;
    old.roomCode = null;
    try {
      old.close(4001, 'replaced');
    } catch {
      // ignore
    }
  }
  sockets.set(clientId, ws);
  ws.clientId = clientId;
  ws.roomCode = room.code;
  safeSend(ws, { type: 'joined', code: room.code, seat: joined.seat, reconnected: joined.reconnected });
  broadcastRoom(room);
}

function cleanClientId(raw) {
  const s = String(raw || '');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(s)) throw new RoomError('BAD_CLIENT', '连接标识无效，请刷新页面重试');
  return s;
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function handleClose(conn) {
  const clientId = conn.clientId;
  const code = conn.roomCode;
  if (clientId && sockets.get(clientId) === conn) {
    sockets.delete(clientId);
    const room = rooms.get(code);
    if (room) {
      room.disconnect(clientId);
      broadcastRoom(room);
    }
  }
}

function handleClientMessage(conn, raw) {
  let msg;
  try {
    msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    safeSend(conn, { type: 'error', code: 'BAD_JSON', message: '消息格式错误' });
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;
  try {
    switch (msg.type) {
      case 'ping':
        safeSend(conn, { type: 'pong', t: Date.now() });
        break;
      case 'sync': {
        if (conn.roomCode) {
          const r = rooms.get(conn.roomCode);
          if (r) broadcastRoom(r);
        }
        break;
      }
      case 'create': {
        const clientId = cleanClientId(msg.clientId);
        const room = createRoom();
        bindToRoom(conn, room, clientId, msg.name);
        break;
      }
      case 'join': {
        const clientId = cleanClientId(msg.clientId);
        const code = String(msg.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{4,6}$/.test(code)) throw new RoomError('BAD_CODE', '请输入 4 位房间码');
        const room = rooms.get(code);
        if (!room) throw new RoomError('ROOM_NOT_FOUND', '没有找到这个房间，请检查房间码');
        bindToRoom(conn, room, clientId, msg.name);
        break;
      }
      case 'leave':
        leaveCurrentRoom(conn);
        safeSend(conn, { type: 'left' });
        break;
      case 'ready': {
        const room = roomOf(conn);
        room.setReady(conn.clientId, !!msg.ready);
        break;
      }
      case 'set_mode': {
        const room = roomOf(conn);
        room.setMode(conn.clientId, msg.mode);
        break;
      }
      case 'add_bot': {
        const room = roomOf(conn);
        room.addBot(conn.clientId);
        break;
      }
      case 'remove_bot': {
        const room = roomOf(conn);
        room.removeBot(conn.clientId, msg.seat);
        break;
      }
      case 'claim_host': {
        const room = roomOf(conn);
        room.claimHost(conn.clientId);
        break;
      }
      case 'start': {
        const room = roomOf(conn);
        room.startGame(conn.clientId);
        break;
      }
      case 'next_round': {
        const room = roomOf(conn);
        room.nextRound(conn.clientId);
        break;
      }
      case 'return_lobby': {
        const room = roomOf(conn);
        room.returnLobby(conn.clientId);
        break;
      }
      case 'swap': {
        const room = roomOf(conn);
        room.submitSwap(conn.clientId, msg.tiles);
        break;
      }
      case 'dingque': {
        const room = roomOf(conn);
        room.submitDingque(conn.clientId, msg.suit);
        break;
      }
      case 'game_action': {
        const room = roomOf(conn);
        room.handleGameAction(conn.clientId, msg);
        break;
      }
      case 'emote': {
        const room = roomOf(conn);
        const now = Date.now();
        if (now - conn.lastEmoteAt < 900) return;
        conn.lastEmoteAt = now;
        room.sendEmote(conn.clientId, msg.text);
        break;
      }
      default:
        safeSend(conn, { type: 'error', code: 'BAD_TYPE', message: '未知的请求类型' });
    }
  } catch (err) {
    sendError(conn, err);
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.roomCode = null;
  ws.clientId = null;
  ws.lastEmoteAt = 0;
  ws.missedPongs = 0;
  ws.on('pong', () => {
    ws.isAlive = true;
    ws.missedPongs = 0;
  });
  ws.on('message', (raw) => {
    ws.isAlive = true;
    ws.missedPongs = 0;
    handleClientMessage(ws, String(raw));
  });
  ws.on('close', () => handleClose(ws));
  ws.on('error', () => {});
});

/* ── HTTP 长轮询传输（WebSocket 被代理/隧道拦截时自动降级） ── */
const pollClients = new Map();
const POLL_WAIT_MS = Number(process.env.POLL_WAIT_MS) || 8000;
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS) || 15000;

function makePollConn(sid) {
  const conn = {
    isPoll: true,
    sid,
    readyState: 1,
    roomCode: null,
    clientId: null,
    lastEmoteAt: 0,
    lastSeen: Date.now(),
    detached: false,
    queue: [],
    waiter: null,
    lastBid: 0,
    lastBidMessages: null,
  };
  conn.send = (str) => {
    if (conn.readyState !== 1) return;
    conn.queue.push(String(str));
    if (conn.queue.length > 300) conn.queue.splice(0, conn.queue.length - 300);
    if (conn.waiter) {
      // 微任务延迟唤醒：让同一动作同步产生的 joined + state 攒进同一批，避免只发走第一条
      const target = conn.waiter;
      queueMicrotask(() => {
        if (conn.waiter === target) target();
      });
    }
  };
  conn.close = () => {
    if (conn.waiter) {
      // 微任务延迟唤醒：让同一动作同步产生的 joined + state 攒进同一批，避免只发走第一条
      const target = conn.waiter;
      queueMicrotask(() => {
        if (conn.waiter === target) target();
      });
    }
  };
  return conn;
}

app.post('/api/poll', (req, res) => {
  const raw = req.body && typeof req.body === 'object' ? req.body : {};
  let sid = String(raw.sid || '');
  let isNew = false;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sid)) sid = `p_${crypto.randomBytes(12).toString('base64url')}`;
  let conn = pollClients.get(sid);
  if (!conn) {
    conn = makePollConn(sid);
    pollClients.set(sid, conn);
    isNew = true;
  }
  conn.lastSeen = Date.now();
  const out = Array.isArray(raw.out) ? raw.out.slice(0, 30) : [];
  const isSendOnly = raw.wait === 0 || raw.wait === false;
  let reset = false;
  if (!isSendOnly && conn.detached) {
    conn.detached = false;
    reset = true;
  }
  const bid = Number(raw.bid) || 0;
  if (isSendOnly && out.length && bid && conn.lastBid === bid && Array.isArray(conn.lastBidMessages)) {
    res.json({ ok: true, sid, fresh: isNew, reset: false, messages: conn.lastBidMessages.slice() });
    return;
  }
  for (const item of out) handleClientMessage(conn, item);

  res.setHeader('Cache-Control', 'no-store');
  if (req.httpVersionMajor === 1 && (Number(raw.bid) > 0 || raw.loop === 1)) res.setHeader('Connection', 'close');
  if (isSendOnly) {
    // 发送通道：立刻确认；产生的状态广播会唤醒并下发给该连接自己的长轮询
    // 若有挂起的长轮询请求，消息留给长轮询统一投递；无挂起请求时由本响应直接带回
    const messages = (raw.loop === 1 || bid > 0) && !conn.waiter ? conn.queue.splice(0) : [];
    if (out.length && bid && !conn.waiter) {
      conn.lastBid = bid;
      conn.lastBidMessages = messages.slice();
    }
    res.json({ ok: true, sid, fresh: isNew, reset: false, messages });
    return;
  }

  let finished = false;
  const reply = () => {
    if (res.writableEnded) return;
    const messages = conn.queue.splice(0);
    res.json({ ok: true, sid, fresh: isNew, reset, messages });
  };
  if (conn.queue.length) {
    reply();
    return;
  }
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (conn.waiter === finish) conn.waiter = null;
    reply();
  };
  conn.waiter = finish;
  const timer = setTimeout(finish, POLL_WAIT_MS);
  // 注意：POST 的 req 'close' 在请求体读完时就会触发，必须监听 res 的 close 才能判断客户端中断
  res.on('close', () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (conn.waiter === finish) conn.waiter = null;
  });
});

const pollSweeper = setInterval(() => {
  const now = Date.now();
  for (const conn of pollClients.values()) {
    if (conn.detached) continue;
    if (!conn.clientId && !conn.roomCode) continue; // 从未入房或已主动离开，无需处理
    if (now - conn.lastSeen > POLL_TIMEOUT_MS) {
      handleClose(conn);
      conn.roomCode = null;
      conn.clientId = null;
      conn.detached = true;
      conn.queue.length = 0;
    }
  }
}, 3000);
pollSweeper.unref?.();

// 心跳与过期房间清理
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.missedPongs = (ws.missedPongs || 0) + 1;
      if (ws.missedPongs >= 3) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {
      // ignore
    }
  }
}, 30000);
heartbeat.unref?.();

const cleaner = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const onlineHumans = room.players.filter((p) => !p.isBot && p.connected).length;
    const stale = onlineHumans === 0 && now - room.updatedAt > 30 * 60 * 1000;
    const tooOld = now - room.createdAt > 8 * 60 * 60 * 1000 && room.status === 'lobby';
    if (stale || tooOld) {
      room._clearAllTimers();
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);
cleaner.unref?.();

app.get('/api/public-url', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.PUBLIC_BASE_URL) return res.json({ ok: true, url: process.env.PUBLIC_BASE_URL });
  try {
    const pidFile = path.join(ROOT, 'server', 'serveo-supervisor.pid');
    const urlFile = path.join(ROOT, 'server', 'public-url.txt');
    let pidOk = false;
    if (fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (pid > 0) { try { process.kill(pid, 0); pidOk = true; } catch { pidOk = false; } }
    }
    const url = fs.existsSync(urlFile) ? fs.readFileSync(urlFile, 'utf8').trim() : '';
    if (pidOk && /^https:\/\/[a-z0-9-]+(\.(serveousercontent\.com|serveo\.net))$/i.test(url)) return res.json({ ok: true, url });
  } catch { /* ignore */ }
  res.json({ ok: false, url: '' });
});
app.get('/api/health', (req, res) => {
  let humans = 0;
  let bots = 0;
  for (const room of rooms.values()) {
    humans += room.players.filter((p) => !p.isBot).length;
    bots += room.players.filter((p) => p.isBot).length;
  }
  res.json({
    ok: true,
    service: '麻酱Party',
    rooms: rooms.size,
    humans,
    bots,
    onlineSockets: sockets.size,
    pollingClients: pollClients.size,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    now: Date.now(),
  });
});

// 非接口/文件路径回退到入口页，方便搜索引擎与干净短链访问
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) return next();
  if (/\.[a-zA-Z0-9]{1,8}$/.test(req.path)) return next();
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

server.listen(PORT, HOST, () => {
  console.log(`麻酱Party已启动: http://localhost:${PORT}`);
  console.log(`WebSocket: ws://localhost:${PORT}/ws`);
});

function shutdown() {
  clearInterval(heartbeat);
  clearInterval(cleaner);
  for (const room of rooms.values()) room._clearAllTimers();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);