// lib/features/voice/index.ts
// Voice feature exports

export { useSpeechRecognition } from "./useSpeechRecognition";
export type {
  SpeechErrorCode,
  SpeechStatus,
  SpeechResult,
  SpeechRecognitionOptions,
  UseSpeechRecognitionReturn,
} from "./useSpeechRecognition";

export { useSpeechSynthesis } from "./useSpeechSynthesis";
export type {
  SynthesisStatus,
  SpeechSynthesisOptions,
  UseSpeechSynthesisReturn,
} from "./useSpeechSynthesis";

export { useSmartDictation } from "./useSmartDictation";
export type {
  DictationEngine,
  UseSmartDictationOptions,
  UseSmartDictationReturn,
} from "./useSmartDictation";

export {
  arrayBufferToBase64,
  base64ToInt16Array,
  captureVideoFrameBase64,
  createPcm24kPlayer,
  startPcm16Capture,
  stopMediaStreamTracks,
} from "./audioPcmCapture";
