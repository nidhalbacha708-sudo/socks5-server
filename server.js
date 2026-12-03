const net = require('net');
const http = require('http');

const USER = process.env.SOCKS_USER;
const PASS = process.env.SOCKS_PASS;
const SOCKS_PORT = +process.env.SOCKS_PORT || 1080;
const HTTP_PORT = +process.env.PORT || 8080;
if (!USER || !PASS) { console.error('Set SOCKS_USER and SOCKS_PASS'); process.exit(1); }

const socks = net.createServer((c) => {
  c.on('error', () => {});
  let stage = 0, buf = Buffer.alloc(0);
  const need = (n) => buf.length >= n;
  c.on('data', function onData(d) {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (stage === 0) { // greeting
        if (!need(2)) return;
        const n = buf[1]; if (!need(2 + n)) return;
        if (buf[0] !== 5 || !buf.subarray(2, 2 + n).includes(2)) { c.end(Buffer.from([5, 0xff])); return; }
        c.write(Buffer.from([5, 2])); buf = buf.subarray(2 + n); stage = 1;
      } else if (stage === 1) { // user/pass
        if (!need(2)) return;
        const ul = buf[1]; if (!need(2 + ul + 1)) return;
        const pl = buf[2 + ul]; if (!need(3 + ul + pl)) return;
        const u = buf.subarray(2, 2 + ul).toString(), p = buf.subarray(3 + ul, 3 + ul + pl).toString();
        if (u !== USER || p !== PASS) { c.end(Buffer.from([1, 1])); return; }
        c.write(Buffer.from([1, 0])); buf = buf.subarray(3 + ul + pl); stage = 2;
      } else if (stage === 2) { // request
        if (!need(5)) return;
        if (buf[1] !== 1) { c.end(Buffer.from([5, 7, 0, 1, 0, 0, 0, 0, 0, 0])); return; }
        let host, off;
        const t = buf[3];
        if (t === 1) { if (!need(10)) return; host = [...buf.subarray(4, 8)].join('.'); off = 8; }
        else if (t === 3) { const l = buf[4]; if (!need(7 + l)) return; host = buf.subarray(5, 5 + l).toString(); off = 5 + l; }
        else if (t === 4) { if (!need(22)) return; const b = buf.subarray(4, 20); host = Array.from({ length: 8 }, (_, i) => b.readUInt16BE(i * 2).toString(16)).join(':'); off = 20; }
        else { c.end(Buffer.from([5, 8, 0, 1, 0, 0, 0, 0, 0, 0])); return; }
        const port = buf.readUInt16BE(off);
        const rest = buf.subarray(off + 2);
        stage = 3; c.removeListener('data', onData); c.pause();
        const r = net.connect(port, host, () => {
          c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
          if (rest.length) r.write(rest);
          c.pipe(r); r.pipe(c); c.resume();
        });
        r.on('error', () => { try { c.end(Buffer.from([5, 5, 0, 1, 0, 0, 0, 0, 0, 0])); } catch {} });
        c.on('close', () => r.destroy()); r.on('close', () => c.destroy());
        return;
      }
    }
  });
});
socks.listen(SOCKS_PORT, '0.0.0.0', () => console.log('SOCKS5 on', SOCKS_PORT));

http.createServer((q, s) => {
  s.setHeader('content-type', 'text/html; charset=utf-8');
  s.end('<!doctype html><meta charset=utf-8><body style="font-family:sans-serif;text-align:center;margin-top:20vh"><h1>SOCKS5 server running</h1><p>Port ' + SOCKS_PORT + '</p>');
}).listen(HTTP_PORT, '0.0.0.0');
