const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const http = require('http');
const https = require('https');

/**
 * Honest limits for this repo:
 * - Production build preset is Cloudflare Worker (.output/server is NOT a Node HTTP server).
 * - Spawning .output/server/index.mjs locally will never stay up on port 38291.
 * - This shell only opens an already-reachable URL (local dev or online workbench).
 */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;

function resolveStartPath() {
  let startPath = process.env.SHUOGPT_START_PATH || '/contact';
  try {
    const cfg = require('./contact-beta.json');
    if (cfg && typeof cfg.startPath === 'string' && cfg.startPath.trim()) {
      startPath = cfg.startPath.trim();
    }
  } catch {
    /* optional */
  }
  if (!startPath.startsWith('/')) startPath = `/${startPath}`;
  return startPath;
}

function probe(url, timeoutMs = 2000) {
  return new Promise((resolve) => {
    try {
      const lib = url.startsWith('https') ? https : http;
      const req = lib.get(url, { timeout: timeoutMs }, (res) => {
        res.resume();
        resolve(res.statusCode && res.statusCode < 500);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

async function pickUrl() {
  const startPath = resolveStartPath();
  const localDev = `http://127.0.0.1:8081${startPath}`;

  if (await probe(localDev)) return { url: localDev, mode: 'local-dev' };

  return { url: null, mode: 'none' };
}

async function createWindow(target) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    dialog.showErrorBox(
      '页面加载失败',
      `地址：${url}\n错误 ${code}: ${desc}`,
    );
  });

  await mainWindow.loadURL(target.url);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  const target = await pickUrl();
  if (!target.url) {
    dialog.showErrorBox(
      '验收壳打不开页面',
      [
        '本仓正式构建是 Cloudflare Worker，不能在本机伪装成 Node 服务（所以以前的 38291 会失败——不是你的操作问题）。',
        '',
        '本机页面没开时，这个壳不会再打开任何旧网址。',
        '',
        'darwin 退出逻辑只是：Windows 关窗口就退出程序；Mac 可留在程序坞。与监听无关。',
      ].join('\n'),
    );
    app.quit();
    return;
  }

  await createWindow(target);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(target);
    }
  });
});

// Windows/Linux: last window closed → quit. macOS keeps app in dock (Electron convention).
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
