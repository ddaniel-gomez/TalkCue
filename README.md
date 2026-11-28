# TalkCue

**TalkCue** es una mini-app de escritorio flotante para Windows (Electron) diseñada como apoyo en tiempo real para videollamadas en inglés. Convierte notas telegráficas (en español, inglés o mezcladas) en frases naturales listas para leer de un vistazo justo debajo de tu webcam, explicándote el **tiempo verbal** correcto y dándote frases puente para abrir y cerrar tu intervención.

Además, incluye **Modo Stealth** nativo de Windows (`SetWindowDisplayAffinity` / `WDA_EXCLUDEFROMCAPTURE`) para que la ventana sea **100% invisible al compartir pantalla** en Zoom, Microsoft Teams, Google Meet u OBS.

---

## Características principales

- **Atajo global instantáneo (`Ctrl + Shift + Space`)**: muestra u oculta el HUD flotante desde cualquier aplicación y enfoca directamente el campo de texto.
- **Modo Stealth (`STEALTH ON`)**: activado por defecto; excluye la ventana de la captura de pantalla del sistema operativo.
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
- **Proveedores LLM gratuitos compatibles**:
  - **Google Gemini API** (`gemini-2.5-flash-lite` / `gemini-2.5-flash` con `thinkingBudget: 0` para latencia mínima, gratis en Google AI Studio).
  - **Groq Cloud API** (`llama-3.3-70b-versatile` / `llama-3.1-8b-instant`).
- **System Tray**: se mantiene discreta en la bandeja del sistema de Windows.

---

## Instalación y uso

### Requisitos
- Windows 10 (2004+) o Windows 11 (para `WDA_EXCLUDEFROMCAPTURE`)
- [Node.js](https://nodejs.org/) v18+

### Arrancar en local

```bash
git clone https://github.com/ddaniel-gomez/TalkCue.git
cd TalkCue
npm install
npm start
```

También puedes abrirlo con doble clic en **`Iniciar-TalkCue.bat`**.

### Configuración inicial
1. Pulsa el icono **`⚙`** arriba a la derecha.
2. Haz clic en **"Obtener gratis en Google AI Studio ↗"** (o en Groq Console), genera una API Key gratuita y pégala en Ajustes.
3. Personaliza tu rol profesional (por defecto `a senior product & UX professional`) y pulsa **Guardar**.

> La configuración y tu API Key se guardan localmente en `%APPDATA%\talkcue\talkcue-config.json` y nunca se suben al repositorio.

---

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl + Shift + Space` | Mostrar / ocultar TalkCue y enfocar el input (global) |
| `Enter` | Generar frases y contexto en streaming |
| `Alt + 1` .. `Alt + 4` | Añadir/quitar `[Status]`, `[Pushback]`, `[Next]`, `[Clarify]` |
| `Ctrl + 1` / `Ctrl + 2` / `Ctrl + 3` | Copiar al portapapeles la opción 1, 2 o las frases de contexto |
| `Esc` | Cerrar ajustes / limpiar respuesta / ocultar ventana |
