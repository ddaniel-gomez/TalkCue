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

const subsToggleBtn = document.getElementById('subs-toggle-btn');
const subsLabelEl = document.getElementById('subs-label');
const subtitlesBarEl = document.getElementById('subtitles-bar');
const subsPulseEl = document.getElementById('subs-pulse');
const subsStateTextEl = document.getElementById('subs-state-text');
const subsLinesEl = document.getElementById('subs-lines');
const clearSubsBtn = document.getElementById('clear-subs-btn');

let subsEnabled = false;
let audioStream = null;
let audioContext = null;
let vadNode = null;
let subtitleHistory = [];
let pendingLiveLine = '';
let lastWasHardSplit = false;
const utteranceQueue = [];
let isTranscribing = false;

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
const refreshGroqModelsBtn = document.getElementById('refresh-groq-models-btn');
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
  stealthToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  if (enabled) {
    stealthToggleBtn.classList.add('is-active');
    stealthLabelEl.textContent = 'STEALTH ON';
  } else {
    stealthToggleBtn.classList.remove('is-active');
    stealthLabelEl.textContent = 'STEALTH OFF';
  }
}

function renderSubtitles() {
  subsLinesEl.replaceChildren();
  const displayLines = [...subtitleHistory];
  if (pendingLiveLine) {
    displayLines.push(pendingLiveLine);
  }

  if (displayLines.length === 0) {
    const p = document.createElement('p');
    p.className = 'subs-placeholder';
    p.textContent = subsEnabled
      ? 'Esperando voz de la videollamada (solo captura el audio que escuchas)...'
      : 'Subtítulos desactivados.';
    subsLinesEl.appendChild(p);
    syncWindowHeight();
    return;
  }

  const visible = displayLines.slice(-2);
  visible.forEach((line, idx) => {
    const p = document.createElement('p');
    const isLatest = idx === visible.length - 1;
    p.className = isLatest ? 'subs-line-latest' : 'subs-line-prev';
    p.textContent = line;
    subsLinesEl.appendChild(p);
  });
  subsLinesEl.scrollTop = subsLinesEl.scrollHeight;
  syncWindowHeight();
}

function encodeWav16kMono(float32Samples) {
  const numSamples = float32Samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  function writeAscii(offset, str) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, 16000, true); // Sample rate
  view.setUint32(28, 16000 * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, float32Samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function transcribeWithGeminiAudio(wavBytes, onPartial) {
  const apiKey = (appConfig.geminiApiKey || '').trim();
  if (!apiKey) return '';
  const model = 'gemini-2.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: uint8ToBase64(wavBytes)
            }
          },
          {
            text: 'Transcribe ONLY the spoken words verbatim. Ignore noise/silence. Output ONLY raw transcript text, nothing else.'
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.0,
      maxOutputTokens: 100,
      thinkingConfig: { thinkingBudget: 0 }
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(`Gemini ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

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
            fullText += part.text;
            if (onPartial) onPartial(fullText);
          }
        }
      } catch (_e) {
        // Ignore partial SSE JSON
      }
    }
  }

  return fullText.trim();
}

async function transcribeWithGroqWhisper(wavBytes) {
  const apiKey = (appConfig.groqApiKey || '').trim();
  if (!apiKey) return '';

  const sendWhisper = async (modelId) => {
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([wavBytes], { type: 'audio/wav' }),
      'utterance.wav'
    );
    formData.append('model', modelId);
    formData.append('response_format', 'json');
    formData.append('prompt', 'Live personal and work video call.');

    return fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData
    });
  };

  let res = await sendWhisper('whisper-large-v3-turbo');
  if (res.status === 404) {
    res = await sendWhisper('whisper-large-v3');
  }
  if (!res.ok) {
    throw new Error(`Groq ${res.status}`);
  }
  const data = await res.json();
  return (data?.text || '').trim();
}

function cleanTranscript(raw) {
  const text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  // Filter common Whisper/LLM silence artifacts
  if (/^(\[.*?\]|\(.*?\)|\.{2,}|thank you\.?|thanks for watching\.?)$/i.test(text)) {
    return '';
  }
  return text;
}

function commitTranscriptSegment(clean, isHardSplit) {
  if (!clean) return;
  if (
    lastWasHardSplit &&
    subtitleHistory.length > 0 &&
    !/[.!?]$/.test(subtitleHistory[subtitleHistory.length - 1])
  ) {
    subtitleHistory[subtitleHistory.length - 1] =
      `${subtitleHistory[subtitleHistory.length - 1]} ${clean}`.trim();
  } else {
    subtitleHistory.push(clean);
    if (subtitleHistory.length > 4) {
      subtitleHistory = subtitleHistory.slice(-4);
    }
  }
  lastWasHardSplit = Boolean(isHardSplit);
}

async function processUtteranceQueue() {
  if (isTranscribing || utteranceQueue.length === 0) return;
  isTranscribing = true;
  subsStateTextEl.textContent = 'Transcribiendo...';
  let lastLatencyLabel = 'Escuchando...';

  while (utteranceQueue.length > 0 && subsEnabled) {
    // Drop stale queued segments if network falls behind real-time
    while (utteranceQueue.length > 2) {
      utteranceQueue.shift();
    }

    const item = utteranceQueue.shift();
    const startMs = performance.now();
    try {
      const wavBytes = encodeWav16kMono(item.samples);
      const raw =
        appConfig.provider === 'groq'
          ? await transcribeWithGroqWhisper(wavBytes)
          : await transcribeWithGeminiAudio(wavBytes, (partial) => {
              const cleanPartial = cleanTranscript(partial);
              if (cleanPartial) {
                pendingLiveLine = cleanPartial;
                renderSubtitles();
              }
            });

      pendingLiveLine = '';
      const clean = cleanTranscript(raw);
      const elapsed = Math.round(performance.now() - startMs);
      lastLatencyLabel = `Escuchando · ${elapsed} ms`;

      if (clean) {
        commitTranscriptSegment(clean, item.isHardSplit);
      }
      renderSubtitles();
    } catch (err) {
      pendingLiveLine = '';
      lastLatencyLabel =
        err.message && err.message.includes('429')
          ? 'Límite API (429) — pausa breve'
          : `Error audio (${err.message || 'red'})`;
    }
  }

  isTranscribing = false;
  if (subsEnabled) {
    subsStateTextEl.textContent = lastLatencyLabel;
  }
}

async function startLiveSubtitles() {
  const activeKey =
    appConfig.provider === 'groq' ? appConfig.groqApiKey : appConfig.geminiApiKey;
  if (!activeKey || !activeKey.trim()) {
    settingsPanelEl.hidden = false;
    settingsFeedbackEl.textContent = 'Configura tu API Key antes de activar subtítulos';
    syncWindowHeight();
    return;
  }

  try {
    audioStream = await navigator.mediaDevices.getDisplayMedia({
      audio: true,
      video: true
    });
    // Drop video track immediately — we only need WASAPI system audio loopback
    audioStream.getVideoTracks().forEach((t) => t.stop());

    if (audioStream.getAudioTracks().length === 0) {
      throw new Error('No se detectó pista de audio del sistema.');
    }

    audioContext = new AudioContext({ sampleRate: 16000 });
    await audioContext.audioWorklet.addModule('audio-vad-processor.js');

    const source = audioContext.createMediaStreamSource(audioStream);
    vadNode = new AudioWorkletNode(audioContext, 'vad-processor');

    // Keep audio graph alive silently without echoing loopback back to speakers
    const silentGain = audioContext.createGain();
    silentGain.gain.value = 0;
    source.connect(vadNode);
    vadNode.connect(silentGain);
    silentGain.connect(audioContext.destination);

    vadNode.port.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'vad') {
        subsPulseEl.classList.toggle('is-speaking', msg.speaking);
        subsToggleBtn.classList.toggle('is-speaking', msg.speaking);
        if (!isTranscribing) {
          subsStateTextEl.textContent = msg.speaking ? 'Detectando voz...' : 'Escuchando...';
        }
      } else if (msg.type === 'utterance') {
        utteranceQueue.push({
          samples: msg.samples,
          isHardSplit: Boolean(msg.isHardSplit)
        });
        processUtteranceQueue();
      }
    };

    subsEnabled = true;
    subsToggleBtn.classList.add('is-active');
    subsToggleBtn.setAttribute('aria-pressed', 'true');
    subsLabelEl.textContent = 'SUBS ON';
    subtitlesBarEl.hidden = false;
    subsStateTextEl.textContent = 'Escuchando...';
    renderSubtitles();
  } catch (err) {
    stopLiveSubtitles();
    statusBannerEl.hidden = false;
    outputSectionEl.hidden = false;
    statusBannerEl.textContent = `No se pudo iniciar audio del sistema: ${err.message}`;
    syncWindowHeight();
  }
}

function stopLiveSubtitles() {
  subsEnabled = false;
  utteranceQueue.length = 0;
  pendingLiveLine = '';
  lastWasHardSplit = false;
  if (vadNode) {
    vadNode.disconnect();
    vadNode = null;
  }
  if (audioContext) {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
  if (audioStream) {
    audioStream.getTracks().forEach((t) => t.stop());
    audioStream = null;
  }
  subsToggleBtn.classList.remove('is-active', 'is-speaking');
  subsToggleBtn.setAttribute('aria-pressed', 'false');
  subsLabelEl.textContent = 'SUBS OFF';
  subsPulseEl.classList.remove('is-speaking');
  subtitlesBarEl.hidden = true;
  syncWindowHeight();
}

function toggleLiveSubtitles() {
  if (subsEnabled) {
    stopLiveSubtitles();
  } else {
    startLiveSubtitles();
  }
}

function populateSettingsUI(cfg) {
  providerSelectEl.value = cfg.provider || 'gemini';
  geminiKeyInputEl.value = cfg.geminiApiKey || '';
  geminiModelSelectEl.value = cfg.geminiModel || 'gemini-2.5-flash-lite';
  groqKeyInputEl.value = cfg.groqApiKey || '';
  groqModelSelectEl.value = cfg.groqModel || 'llama-3.3-70b-versatile';
  roleInputEl.value = cfg.roleContext || 'an individual speaking in personal and work conversations';
  tempInputEl.value = cfg.temperature ?? 0.25;
  updateProviderVisibility();
  updateStealthUI(Boolean(cfg.stealthMode));
}

function updateProviderVisibility() {
  const isGroq = providerSelectEl.value === 'groq';
  geminiSettingsEl.hidden = isGroq;
  groqSettingsEl.hidden = !isGroq;
  if (isGroq && groqKeyInputEl.value.trim()) {
    refreshGroqModelsDropdown(groqKeyInputEl.value.trim(), false);
  }
  syncWindowHeight();
}

const GROQ_PREFERRED_ORDER = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant'
];

async function fetchAvailableGroqChatModels(apiKey) {
  const res = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` }
  });
  if (!res.ok) {
    throw new Error(`Error Groq (${res.status}) al listar modelos`);
  }
  const data = await res.json();
  const rawList = Array.isArray(data?.data) ? data.data : [];
  const chatModels = rawList
    .filter((m) => m && m.id && m.active !== false)
    .map((m) => m.id)
    .filter(
      (id) => !/whisper|guard|playai|tts|orpheus|safeguard|allam/i.test(id)
    );

  chatModels.sort((a, b) => {
    const idxA = GROQ_PREFERRED_ORDER.indexOf(a);
    const idxB = GROQ_PREFERRED_ORDER.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  return chatModels;
}

async function refreshGroqModelsDropdown(apiKey, showFeedback = true) {
  if (!apiKey) return;
  try {
    if (showFeedback) {
      settingsFeedbackEl.textContent = 'Buscando modelos activos en Groq...';
    }
    const models = await fetchAvailableGroqChatModels(apiKey);
    if (models.length === 0) {
      if (showFeedback) {
        settingsFeedbackEl.textContent = 'No se encontraron modelos de chat activos en tu cuenta Groq.';
      }
      return;
    }

    const prevValue = groqModelSelectEl.value || appConfig?.groqModel;
    groqModelSelectEl.replaceChildren();
    for (const modelId of models) {
      const opt = document.createElement('option');
      opt.value = modelId;
      opt.textContent = modelId;
      groqModelSelectEl.appendChild(opt);
    }

    if (prevValue && models.includes(prevValue)) {
      groqModelSelectEl.value = prevValue;
    } else {
      groqModelSelectEl.value = models[0];
    }

    if (showFeedback) {
      settingsFeedbackEl.textContent = `✓ ${models.length} modelos cargados`;
    }
  } catch (err) {
    if (showFeedback) {
      settingsFeedbackEl.textContent = err.message;
    }
  }
}

function buildSystemPrompt() {
  const template = appConfig?.defaultSystemPromptTemplate || FALLBACK_SYSTEM_PROMPT;
  const role = (appConfig?.roleContext || 'an individual speaking in personal and work conversations').trim();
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

  const doRequest = (modelId) => {
    const payload = {
      model: modelId,
      temperature: Number(appConfig.temperature ?? 0.25),
      max_completion_tokens: 900,
      stream: true,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt }
      ]
    };

    // Disable or minimize reasoning tokens on Groq reasoning models so content streams in ~150ms
    if (/qwen3/i.test(modelId)) {
      payload.reasoning_effort = 'none';
    } else if (/gpt-oss/i.test(modelId)) {
      payload.reasoning_effort = 'low';
    }

    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload),
      signal
    });
  };

  let model = appConfig.groqModel || 'llama-3.3-70b-versatile';
  let response = await doRequest(model);

  // If the configured model isn't enabled on this Groq key/org, auto-discover an active one and retry
  if (response.status === 404) {
    const available = await fetchAvailableGroqChatModels(apiKey).catch(() => []);
    const fallback = available.find((m) => m !== model);
    if (fallback) {
      model = fallback;
      appConfig = await window.talkcue.saveConfig({ groqModel: fallback });
      refreshGroqModelsDropdown(apiKey, false);
      response = await doRequest(fallback);
    }
  }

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

  if (!fullText.trim()) {
    throw new Error(`El modelo ${model} no devolvió texto. Prueba otro modelo en Ajustes (⚙).`);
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
  const recentSubs = subtitleHistory.slice(-3).join(' ');
  const formattedUserPrompt = recentSubs
    ? `RECENT CONVERSATION CONTEXT (what the other speaker just said):\n"${recentSubs}"\n\nMY TELEGRAPHIC NOTE TO RESPOND:\n"${promptText}"\nTransform my note into spoken English sentences directly answering or continuing the context above, with the right verb tenses, surrounding lead-in/follow-up phrases, and a 1-line Spanish grammar/context tip.`
    : `LIVE MEETING NOTE: "${promptText}"\nTransform this into spoken English sentences with the right verb tenses, surrounding lead-in/follow-up phrases, and a 1-line Spanish grammar/context tip.`;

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

subsToggleBtn.addEventListener('click', () => {
  toggleLiveSubtitles();
  inputEl.focus();
});

clearSubsBtn.addEventListener('click', () => {
  subtitleHistory = [];
  pendingLiveLine = '';
  lastWasHardSplit = false;
  renderSubtitles();
  inputEl.focus();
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

refreshGroqModelsBtn.addEventListener('click', () => {
  refreshGroqModelsDropdown(groqKeyInputEl.value.trim(), true);
});

groqKeyInputEl.addEventListener('change', () => {
  const key = groqKeyInputEl.value.trim();
  if (key) refreshGroqModelsDropdown(key, true);
});

saveSettingsBtn.addEventListener('click', async () => {
  const updated = {
    provider: providerSelectEl.value,
    geminiApiKey: geminiKeyInputEl.value.trim(),
    geminiModel: geminiModelSelectEl.value,
    groqApiKey: groqKeyInputEl.value.trim(),
    groqModel: groqModelSelectEl.value,
    roleContext: roleInputEl.value.trim() || 'an individual speaking in personal and work conversations',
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
    } else if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      toggleLiveSubtitles();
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
