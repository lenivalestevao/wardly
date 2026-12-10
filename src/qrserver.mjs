// Tiny local web page that shows the pairing QR code (127.0.0.1 only).
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';

const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wardly: link WhatsApp</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:40px auto;text-align:center;color:#222}
img{width:280px;height:280px;image-rendering:pixelated}.ok{color:#0a7d33;font-size:1.3em}small{color:#666}</style>
<h2>Link your WhatsApp</h2>
<div id="box">Preparing QR code...</div>
<p><small>WhatsApp &gt; Settings &gt; Linked devices &gt; Link a device, then scan.<br>
Wardly runs on your computer and uses your own number.</small></p>
<script>
async function tick(){
  try{const s=await (await fetch('/status')).json();
    const b=document.getElementById('box');
    if(s.connected){b.innerHTML='<p class="ok">Connected. You can close this tab.</p>';return}
    if(s.qr)b.innerHTML='<img alt="QR code" src="'+s.qr+'">';
  }catch(e){}
  setTimeout(tick,1500)}
tick()
</script>`;

export function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try { spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* headless */ }
}

export class QrServer {
  constructor({ port = 3939, toDataUrl } = {}) {
    this.port = port;
    this.toDataUrl = toDataUrl;
    this.qr = null;
    this.connected = false;
    this.server = createServer((req, res) => {
      if (req.url === '/status') {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ connected: this.connected, qr: this.qr }));
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(PAGE);
    });
  }
  listen() {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, '127.0.0.1', () => resolve(`http://127.0.0.1:${this.server.address().port}`));
    });
  }
  async setQr(raw) { this.qr = this.toDataUrl ? await this.toDataUrl(raw) : null; }
  setConnected() { this.connected = true; }
  close() { this.server.close(); }
}
