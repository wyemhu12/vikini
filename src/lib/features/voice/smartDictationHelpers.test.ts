import { describe, it, expect } from "vitest";
import { AudioTranscriptionConfigMode, Modality } from "@google/genai";
import {
  applyParsedSmartEvent,
  buildDictationConnectConfig,
  classifyCaptureError,
  composeSmartDisplayText,
  createBoundedPcmBuffer,
  createEmptyDictationBuffers,
  parseSmartServerMessage,
} from "./smartDictationHelpers";

describe("smartDictationHelpers", () => {
  it("buildDictationConnectConfig includes languageCodes only when non-empty", () => {
    expect(buildDictationConnectConfig()).toEqual({
      responseModalities: [Modality.TEXT],
      inputAudioTranscription: { mode: AudioTranscriptionConfigMode.SMART },
    });
    expect(buildDictationConnectConfig(["  "])).toEqual({
      responseModalities: [Modality.TEXT],
      inputAudioTranscription: { mode: AudioTranscriptionConfigMode.SMART },
    });
    expect(buildDictationConnectConfig(["vi-VN", "en-US"])).toEqual({
      responseModalities: [Modality.TEXT],
      inputAudioTranscription: {
        mode: AudioTranscriptionConfigMode.SMART,
        languageCodes: ["vi-VN", "en-US"],
      },
    });
  });

  it("composeSmartDisplayText avoids duplicating committed prefixes", () => {
    expect(composeSmartDisplayText("", "xin chào")).toBe("xin chào");
    expect(composeSmartDisplayText("Xin chào.", "")).toBe("Xin chào.");
    expect(composeSmartDisplayText("Xin chào.", "Xin chào. Tôi tên Nam")).toBe(
      "Xin chào. Tôi tên Nam"
    );
    expect(composeSmartDisplayText("Xin chào.", "Tôi tên Nam")).toBe("Xin chào. Tôi tên Nam");
  });

  it("createBoundedPcmBuffer drains FIFO and evicts oldest chunks past cap", () => {
    const buf = createBoundedPcmBuffer(2);
    buf.enqueue("a");
    buf.enqueue("b");
    buf.enqueue("c");
    expect(buf.drain()).toEqual(["b", "c"]);
    expect(buf.drain()).toEqual([]);
    buf.enqueue("d");
    buf.clear();
    expect(buf.drain()).toEqual([]);
  });

  it("classifyCaptureError maps DOMException names accurately", () => {
    expect(classifyCaptureError({ name: "NotAllowedError" })).toBe("not-allowed");
    expect(classifyCaptureError({ name: "PermissionDeniedError" })).toBe("not-allowed");
    expect(classifyCaptureError({ name: "NotFoundError" })).toBe("audio-capture");
    expect(classifyCaptureError({ name: "NotReadableError" })).toBe("audio-capture");
    expect(classifyCaptureError({ name: "OverconstrainedError" })).toBe("audio-capture");
    expect(classifyCaptureError(new Error("boom"))).toBe("start-failed");
  });

  it("parseSmartServerMessage and applyParsedSmartEvent support continuous SMART turns", () => {
    const buffers = createEmptyDictationBuffers();
    const setTranscript = (t: string) => {
      void t;
    };
    let finalEmitted = "";
    let flushCancelled = 0;
    let silenceArmed = 0;

    const ev1 = parseSmartServerMessage(
      { serverContent: { inputTranscription: { text: "Xin chào." } } },
      buffers.committed
    );
    expect(ev1).toEqual({ kind: "committed", text: "Xin chào.", turnComplete: false });
    applyParsedSmartEvent({
      ev: ev1,
      buffers,
      isStopping: false,
      isUnmounted: false,
      setTranscript,
      onFinal: (t) => {
        finalEmitted = t;
      },
      cancelFlush: () => {
        flushCancelled += 1;
      },
      armSilence: () => {
        silenceArmed += 1;
      },
    });
    expect(buffers.committed).toBe("Xin chào.");
    expect(finalEmitted).toBe("");
    expect(flushCancelled).toBe(0);
    expect(silenceArmed).toBe(1);

    const ev2 = parseSmartServerMessage(
      { serverContent: { inputTranscription: { text: "" } } },
      buffers.committed
    );
    expect(ev2).toEqual({ kind: "committed", text: "", turnComplete: false });
  });
});
