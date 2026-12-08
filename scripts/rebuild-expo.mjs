import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocketClient = require('ws');

const CANDIDATE_PORTS = [8081, 8082, 8083];

function requestUrl(url, method = 'GET', timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, timeout: timeoutMs }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size <= 262144) chunks.push(chunk);
      });
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve({ statusCode: res.statusCode ?? 0, size, body });
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms: ${url}`));
    });
    req.on('error', reject);
    req.end();
  });
}

function sendReloadBroadcast(port) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    try {
      const ws = new WebSocketClient(`ws://127.0.0.1:${port}/message`);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        finish(false);
      }, 2500);

      ws.on('open', () => {
        ws.send(JSON.stringify({ version: 2, method: 'reload' }), () => {
          clearTimeout(timer);
          setTimeout(() => {
            try {
              ws.close();
            } catch {}
            finish(true);
          }, 120);
        });
      });

      ws.on('error', () => {
        clearTimeout(timer);
        finish(false);
      });
    } catch {
      finish(false);
    }
  });
}

export async function findActiveMetroPorts() {
  const active = [];
  for (const port of CANDIDATE_PORTS) {
    try {
      const res = await requestUrl(`http://127.0.0.1:${port}/status`, 'GET', 1500);
      if (res.statusCode === 200 && res.body.includes('packager-status:running')) {
        active.push(port);
      }
    } catch {
      // port not listening
    }
  }
  return active;
}

export async function rebuildAndReloadPort(port) {
  const bundleRes = await requestUrl(
    `http://127.0.0.1:${port}/index.bundle?platform=android&dev=true&minify=false`,
    'GET',
    60000
  );
  if (bundleRes.statusCode !== 200) {
    throw new Error(
      `Metro on port ${port} failed bundle with HTTP ${bundleRes.statusCode}: ${bundleRes.body.slice(0, 300)}`
    );
  }

  const broadcastSent = await sendReloadBroadcast(port);

  let connectedDevices = 0;
  try {
    const jsonRes = await requestUrl(`http://127.0.0.1:${port}/json`, 'GET', 1500);
    if (jsonRes.statusCode === 200) {
      const targets = JSON.parse(jsonRes.body);
      if (Array.isArray(targets)) connectedDevices = targets.length;
    }
  } catch {
    // ignore
  }

  return { bytes: bundleRes.size, broadcastSent, connectedDevices };
}

async function main() {
  const ports = await findActiveMetroPorts();
  if (ports.length === 0) {
    console.log('[CA ProFlow Mobile] No active Metro bundler found on ports 8081-8083.');
    process.exit(0);
  }

  for (const port of ports) {
    const { bytes, broadcastSent, connectedDevices } = await rebuildAndReloadPort(port);
    console.log(
      `[CA ProFlow Mobile] Rebuilt bundle (${bytes} bytes) on port ${port} | reload broadcast: ${broadcastSent} | connected devices: ${connectedDevices}`
    );
  }
}

if (process.argv[1]?.endsWith('rebuild-expo.mjs')) {
  main().catch((err) => {
    console.error('[CA ProFlow Mobile] Rebuild failed:', err.message);
    process.exit(1);
  });
}
