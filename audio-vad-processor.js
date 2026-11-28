// AudioWorkletProcessor running at 16 kHz mono for low-overhead Voice Activity Detection (VAD)
class VadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sampleRate = 16000;
    // Keep 320 ms pre-roll so the first syllable is never clipped
    this.preRollMax = Math.floor(this.sampleRate * 0.32);
    this.preRoll = new Float32Array(this.preRollMax);
    this.preRollWriteIdx = 0;
    this.preRollCount = 0;

    this.rmsThreshold = 0.012;
    this.silenceLimitSamples = Math.floor(this.sampleRate * 0.65); // 650ms pause flushes utterance
    this.minSpeechSamples = Math.floor(this.sampleRate * 0.45); // ignore <450ms clicks
    this.maxUtteranceSamples = Math.floor(this.sampleRate * 8.0); // force flush every 8s on long turns

    this.isSpeaking = false;
    this.silenceSamples = 0;
    this.speechChunks = [];
    this.speechTotalSamples = 0;
    this.meterCounter = 0;
  }

  appendPreRoll(channelData) {
    for (let i = 0; i < channelData.length; i++) {
      this.preRoll[this.preRollWriteIdx] = channelData[i];
      this.preRollWriteIdx = (this.preRollWriteIdx + 1) % this.preRollMax;
      if (this.preRollCount < this.preRollMax) {
        this.preRollCount++;
      }
    }
  }

  drainPreRoll() {
    const out = new Float32Array(this.preRollCount);
    const startIdx =
      this.preRollCount < this.preRollMax ? 0 : this.preRollWriteIdx;
    for (let i = 0; i < this.preRollCount; i++) {
      out[i] = this.preRoll[(startIdx + i) % this.preRollMax];
    }
    this.preRollCount = 0;
    this.preRollWriteIdx = 0;
    return out;
  }

  flushUtterance() {
    if (this.speechTotalSamples >= this.minSpeechSamples) {
      const merged = new Float32Array(this.speechTotalSamples);
      let offset = 0;
      for (const chunk of this.speechChunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      this.port.postMessage({ type: 'utterance', samples: merged }, [merged.buffer]);
    }
    this.isSpeaking = false;
    this.silenceSamples = 0;
    this.speechChunks = [];
    this.speechTotalSamples = 0;
    this.port.postMessage({ type: 'vad', speaking: false });
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    // Mix down if stereo was provided despite mono constraint
    const frameLen = channel.length;
    const mono = new Float32Array(frameLen);
    if (input.length > 1) {
      const ch2 = input[1];
      let sumSq = 0;
      for (let i = 0; i < frameLen; i++) {
        const s = 0.5 * (channel[i] + ch2[i]);
        mono[i] = s;
        sumSq += s * s;
      }
      var rms = Math.sqrt(sumSq / frameLen);
    } else {
      let sumSq = 0;
      for (let i = 0; i < frameLen; i++) {
        const s = channel[i];
        mono[i] = s;
        sumSq += s * s;
      }
      var rms = Math.sqrt(sumSq / frameLen);
    }

    const active = rms >= this.rmsThreshold;

    if (!this.isSpeaking) {
      if (active) {
        this.isSpeaking = true;
        this.silenceSamples = 0;
        const pre = this.drainPreRoll();
        if (pre.length > 0) {
          this.speechChunks.push(pre);
          this.speechTotalSamples += pre.length;
        }
        this.speechChunks.push(mono);
        this.speechTotalSamples += mono.length;
        this.port.postMessage({ type: 'vad', speaking: true });
      } else {
        this.appendPreRoll(mono);
      }
    } else {
      this.speechChunks.push(mono);
      this.speechTotalSamples += mono.length;

      if (active) {
        this.silenceSamples = 0;
      } else {
        this.silenceSamples += frameLen;
      }

      if (
        this.silenceSamples >= this.silenceLimitSamples ||
        this.speechTotalSamples >= this.maxUtteranceSamples
      ) {
        this.flushUtterance();
      }
    }

    this.meterCounter += frameLen;
    if (this.meterCounter >= 2048) {
      this.meterCounter = 0;
      this.port.postMessage({ type: 'level', rms });
    }

    return true;
  }
}

registerProcessor('vad-processor', VadProcessor);
