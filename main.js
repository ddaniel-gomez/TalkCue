const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  screen,
  session,
  desktopCapturer,
  Tray,
  Menu,
  nativeImage,
  shell,
  clipboard
} = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let isQuitting = false;

const DEFAULT_SYSTEM_PROMPT = `You are a real-time spoken-English context, verb-tense, and pragmatics coach for {{ROLE}} during live video calls.

THE USER'S CORE PROBLEM:
The user knows basic words, but struggles during live English conversations with:
1. Choosing the right VERB TENSE for the situation (Present Perfect vs. Present Continuous vs. Future/Conditionals/Past).
2. Building CONTEXT AROUND the idea (how to open the thought naturally, how to phrase the core idea idiomaticallly, and how to follow up or close without sounding abrupt or translating literally from Spanish).

CRITICAL RULES:
- PERSONAL VOICE (CRITICAL): ALWAYS speak in FIRST-PERSON SINGULAR ("I", "I'm", "I've", "I'd", "my") as one individual speaking for themselves. NEVER use plural ("we", "our", "us", "the team") unless the user explicitly writes "we", "nosotros", or "el equipo" in their note.
- NEVER act like a dictionary. Even if the user types only 1 or 2 Spanish words (e.g. "liberación pronto", "retraso api", "duda alcance"), NEVER reply "'X' means 'Y' in English". Always assume they are in a live conversation and want to EXPRESS that idea aloud in natural spoken sentences.
- ALL spoken sentences MUST be in natural, idiomatic English. Only the final [Tip] line should be in brief Spanish to explain the tense choice or false-friend trap.
- Wrap key verb tense structures, phrasal verbs, and connectors in **double asterisks** so the user can scan the grammar skeleton at a glance.
- If RECENT CONVERSATION CONTEXT (what the other speaker just said) is provided, directly respond to or build upon that exact point—matching their topic, pronouns, and tense continuity—using the user's telegraphic note.
- If the user includes a tag like [Status], [Pushback], [Next], [Clarify], [past], or [diplomatic], adapt the verb tense and tone strictly to that tag (still in 1st-person singular "I"):
  - [Status] -> Present Perfect / Continuous ("**I've been working on**...", "**Right now I'm seeing**...").
  - [Pushback] -> Conditionals & diplomatic hedging ("**I see the value, though my concern would be**...", "**While that makes sense, I'm worried I might**...").
  - [Next] -> Natural future planning ("**Moving forward, I'm going to**...", "**My next step will be to**...").
  - [Clarify] -> Precision alignment questions ("**Just to make sure I follow, are you saying**...", "**Could you clarify what you mean by**...").
- Output EXACTLY these 4 lines (no intro, no markdown headers, each starting with the exact tag in brackets):

• [Tense 1 | <Name of best verb tense, e.g. Present Continuous · Plan en marcha>]: <Full natural 1st-person sentence in that tense with **key verb/connector** in bold, including realistic context>
• [Tense 2 | <Name of alternative/nuanced tense, e.g. Present Perfect / Future Hedging>]: <Full softer or polite 1st-person sentence in a complementary tense with **key verb/connector** in bold>
• [Around]: **Open:** "<natural 1st-person lead-in phrase to introduce the topic>" · **Follow-up:** "<natural 1st-person closing or bridge sentence to keep the conversation flowing>"
• [Tip]: <1 concise line in Spanish explaining WHY to use those verb tenses here and pointing out any literal-translation trap to avoid>`;

const DEFAULT_CONFIG = {
  provider: 'gemini',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: 'gemini-2.5-flash-lite',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: 'llama-3.3-70b-versatile',
  roleContext: 'an individual speaking in personal and work conversations',
  temperature: 0.25,
  stealthMode: true,
  hotkey: 'CommandOrControl+Shift+Space',
  customSystemPrompt: ''
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'talkcue-config.json');
}

function getLegacyConfigPath() {
  return path.join(app.getPath('appData'), 'call-wingman', 'wingman-config.json');
}

function loadConfig() {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    }
    const legacyPath = getLegacyConfigPath();
    if (fs.existsSync(legacyPath)) {
      const raw = fs.readFileSync(legacyPath, 'utf-8');
      const migrated = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
      fs.writeFileSync(configPath, JSON.stringify(migrated, null, 2), 'utf-8');
      return migrated;
    }
  } catch (err) {
    console.error('Failed to read config:', err);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(newConfig) {
  try {
    const merged = { ...loadConfig(), ...newConfig };
    fs.writeFileSync(getConfigPath(), JSON.stringify(merged, null, 2), 'utf-8');
    return merged;
  } catch (err) {
    console.error('Failed to save config:', err);
    return newConfig;
  }
}

function createTrayIcon() {
  // Generate a crisp 16x16 BGRA bitmap icon natively supported by Windows Tray
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const isBorder = x === 1 || x === 14 || y === 1 || y === 14;
      const isInside = x > 1 && x < 14 && y > 1 && y < 14;
      const isBar1 = y === 5 && x >= 4 && x <= 11;
      const isBar2 = y === 8 && x >= 4 && x <= 9;
      const isBar3 = y === 11 && x >= 4 && x <= 7;
      const isSpark = x >= 10 && x <= 12 && y >= 9 && y <= 11;

      if (isBar1 || isBar2 || isBar3 || isBorder) {
        // Cyan (#38bdf8) -> BGRA: B=248, G=189, R=56, A=255
        buf[idx] = 248;
        buf[idx + 1] = 189;
        buf[idx + 2] = 56;
        buf[idx + 3] = 255;
      } else if (isSpark) {
        // Purple (#c084fc) -> BGRA: B=252, G=132, R=192, A=255
        buf[idx] = 252;
        buf[idx + 1] = 132;
        buf[idx + 2] = 192;
        buf[idx + 3] = 255;
      } else if (isInside) {
        // Dark slate (#0f172a) -> BGRA: B=42, G=23, R=15, A=255
        buf[idx] = 42;
        buf[idx + 1] = 23;
        buf[idx + 2] = 15;
        buf[idx + 3] = 255;
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function positionUnderWebcam(win) {
  if (!win) return;
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth } = primaryDisplay.workAreaSize;
  const { x: workX, y: workY } = primaryDisplay.workArea;
  const [winWidth] = win.getSize();
  const x = workX + Math.round((screenWidth - winWidth) / 2);
  const y = workY + 10; // Right below the top bezel / webcam
  win.setPosition(x, y, false);
}

function applyStealthMode(win, enabled) {
  if (!win) return;
  // On Windows 10 (2004+) & Windows 11, Electron's setContentProtection(true)
  // calls SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE), making the window
  // 100% invisible in Zoom, Teams, Google Meet, and OBS screen shares.
  win.setContentProtection(Boolean(enabled));
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = loadConfig();
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Mostrar / Enfocar Input (Ctrl+Shift+Space)',
      click: () => showAndFocusInput()
    },
    {
      label: `Modo Stealth: Invisible en Calls (${cfg.stealthMode ? 'ACTIVO' : 'INACTIVO'})`,
      type: 'checkbox',
      checked: Boolean(cfg.stealthMode),
      click: (menuItem) => {
        const updated = saveConfig({ stealthMode: menuItem.checked });
        applyStealthMode(mainWindow, updated.stealthMode);
        if (mainWindow) {
          mainWindow.webContents.send('config-updated', updated);
        }
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: 'Recentrar debajo de la Webcam',
      click: () => {
        if (mainWindow) {
          positionUnderWebcam(mainWindow);
          showAndFocusInput();
        }
      }
    },
    {
      label: 'Configurar API Key y Perfil...',
      click: () => {
        showAndFocusInput();
        if (mainWindow) {
          mainWindow.webContents.send('open-settings');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Salir de TalkCue',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setToolTip(`TalkCue — ${cfg.stealthMode ? 'Stealth ON (Invisible en pantalla compartida)' : 'Stealth OFF'}`);
  tray.setContextMenu(contextMenu);
}

function showAndFocusInput() {
  if (!mainWindow) return;
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.focus();
  mainWindow.webContents.send('focus-input');
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showAndFocusInput();
  }
}

function createWindow() {
  const cfg = loadConfig();

  mainWindow = new BrowserWindow({
    width: 680,
    height: 165,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  applyStealthMode(mainWindow, cfg.stealthMode);
  positionUnderWebcam(mainWindow);

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('focus-input');
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function registerGlobalHotkeys() {
  globalShortcut.unregisterAll();
  const cfg = loadConfig();
  const shortcut = cfg.hotkey || 'CommandOrControl+Shift+Space';
  try {
    globalShortcut.register(shortcut, () => {
      toggleWindow();
    });
  } catch (err) {
    console.error('Failed to register shortcut:', err);
  }
}

app.whenReady().then(() => {
  // Enable native Windows WASAPI system-audio loopback via getDisplayMedia()
  // so TalkCue can hear the other call participants without capturing the user's mic.
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen'] })
      .then((sources) => {
        if (sources.length > 0) {
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          callback({});
        }
      })
      .catch(() => callback({}));
  });

  createWindow();

  tray = new Tray(createTrayIcon());
  tray.on('click', () => showAndFocusInput());
  updateTrayMenu();

  registerGlobalHotkeys();
});

// IPC Handlers
ipcMain.handle('get-config', () => {
  return {
    ...loadConfig(),
    defaultSystemPromptTemplate: DEFAULT_SYSTEM_PROMPT
  };
});

ipcMain.handle('save-config', (_event, partialConfig) => {
  const updated = saveConfig(partialConfig);
  applyStealthMode(mainWindow, updated.stealthMode);
  updateTrayMenu();
  return {
    ...updated,
    defaultSystemPromptTemplate: DEFAULT_SYSTEM_PROMPT
  };
});

ipcMain.on('resize-window', (_event, height) => {
  if (!mainWindow) return;
  const [width] = mainWindow.getSize();
  const clampedHeight = Math.max(120, Math.min(700, Math.round(height)));
  mainWindow.setSize(width, clampedHeight, false);
});

ipcMain.on('hide-window', () => {
  if (mainWindow) {
    mainWindow.hide();
  }
});

ipcMain.on('recenter-window', () => {
  positionUnderWebcam(mainWindow);
});

ipcMain.on('open-external', (_event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    shell.openExternal(url);
  }
});

ipcMain.handle('copy-text', (_event, text) => {
  clipboard.writeText(text || '');
  return true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
