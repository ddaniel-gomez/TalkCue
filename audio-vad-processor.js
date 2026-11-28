// AudioWorkletProcessor running at 16 kHz mono for low-latency adaptive VAD
class VadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sampleRate = 16000;
    // Keep 280 ms pre-roll so the first syllable is never clipped
    this.preRollMax = Math.floor(this.sampleRate * 0.28);
    this.preRoll = new Float32Array(this.preRollMax);
    this.preRollWriteIdx = 0;
    this.preRollCount = 0;

    this.noiseFloor = 0.004;
    this.baseThreshold = 0.014;

    this.silenceLimitSamples = Math.floor(this.sampleRate * 0.36); // 360ms pause flushes immediately
    this.breathPauseSamples = Math.floor(this.sampleRate * 0.18); // 180ms breath dip after 1.5s flushes cleanly
    this.breathMinSpeechSamples = Math.floor(this.sampleRate * 1.5);
    this.minSpeechSamples = Math.floor(this.sampleRate * 0.4); // ignore <400ms clicks
    this.maxUtteranceSamples = Math.floor(this.sampleRate * 2.8); // 2.8s max chunk on continuous speech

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

  flushUtterance(isHardSplit) {
    if (this.speechTotalSamples >= this.minSpeechSamples) {
      const merged = new Float32Array(this.speechTotalSamples);
      let offset = 0;
      for (const chunk of this.speechChunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }

      // On hard mid-sentence split, keep last 160ms in pre-roll so boundary words aren't chopped
      if (isHardSplit && merged.length > 2560) {
        this.appendPreRoll(merged.subarray(merged.length - 2560));
      }

      this.port.postMessage(
        { type: 'utterance', samples: merged, isHardSplit },
        [merged.buffer]
      );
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

    const frameLen = channel.length;
    const mono = new Float32Array(frameLen);
    let sumSq = 0;

    if (input.length > 1) {
      const ch2 = input[1];
      for (let i = 0; i < frameLen; i++) {
        const s = 0.5 * (channel[i] + ch2[i]);
        mono[i] = s;
        sumSq += s * s;
      }
    } else {
      for (let i = 0; i < frameLen; i++) {
        const s = channel[i];
        mono[i] = s;
        sumSq += s * s;
      }
    }

    const rms = Math.sqrt(sumSq / frameLen);
    const adaptiveThreshold = Math.max(this.baseThreshold, this.noiseFloor * 2.4);
    const active = rms >= adaptiveThreshold;

    if (!this.isSpeaking) {
      // Track background noise floor slowly while idle
      if (!active) {
        this.noiseFloor = this.noiseFloor * 0.98 + rms * 0.02;
      }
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

      const hitNaturalPause = this.silenceSamples >= this.silenceLimitSamples;
      const hitBreathBoundary =
        this.speechTotalSamples >= this.breathMinSpeechSamples &&
        this.silenceSamples >= this.breathPauseSamples;
      const hitHardCap = this.speechTotalSamples >= this.maxUtteranceSamples;

      if (hitNaturalPause || hitBreathBoundary || hitHardCap) {
        this.flushUtterance(hitHardCap && !hitNaturalPause && !hitBreathBoundary);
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
