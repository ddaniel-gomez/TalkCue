# TalkCue

**TalkCue** es una mini-app de escritorio flotante para Windows (Electron) diseñada como apoyo en tiempo real para videollamadas en inglés. Convierte notas telegráficas (en español, inglés o mezcladas) en frases naturales listas para leer de un vistazo justo debajo de tu webcam, explicándote el **tiempo verbal** correcto y dándote frases puente para abrir y cerrar tu intervención.

Además, incluye **Modo Stealth** nativo de Windows (`SetWindowDisplayAffinity` / `WDA_EXCLUDEFROMCAPTURE`) para que la ventana sea **100% invisible al compartir pantalla** en Zoom, Microsoft Teams, Google Meet u OBS, y **Subtítulos en directo por WASAPI Loopback** para captar lo que dice tu interlocutor y usarlo automáticamente como contexto al responder.

---

## Características principales

- **Atajo global instantáneo (`Ctrl + Shift + Space`)**: muestra u oculta el HUD flotante desde cualquier aplicación y enfoca directamente el campo de texto.
- **Modo Stealth (`STEALTH ON`)**: activado por defecto; excluye la ventana de la captura de pantalla del sistema operativo.
- **Subtítulos en directo (`SUBS ON` / `Alt + S`)**:
  - Captura el audio del sistema mediante **WASAPI Loopback** nativo (solo oye a tus interlocutores en la call o vídeo, **no** tu micrófono).
  - Detecta pausas de voz con un `AudioWorklet` VAD en tiempo real y transcribe cada intervención usando tu propia API Key de **Gemini** (`gemini-2.5-flash-lite`) o **Groq Whisper** (`whisper-large-v3-turbo`).
  - Inyecta automáticamente las últimas frases escuchadas como contexto al pulsar `Enter` para que las sugerencias respondan al hilo exacto de la conversación.
- **Salida quirúrgica en ~300–500 ms vía streaming SSE**:
  - **Tarjeta 1 (`Tense 1`)**: frase principal con el nombre del tiempo verbal adecuado y los verbos/conectores clave resaltados.
  - **Tarjeta 2 (`Tense 2`)**: alternativa más diplomática o matizada con otro tiempo verbal complementario.
  - **Tarjeta 3 (`Alrededor · Abrir y Continuar`)**: frase de apertura (*Open*) y de cierre/continuación (*Follow-up*) para no quedarte en seco.
  - **Tip gramatical**: nota breve en español sobre por qué usar esos tiempos verbales y qué traducciones literales evitar.
- **Marcos rápidos de intención (`Alt + 1` a `Alt + 4`)**:
  - `Alt + 1` **`[Status]`**: fuerza *Present Perfect / Continuous*.
  - `Alt + 2` **`[Pushback]`**: fuerza condicionales y *hedging* diplomático.
  - `Alt + 3` **`[Next]`**: fuerza futuros naturales de planificación.
  - `Alt + 4` **`[Clarify]`**: fuerza preguntas de alineación y precisión.
- **System Tray**: se mantiene discreta en la bandeja del sistema de Windows.

---

## Instalación (para usuarios finales)

Descarga o comparte el instalador **`TalkCue Setup 1.0.0.exe`** (generado en `dist/`).

> **Privacidad de API Keys**: ni el repositorio ni el instalador incluyen ninguna API Key. Cada usuario configura su propia clave gratuita en el icono **`⚙`** al abrir la app por primera vez (se guarda localmente en `%APPDATA%\talkcue\talkcue-config.json`).

---

## Desarrollo y generación del instalador

### Requisitos
- Windows 10 (2004+) o Windows 11 (para `WDA_EXCLUDEFROMCAPTURE` y WASAPI Loopback)
- [Node.js](https://nodejs.org/) v18+

```bash
git clone https://github.com/ddaniel-gomez/TalkCue.git
cd TalkCue
npm install
npm start
```

Para generar el instalador `.exe` de Windows (NSIS):

```bash
npm run build:win
```

El ejecutable se generará en `dist/TalkCue Setup 1.0.0.exe`.

---

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl + Shift + Space` | Mostrar / ocultar TalkCue y enfocar el input (global) |
| `Alt + S` | Activar / desactivar subtítulos en directo (WASAPI Loopback) |
| `Enter` | Generar frases y contexto en streaming |
| `Alt + 1` .. `Alt + 4` | Añadir/quitar `[Status]`, `[Pushback]`, `[Next]`, `[Clarify]` |
| `Ctrl + 1` / `Ctrl + 2` / `Ctrl + 3` | Copiar al portapapeles la opción 1, 2 o las frases de contexto |
| `Esc` | Cerrar ajustes / limpiar respuesta / ocultar ventana |
