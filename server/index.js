const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const rooms = new Map();

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('remote-screen relay ok');
});

const wss = new WebSocketServer({ server, maxPayload: 4 * 1024 * 1024 });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const role = url.searchParams.get('role');
  const code = url.searchParams.get('code') || '';

  if (code.length < 8 || !['host', 'controller'].includes(role)) {
    ws.close(1008, 'bad request');
    return;
  }

  let room = rooms.get(code);
  if (!room) {
    room = { host: null, controllers: new Set() };
    rooms.set(code, room);
  }

  if (role === 'host') {
    if (room.host && room.host !== ws) room.host.close(1000, 'replaced');
    room.host = ws;
  } else {
    room.controllers.add(ws);
  }

  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data, isBinary) => {
    if (role === 'host') {
      if (!isBinary) return;
      for (const c of room.controllers) {
        if (c.readyState === 1 && c.bufferedAmount < 1000000) {
          c.send(data, { binary: true });
        }
      }
    } else {
      if (isBinary) return;
      if (room.host && room.host.readyState === 1) {
        room.host.send(data.toString());
      }
    }
  });

  ws.on('close', () => {
    if (role === 'host' && room.host === ws) room.host = null;
    room.controllers.delete(ws);
    if (!room.host && room.controllers.size === 0) rooms.delete(code);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log('listening on ' + PORT));
