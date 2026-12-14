const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
        fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
            if (err) { res.writeHead(500); res.end('index.html not found'); return; }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(data);
        });
    } else { res.writeHead(404); res.end('Not found'); }
});

const wss = new WebSocket.Server({ server });
const players = new Map();
const accounts = new Map(); // login -> pass (в реале нужен хэш!)
const worldBlocks = new Map();
let nextId = 1;

wss.on('connection', ws => {
    ws._id = nextId++;
    ws._authed = false;

    ws.on('message', msg => {
        try {
            const data = JSON.parse(msg);

            if (data.type === 'register') {
                if (accounts.has(data.login)) { ws.send(JSON.stringify({ type: 'auth_err', msg: 'Логин занят' })); return; }
                accounts.set(data.login, data.pass);
                ws._authed = true; ws._name = data.login;
                players.set(ws._id, { id: ws._id, name: data.login, x: 0, y: 5, z: 0, yaw: 0 });
                ws.send(JSON.stringify({ type: 'auth_ok', id: ws._id, blocks: blocksArray() }));
                broadcast({ type: 'join', player: players.get(ws._id) }, ws._id);
                return;
            }
            if (data.type === 'login') {
                if (!accounts.has(data.login) || accounts.get(data.login) !== data.pass) { ws.send(JSON.stringify({ type: 'auth_err', msg: 'Неверный логин или пароль' })); return; }
                ws._authed = true; ws._name = data.login;
                players.set(ws._id, { id: ws._id, name: data.login, x: 0, y: 5, z: 0, yaw: 0 });
                ws.send(JSON.stringify({ type: 'auth_ok', id: ws._id, blocks: blocksArray() }));
                broadcast({ type: 'join', player: players.get(ws._id) }, ws._id);
                return;
            }

            if (!ws._authed) { ws.send(JSON.stringify({ type: 'auth_err', msg: 'Сначала войдите' })); return; }
            const p = players.get(ws._id); if (!p) return;

            if (data.type === 'move') {
                p.x = data.x; p.y = data.y; p.z = data.z; p.yaw = data.yaw;
                broadcast({ type: 'move', id: ws._id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, ws._id);
            } else if (data.type === 'block') {
                const k = data.x + ',' + data.y + ',' + data.z;
                worldBlocks.set(k, data.b);
                broadcast({ type: 'block', x: data.x, y: data.y, z: data.z, b: data.b }, ws._id);
            } else if (data.type === 'chat') {
                broadcast({ type: 'chat', name: p.name, text: data.text }, null);
            }
        } catch (e) { console.log(e); }
    });

    ws.on('close', () => { players.delete(ws._id); broadcast({ type: 'leave', id: ws._id }); });
});

function blocksArray() { return Array.from(worldBlocks.entries()).map(([k, b]) => { const [x, y, z] = k.split(',').map(Number); return { x, y, z, b }; }); }
function broadcast(obj, exceptId) { const s = JSON.stringify(obj); wss.clients.forEach(c => { if (c.readyState === 1 && c._id !== exceptId) c.send(s); }); }
server.listen(PORT, () => console.log('Server on port ' + PORT));
