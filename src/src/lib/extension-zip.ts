interface ZipEntry {
  name: string;
  content: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = entry.content;
    const crc = crc32(dataBuf);
    const size = dataBuf.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8); // Compression method: 0 (store)
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0x5421, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localChunks.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(0, 10); // Compression: store
    centralHeader.writeUInt16LE(0, 12); // Mod time
    centralHeader.writeUInt16LE(0x5421, 14); // Mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Relative offset

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralDir = Buffer.concat(centralChunks);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, endRecord]);
}

function sanitizeOrigin(rawOrigin: string): string {
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // ignore invalid URL
  }
  return 'http://localhost:3000';
}

export function buildChromeExtensionZip(appOrigin: string): Buffer {
  const safeOrigin = sanitizeOrigin(appOrigin);

  const manifest = {
    manifest_version: 3,
    name: 'Prime — Meeting Notetaker',
    version: '1.0.0',
    description:
      'One-click Zoom, Microsoft Teams, and Google Meet capture launcher for Prime.',
    permissions: ['tabs', 'activeTab'],
    host_permissions: [
      'https://meet.google.com/*',
      'https://*.zoom.us/*',
      'https://*.zoom.com/*',
      'https://teams.microsoft.com/*',
      'https://teams.live.com/*',
    ],
    action: {
      default_popup: 'popup.html',
      default_title: 'Prime Meeting Notetaker',
    },
  };

  const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Prime Notetaker</title>
    <style>
      body {
        margin: 0;
        width: 320px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #ffffff;
        color: #0f172a;
      }
      .wrap {
        padding: 16px;
      }
      .brand {
        font-size: 16px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .sub {
        margin-top: 4px;
        font-size: 12px;
        color: #64748b;
        line-height: 1.4;
      }
      .card {
        margin-top: 14px;
        padding: 12px;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        background: #f8fafc;
      }
      .label {
        font-size: 11px;
        font-weight: 600;
        color: #475569;
      }
      .value {
        margin-top: 4px;
        font-size: 12px;
        color: #0f172a;
        word-break: break-all;
      }
      .btn {
        display: block;
        width: 100%;
        margin-top: 12px;
        padding: 9px 14px;
        border: none;
        border-radius: 8px;
        background: #2563eb;
        color: #ffffff;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        text-align: center;
      }
      .btn:hover {
        background: #1d4ed8;
      }
      .btn-secondary {
        background: #ffffff;
        color: #334155;
        border: 1px solid #cbd5e1;
      }
      .btn-secondary:hover {
        background: #f1f5f9;
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="brand">Prime</div>
      <div class="sub">Free AI meeting notetaker for Zoom, Microsoft Teams, and Google Meet.</div>

      <div class="card">
        <div class="label" id="status-label">Active Tab</div>
        <div class="value" id="tab-info">Checking current meeting tab...</div>
      </div>

      <button class="btn" id="capture-btn">Capture This Call in Prime</button>
      <button class="btn btn-secondary" id="workspace-btn">Open Prime Workspace</button>
    </div>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupJs = `const PRIME_APP_URL = ${JSON.stringify(safeOrigin)};

function detectPlatform(url) {
  if (!url) return null;
  const lower = url.toLowerCase();
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) return 'Zoom';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'Microsoft Teams';
  if (lower.includes('meet.google.com')) return 'Google Meet';
  return null;
}

document.addEventListener('DOMContentLoaded', async () => {
  const statusLabel = document.getElementById('status-label');
  const tabInfo = document.getElementById('tab-info');
  const captureBtn = document.getElementById('capture-btn');
  const workspaceBtn = document.getElementById('workspace-btn');

  let activeUrl = '';
  let activeTitle = '';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeUrl = tab?.url || '';
    activeTitle = tab?.title || '';
    const platform = detectPlatform(activeUrl);

    if (platform) {
      statusLabel.textContent = platform + ' Call Detected';
      tabInfo.textContent = activeTitle || activeUrl;
    } else {
      statusLabel.textContent = 'No Active Call Detected';
      tabInfo.textContent = 'Open a Zoom, Teams, or Meet tab, or launch Prime Studio directly.';
      captureBtn.textContent = 'Open Prime Capture Studio';
    }
  } catch {
    statusLabel.textContent = 'Prime Launcher';
    tabInfo.textContent = 'Ready to launch Prime Capture Studio.';
  }

  captureBtn.addEventListener('click', () => {
    const target = new URL(PRIME_APP_URL);
    if (detectPlatform(activeUrl)) {
      target.searchParams.set('joinUrl', activeUrl);
      if (activeTitle) {
        target.searchParams.set('title', activeTitle.slice(0, 180));
      }
    } else {
      target.searchParams.set('tab', 'capture');
    }
    chrome.tabs.create({ url: target.toString() });
    window.close();
  });

  workspaceBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: PRIME_APP_URL });
    window.close();
  });
});
`;

  const readme = `Prime Chrome Extension (Manifest V3)
===================================

Connected Prime App URL: ${safeOrigin}

How to install in Google Chrome / Edge / Brave:
1. Extract this ZIP archive so you have a folder containing manifest.json, popup.html, and popup.js.
2. Open chrome://extensions in your browser.
3. Turn ON "Developer mode" (top-right toggle).
4. Click "Load unpacked" and select the extracted folder.
5. Pin "Prime — Meeting Notetaker" to your browser toolbar.
6. During any Zoom Web, Microsoft Teams, or Google Meet tab, click the Prime extension icon and press "Capture This Call in Prime".
`;

  return buildZipBuffer([
    {
      name: 'prime-chrome-extension/manifest.json',
      content: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
    },
    {
      name: 'prime-chrome-extension/popup.html',
      content: Buffer.from(popupHtml, 'utf8'),
    },
    {
      name: 'prime-chrome-extension/popup.js',
      content: Buffer.from(popupJs, 'utf8'),
    },
    {
      name: 'prime-chrome-extension/README.txt',
      content: Buffer.from(readme, 'utf8'),
    },
  ]);
}
