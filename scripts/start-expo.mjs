import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findActiveMetroPorts, rebuildAndReloadPort } from './rebuild-expo.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function pickLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('virtual') ||
      lowerName.includes('vmware') ||
      lowerName.includes('loopback');

    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;
      candidates.push({
        name,
        address: addr.address,
        isVirtual,
        isWifi: lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan'),
        is192: addr.address.startsWith('192.168.'),
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.isVirtual !== b.isVirtual) return a.isVirtual ? 1 : -1;
    if (a.isWifi !== b.isWifi) return a.isWifi ? -1 : 1;
    if (a.is192 !== b.is192) return a.is192 ? -1 : 1;
    return 0;
  });

  return candidates[0]?.address || null;
}

const env = { ...process.env };
if (!env.REACT_NATIVE_PACKAGER_HOSTNAME) {
  const lanIp = pickLanIp();
  if (lanIp) {
    env.REACT_NATIVE_PACKAGER_HOSTNAME = lanIp;
    console.log(`[CA ProFlow Mobile] Using LAN host IP: ${lanIp}`);
  }
}

const rawArgs = process.argv.slice(2);
const noClear = rawArgs.includes('--no-clear');
const expoArgs = rawArgs.filter((arg) => arg !== '--no-clear');
if (!noClear && !expoArgs.includes('--clear') && !expoArgs.includes('-c')) {
  expoArgs.push('--clear');
}

const expoCliPath = path.join(projectRoot, 'node_modules', 'expo', 'bin', 'cli');
const child = fs.existsSync(expoCliPath)
  ? spawn(process.execPath, [expoCliPath, 'start', ...expoArgs], {
      cwd: projectRoot,
      stdio: 'inherit',
      env,
    })
  : spawn('npx', ['expo', 'start', ...expoArgs], {
      cwd: projectRoot,
      stdio: 'inherit',
      shell: true,
      env,
    });

// Watch source files and auto-trigger bundle rebuild + Expo Go reload after edits
let rebuildTimer = null;
let rebuilding = false;
let pendingReason = null;
const watchers = [];

async function triggerAutoRebuild(reasonFile) {
  if (rebuilding) {
    pendingReason = reasonFile;
    return;
  }
  rebuilding = true;
  try {
    const ports = await findActiveMetroPorts();
    for (const port of ports) {
      const { bytes, broadcastSent, connectedDevices } = await rebuildAndReloadPort(port);
      console.log(
        `[CA ProFlow Mobile] Auto-rebuilt (${bytes} bytes, devices: ${connectedDevices}, reload: ${broadcastSent}) on port ${port} after change: ${reasonFile}`
      );
    }
  } catch (err) {
    console.warn(`[CA ProFlow Mobile] Auto-rebuild notice: ${err.message}`);
  } finally {
    rebuilding = false;
    if (pendingReason) {
      const next = pendingReason;
      pendingReason = null;
      scheduleRebuild(next);
    }
  }
}

function scheduleRebuild(filename) {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    void triggerAutoRebuild(filename || 'project file');
  }, 800);
}

for (const relTarget of ['src', 'App.tsx', 'index.ts', 'app.json']) {
  const fullTarget = path.join(projectRoot, relTarget);
  if (!fs.existsSync(fullTarget)) continue;
  try {
    const isDir = fs.statSync(fullTarget).isDirectory();
    const watcher = fs.watch(fullTarget, { recursive: isDir }, (_eventType, file) => {
      scheduleRebuild(file ? `${relTarget}/${file}` : relTarget);
    });
    watchers.push(watcher);
  } catch {
    // Ignore watcher errors on unsupported platforms
  }
}

child.on('exit', (code) => {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  for (const w of watchers) w.close();
  process.exit(code ?? 0);
});
