// Static AudioWorklet processor (CSP-safe: served from /worklets/pcm16-processor.js, zero blob: URLs)
// Resamples input audio from AudioContext.sampleRate to 16kHz Int16 mono PCM and computes frame RMS.

class Pcm16Processor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const processorOpts = (options && options.processorOptions) || {};
    this._targetRate = processorOpts.targetSampleRate || 16000;
    this._chunkSamples = processorOpts.chunkSamples || 1600; // 100ms at 16kHz
    this._phase = 0;
    this._outBuffer = new Int16Array(this._chunkSamples);
    this._outIndex = 0;
    this._sumSquares = 0;
    this._sampleCount = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channel = input[0];
    const ratio = sampleRate / this._targetRate;

    if (ratio <= 1) {
      for (let i = 0; i < channel.length; i += 1) {
        this._pushSample(channel[i]);
      }
      return true;
    }

    while (this._phase < channel.length) {
      const idx = Math.floor(this._phase);
      const frac = this._phase - idx;
      const s0 = channel[idx];
      const s1 = idx + 1 < channel.length ? channel[idx + 1] : s0;
      this._pushSample(s0 + (s1 - s0) * frac);
      this._phase += ratio;
    }
    this._phase -= channel.length;

    return true;
  }

  _pushSample(floatSample) {
    const clamped = Math.max(-1, Math.min(1, floatSample));
    this._sumSquares += clamped * clamped;
    this._sampleCount += 1;

    this._outBuffer[this._outIndex] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    this._outIndex += 1;

    if (this._outIndex >= this._chunkSamples) {
      const rms = Math.sqrt(this._sumSquares / Math.max(1, this._sampleCount));
      const payload = this._outBuffer.buffer.slice(0);
      this.port.postMessage({ type: "pcm16", buffer: payload, rms }, [payload]);
      this._outIndex = 0;
      this._sumSquares = 0;
      this._sampleCount = 0;
    }
  }
}

registerProcessor("pcm16-processor", Pcm16Processor);
