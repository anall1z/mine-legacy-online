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
const worldBlocks = new Map();
let nextId = 1;

wss.on('connection', ws => {
    const id = nextId++;
    players.set(id, { id, name: 'Игрок' + id, x: 0, y: 5, z: 0, yaw: 0 });
    ws._id = id;

    const total = 300 + 150; 
    const cycleTime = (Date.now() / 1000) % total; 

    ws.send(JSON.stringify({
        type: 'init', id,
        players: Array.from(players.values()),
        blocks: Array.from(worldBlocks.entries()).map(([k, b]) => { const [x, y, z] = k.split(',').map(Number); return { x, y, z, b }; }),
        cycleTime: cycleTime
    }));
    
    broadcast({ type: 'join', player: players.get(id) }, id);

    ws.on('message', msg => {
        try {
            const data = JSON.parse(msg);
            const p = players.get(id);
            if (!p) return;

            if (data.type === 'name') {
                p.name = data.name.substring(0, 12);
                broadcast({ type: 'name', id, name: p.name }, id);
            } else if (data.type === 'move') {
                p.x = data.x; p.y = data.y; p.z = data.z; p.yaw = data.yaw;
                broadcast({ type: 'move', id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, id);
            } else if (data.type === 'block') {
                const k = data.x + ',' + data.y + ',' + data.z;
                worldBlocks.set(k, data.b);
                broadcast({ type: 'block', x: data.x, y: data.y, z: data.z, b: data.b }, id);
            } else if (data.type === 'chat') {
                broadcast({ type: 'chat', name: p.name, text: data.text }, null);
            } else if (data.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong', time: data.time }));
            } else if (data.type === 'hit') {
                const targetWs = Array.from(wss.clients).find(c => c._id === data.target);
                if (targetWs && targetWs.readyState === 1) {
                    targetWs.send(JSON.stringify({ type: 'hit', dmg: data.dmg }));
                }
            }
        } catch (e) { console.log(e); }
    });

    ws.on('close', () => { players.delete(id); broadcast({ type: 'leave', id }); });
});

function broadcast(obj, exceptId) {
    const s = JSON.stringify(obj);
    wss.clients.forEach(c => { if (c.readyState === 1 && c._id !== exceptId) c.send(s); });
}
server.listen(PORT, () => console.log('Server on port ' + PORT));
