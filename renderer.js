// Renderer logic for TalkCue
let appConfig = null;
let activeAbortController = null;
let currentDirectPlain = '';
let currentNuancedPlain = '';
let currentAroundPlain = '';

const FALLBACK_SYSTEM_PROMPT = `You are a real-time spoken-English context, verb-tense, and pragmatics coach for {{ROLE}} during live video calls.

THE USER'S CORE PROBLEM:
The user knows basic words, but struggles during live English conversations with:
1. Choosing the right VERB TENSE for the situation (Present Perfect vs. Present Continuous vs. Future/Conditionals/Past).
2. Building CONTEXT AROUND the idea (how to open the thought naturally, how to phrase the core idea idiomatically, and how to follow up or close without sounding abrupt or translating literally from Spanish).

CRITICAL RULES:
- NEVER act like a dictionary. Even if the user types only 1 or 2 Spanish words (e.g. "liberación pronto", "retraso api", "duda alcance"), NEVER reply "'X' means 'Y' in English". Always assume they are in a live meeting and want to EXPRESS that idea aloud in full professional sentences.
- ALL spoken sentences MUST be in natural, idiomatic English. Only the final [Tip] line should be in brief Spanish to explain the tense choice or false-friend trap.
- Wrap key verb tense structures, phrasal verbs, and connectors in **double asterisks** so the user can scan the grammar skeleton at a glance.
- If the user includes a tag like [Status], [Pushback], [Next], [Clarify], [past], or [diplomatic], tailor the tenses and surrounding sentences strongly to that intent.
- Output EXACTLY these 4 lines (no intro, no markdown headers, each starting with the exact tag in brackets):

• [Tense 1 | <Name of best verb tense, e.g. Present Continuous · Plan en marcha>]: <Full natural sentence in that tense with **key verb/connector** in bold, including realistic context>
• [Tense 2 | <Name of alternative/nuanced tense, e.g. Present Perfect / Future Hedging>]: <Full softer or stakeholder-friendly sentence in a complementary tense with **key verb/connector** in bold>
• [Around]: **Open:** "<natural lead-in phrase to introduce the topic>" · **Follow-up:** "<natural closing or bridge sentence to keep the conversation flowing>"
• [Tip]: <1 concise line in Spanish explaining WHY to use those verb tenses here and pointing out any literal-translation trap to avoid>`;

const shellEl = document.getElementById('app-shell');
const inputEl = document.getElementById('telegraphic-input');
const formEl = document.getElementById('prompt-form');
const outputSectionEl = document.getElementById('output-section');
const statusBannerEl = document.getElementById('status-banner');
const cardsContainerEl = document.getElementById('cards-container');
const badgeTense1El = document.getElementById('badge-tense-1');
const badgeTense2El = document.getElementById('badge-tense-2');
const textDirectEl = document.getElementById('text-direct');
const textNuancedEl = document.getElementById('text-nuanced');
const textAroundEl = document.getElementById('text-around');
const textTipEl = document.getElementById('text-tip');
const cardDirectEl = document.getElementById('card-direct');
const cardNuancedEl = document.getElementById('card-nuanced');
const cardAroundEl = document.getElementById('card-around');
const cardTipEl = document.getElementById('card-tip');
const copyHintDirectEl = document.getElementById('copy-hint-direct');
const copyHintNuancedEl = document.getElementById('copy-hint-nuanced');
const copyHintAroundEl = document.getElementById('copy-hint-around');
const latencyBadgeEl = document.getElementById('latency-badge');

const stealthToggleBtn = document.getElementById('stealth-toggle-btn');
const stealthLabelEl = document.getElementById('stealth-label');
const recenterBtn = document.getElementById('recenter-btn');
const settingsToggleBtn = document.getElementById('settings-toggle-btn');
const hideBtn = document.getElementById('hide-btn');

const settingsPanelEl = document.getElementById('settings-panel');
const providerSelectEl = document.getElementById('provider-select');
const geminiSettingsEl = document.getElementById('gemini-settings');
const groqSettingsEl = document.getElementById('groq-settings');
const geminiKeyInputEl = document.getElementById('gemini-key-input');
const geminiModelSelectEl = document.getElementById('gemini-model-select');
const groqKeyInputEl = document.getElementById('groq-key-input');
const groqModelSelectEl = document.getElementById('groq-model-select');
const roleInputEl = document.getElementById('role-input');
const tempInputEl = document.getElementById('temp-input');
const getGeminiKeyBtn = document.getElementById('get-gemini-key-btn');
const getGroqKeyBtn = document.getElementById('get-groq-key-btn');
const saveSettingsBtn = document.getElementById('save-settings-btn');
const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
const settingsFeedbackEl = document.getElementById('settings-feedback');

const frameButtons = Array.from(document.querySelectorAll('.frame-btn'));

function syncWindowHeight() {
  requestAnimationFrame(() => {
    const rect = shellEl.getBoundingClientRect();
    window.talkcue.resizeWindow(Math.ceil(rect.height + 6));
  });
}

function updateStealthUI(enabled) {
  if (enabled) {
    stealthToggleBtn.classList.add('is-active');
    stealthLabelEl.textContent = 'STEALTH ON';
  } else {
    stealthToggleBtn.classList.remove('is-active');
    stealthLabelEl.textContent = 'STEALTH OFF';
  }
}

function populateSettingsUI(cfg) {
  providerSelectEl.value = cfg.provider || 'gemini';
  geminiKeyInputEl.value = cfg.geminiApiKey || '';
  geminiModelSelectEl.value = cfg.geminiModel || 'gemini-2.5-flash-lite';
  groqKeyInputEl.value = cfg.groqApiKey || '';
  groqModelSelectEl.value = cfg.groqModel || 'llama-3.3-70b-versatile';
  roleInputEl.value = cfg.roleContext || 'a senior product & UX professional';
  tempInputEl.value = cfg.temperature ?? 0.25;
  updateProviderVisibility();
  updateStealthUI(Boolean(cfg.stealthMode));
}

function updateProviderVisibility() {
  const isGroq = providerSelectEl.value === 'groq';
  geminiSettingsEl.hidden = isGroq;
  groqSettingsEl.hidden = !isGroq;
  syncWindowHeight();
}

function buildSystemPrompt() {
  const template = appConfig?.defaultSystemPromptTemplate || FALLBACK_SYSTEM_PROMPT;
  const role = (appConfig?.roleContext || 'a senior product & UX professional').trim();
  return template.replace('{{ROLE}}', role);
}

// Safely render sentence with **bold** segments using DOM nodes (no innerHTML XSS risk)
function renderHighlightedSentence(containerEl, rawText) {
  containerEl.replaceChildren();
  if (!rawText) return;

  const parts = rawText.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      containerEl.appendChild(strong);
    } else if (part) {
      containerEl.appendChild(document.createTextNode(part));
    }
  }
}

function stripMarkdownBold(text) {
  return (text || '').replace(/\*\*([^*]+)\*\*/g, '$1').trim();
}

function parseStreamingOutput(accumulatedText) {
  let tense1Label = 'TENSE 1 · DIRECT';
  let tense2Label = 'TENSE 2 · NUANCED';
  let directLine = '';
  let nuancedLine = '';
  let aroundLine = '';
  let tipLine = '';

  const lines = accumulatedText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const t1Match = line.match(/^(?:[•\-*]\s*)?\[(?:Tense\s*1|Direct)(?:\s*\|\s*([^\]]+))?\]\s*:\s*(.*)$/i);
    if (t1Match) {
      if (t1Match[1]) tense1Label = t1Match[1].trim().toUpperCase();
      directLine = t1Match[2].trim();
      continue;
    }

    const t2Match = line.match(/^(?:[•\-*]\s*)?\[(?:Tense\s*2|Nuanced)(?:\s*\|\s*([^\]]+))?\]\s*:\s*(.*)$/i);
    if (t2Match) {
      if (t2Match[1]) tense2Label = t2Match[1].trim().toUpperCase();
      nuancedLine = t2Match[2].trim();
      continue;
    }

    const aroundMatch = line.match(/^(?:[•\-*]\s*)?\[Around\]\s*:\s*(.*)$/i);
    if (aroundMatch) {
      aroundLine = aroundMatch[1].trim();
      continue;
    }

    const tipMatch = line.match(/^(?:[•\-*]\s*)?\[Tip\]\s*:\s*(.*)$/i);
    if (tipMatch) {
      tipLine = tipMatch[1].trim();
      continue;
    }
  }

  // Fallback while first tokens are still streaming
  if (!directLine && !nuancedLine && lines.length > 0) {
    directLine = lines[0].replace(/^(?:[•\-*]\s*)?\[[^\]]*\]\s*:?\s*/i, '');
  }

  badgeTense1El.textContent = tense1Label;
  badgeTense2El.textContent = tense2Label;

  currentDirectPlain = stripMarkdownBold(directLine);
  currentNuancedPlain = stripMarkdownBold(nuancedLine);
  currentAroundPlain = stripMarkdownBold(aroundLine);

  renderHighlightedSentence(textDirectEl, directLine || '...');
  renderHighlightedSentence(textNuancedEl, nuancedLine || '...');
  renderHighlightedSentence(textAroundEl, aroundLine || '...');

  if (tipLine) {
    cardTipEl.hidden = false;
    renderHighlightedSentence(textTipEl, `💡 ${tipLine}`);
  } else {
    cardTipEl.hidden = true;
  }

  syncWindowHeight();
}

function toggleContextTag(tag) {
  const val = inputEl.value;
  if (val.includes(tag)) {
    inputEl.value = val.replace(tag, '').replace(/\s{2,}/g, ' ').trim();
  } else {
    inputEl.value = val.trim() ? `${val.trim()} ${tag}` : `${tag} `;
  }
  syncSelectedFrameButtons();
  inputEl.focus();
}

function syncSelectedFrameButtons() {
  const val = inputEl.value;
  for (const btn of frameButtons) {
    const tag = btn.getAttribute('data-tag');
    btn.classList.toggle('is-selected', Boolean(tag && val.includes(tag)));
  }
}

async function streamGemini(userPrompt, systemInstruction, signal, onChunk, onFirstToken) {
  const apiKey = (appConfig.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Configura tu Gemini API Key gratuita en Ajustes (⚙).');
  }

  const model = appConfig.geminiModel || 'gemini-2.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const body = {
    system_instruction: {
      parts: [{ text: systemInstruction }]
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }]
      }
    ],
    generationConfig: {
      temperature: Number(appConfig.temperature ?? 0.25),
      maxOutputTokens: 360
    }
  };

  // Disable thinking tokens on Gemini 2.5 models for ultra-low latency (~250-350ms)
  if (model.startsWith('gemini-2.5')) {
    body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Error Gemini (${response.status}): ${errText.slice(0, 180)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let gotFirstToken = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;

      try {
        const parsed = JSON.parse(jsonStr);
        const parts = parsed?.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if (part.text) {
            if (!gotFirstToken) {
              gotFirstToken = true;
              onFirstToken();
            }
            fullText += part.text;
            onChunk(fullText);
          }
        }
      } catch (_e) {
        // Ignore partial JSON lines
      }
    }
  }
}

async function streamGroq(userPrompt, systemInstruction, signal, onChunk, onFirstToken) {
  const apiKey = (appConfig.groqApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Configura tu Groq API Key gratuita en Ajustes (⚙).');
  }

  const model = appConfig.groqModel || 'llama-3.3-70b-versatile';
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: Number(appConfig.temperature ?? 0.25),
      max_tokens: 360,
      stream: true,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt }
      ]
    }),
    signal
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Error Groq (${response.status}): ${errText.slice(0, 180)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let gotFirstToken = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;

      try {
        const parsed = JSON.parse(jsonStr);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (delta) {
          if (!gotFirstToken) {
            gotFirstToken = true;
            onFirstToken();
          }
          fullText += delta;
          onChunk(fullText);
        }
      } catch (_e) {
        // Ignore partial JSON
      }
    }
  }
}

async function runPrompt(rawInput) {
  const promptText = rawInput.trim();
  if (!promptText) return;

  // Check if API key exists for active provider
  const activeKey =
    appConfig.provider === 'groq' ? appConfig.groqApiKey : appConfig.geminiApiKey;

  if (!activeKey || !activeKey.trim()) {
    settingsPanelEl.hidden = false;
    settingsFeedbackEl.textContent = 'Añade tu API Key gratuita para empezar';
    syncWindowHeight();
    return;
  }

  if (activeAbortController) {
    activeAbortController.abort();
  }
  activeAbortController = new AbortController();

  outputSectionEl.hidden = false;
  statusBannerEl.hidden = true;
  cardsContainerEl.hidden = false;
  textDirectEl.textContent = '...';
  textNuancedEl.textContent = '...';
  textAroundEl.textContent = '...';
  cardTipEl.hidden = true;
  latencyBadgeEl.hidden = false;
  latencyBadgeEl.textContent = '...';
  syncWindowHeight();

  const startTime = performance.now();
  const systemInstruction = buildSystemPrompt();
  const formattedUserPrompt = `LIVE MEETING NOTE: "${promptText}"\nTransform this into spoken English sentences with the right verb tenses, surrounding lead-in/follow-up phrases, and a 1-line Spanish grammar/context tip.`;

  try {
    const onFirstToken = () => {
      const ttft = Math.round(performance.now() - startTime);
      latencyBadgeEl.textContent = `${ttft} ms`;
    };

    const onChunk = (accumulated) => {
      parseStreamingOutput(accumulated);
    };

    if (appConfig.provider === 'groq') {
      await streamGroq(
        formattedUserPrompt,
        systemInstruction,
        activeAbortController.signal,
        onChunk,
        onFirstToken
      );
    } else {
      await streamGemini(
        formattedUserPrompt,
        systemInstruction,
        activeAbortController.signal,
        onChunk,
        onFirstToken
      );
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    statusBannerEl.hidden = false;
    statusBannerEl.textContent = err.message || 'Error al conectar con el LLM.';
    syncWindowHeight();
  }
}

async function copyVariant(which) {
  const text =
    which === 'direct'
      ? currentDirectPlain
      : which === 'nuanced'
        ? currentNuancedPlain
        : currentAroundPlain;
  if (!text) return;
  await window.talkcue.copyText(text);
  const hintEl =
    which === 'direct'
      ? copyHintDirectEl
      : which === 'nuanced'
        ? copyHintNuancedEl
        : copyHintAroundEl;
  const original =
    which === 'direct'
      ? 'Ctrl+1 · copiar'
      : which === 'nuanced'
        ? 'Ctrl+2 · copiar'
        : 'Ctrl+3 · copiar';
  hintEl.textContent = '✓ Copiado';
  setTimeout(() => {
    hintEl.textContent = original;
  }, 1200);
}

// Event Listeners
formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  runPrompt(inputEl.value);
});

inputEl.addEventListener('input', () => {
  syncSelectedFrameButtons();
});

for (const btn of frameButtons) {
  btn.addEventListener('click', () => {
    const tag = btn.getAttribute('data-tag');
    if (tag) toggleContextTag(tag);
  });
}

cardDirectEl.addEventListener('click', () => copyVariant('direct'));
cardNuancedEl.addEventListener('click', () => copyVariant('nuanced'));
cardAroundEl.addEventListener('click', () => copyVariant('around'));

stealthToggleBtn.addEventListener('click', async () => {
  const nextState = !appConfig.stealthMode;
  appConfig = await window.talkcue.saveConfig({ stealthMode: nextState });
  updateStealthUI(Boolean(appConfig.stealthMode));
});

recenterBtn.addEventListener('click', () => {
  window.talkcue.recenterWindow();
  inputEl.focus();
});

settingsToggleBtn.addEventListener('click', () => {
  settingsPanelEl.hidden = !settingsPanelEl.hidden;
  if (!settingsPanelEl.hidden) {
    populateSettingsUI(appConfig);
  }
  syncWindowHeight();
});

cancelSettingsBtn.addEventListener('click', () => {
  settingsPanelEl.hidden = true;
  syncWindowHeight();
  inputEl.focus();
});

providerSelectEl.addEventListener('change', updateProviderVisibility);

getGeminiKeyBtn.addEventListener('click', () => {
  window.talkcue.openExternal('https://aistudio.google.com/apikey');
});

getGroqKeyBtn.addEventListener('click', () => {
  window.talkcue.openExternal('https://console.groq.com/keys');
});

saveSettingsBtn.addEventListener('click', async () => {
  const updated = {
    provider: providerSelectEl.value,
    geminiApiKey: geminiKeyInputEl.value.trim(),
    geminiModel: geminiModelSelectEl.value,
    groqApiKey: groqKeyInputEl.value.trim(),
    groqModel: groqModelSelectEl.value,
    roleContext: roleInputEl.value.trim() || 'a senior product & UX professional',
    temperature: parseFloat(tempInputEl.value) || 0.25
  };
  appConfig = await window.talkcue.saveConfig(updated);
  settingsFeedbackEl.textContent = '✓ Guardado';
  setTimeout(() => {
    settingsFeedbackEl.textContent = '';
    settingsPanelEl.hidden = true;
    syncWindowHeight();
    inputEl.focus();
  }, 550);
});

hideBtn.addEventListener('click', () => {
  window.talkcue.hideWindow();
});

// Keyboard shortcuts inside window:
// Alt+1..4 -> frame tags
// Ctrl+1 / Ctrl+2 -> copy Direct / Nuanced
// Escape -> close settings or hide window
window.addEventListener('keydown', (e) => {
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.key === '1') {
      e.preventDefault();
      toggleContextTag('[Status]');
    } else if (e.key === '2') {
      e.preventDefault();
      toggleContextTag('[Pushback]');
    } else if (e.key === '3') {
      e.preventDefault();
      toggleContextTag('[Next]');
    } else if (e.key === '4') {
      e.preventDefault();
      toggleContextTag('[Clarify]');
    }
  } else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (e.key === '1' && currentDirectPlain) {
      e.preventDefault();
      copyVariant('direct');
    } else if (e.key === '2' && currentNuancedPlain) {
      e.preventDefault();
      copyVariant('nuanced');
    } else if (e.key === '3' && currentAroundPlain) {
      e.preventDefault();
      copyVariant('around');
    }
  } else if (e.key === 'Escape') {
    if (!settingsPanelEl.hidden) {
      settingsPanelEl.hidden = true;
      syncWindowHeight();
      inputEl.focus();
    } else if (!outputSectionEl.hidden) {
      outputSectionEl.hidden = true;
      syncWindowHeight();
      inputEl.focus();
      inputEl.select();
    } else {
      window.talkcue.hideWindow();
    }
  }
});

// Electron IPC events
window.talkcue.onFocusInput(() => {
  inputEl.focus();
  inputEl.select();
});

window.talkcue.onOpenSettings(() => {
  populateSettingsUI(appConfig);
  settingsPanelEl.hidden = false;
  syncWindowHeight();
});

window.talkcue.onConfigUpdated((newCfg) => {
  appConfig = { ...appConfig, ...newCfg };
  updateStealthUI(Boolean(appConfig.stealthMode));
});

// Initialize
(async function init() {
  appConfig = await window.talkcue.getConfig();
  populateSettingsUI(appConfig);

  const hasKey =
    (appConfig.provider === 'gemini' && appConfig.geminiApiKey) ||
    (appConfig.provider === 'groq' && appConfig.groqApiKey);

  if (!hasKey) {
    settingsPanelEl.hidden = false;
  }

  syncWindowHeight();
  inputEl.focus();
})();
