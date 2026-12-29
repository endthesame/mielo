export type SpeechLanguage = string;
export type SpeechEngineId = 'ios_native' | 'whisper' | 'tinyasr';

export type SpeechRequest = {
  language: SpeechLanguage;
  hints: readonly string[];
  signal?: AbortSignal;
};

export type SpeechResult = {
  candidates: readonly string[];
};

// Updates replace the previous hypothesis for the same segment.
// When present, only confirmedText is eligible for grading. The preview may be revised.
export type LiveTranscript = { text: string; segment: number; confirmedText?: string };

export interface LiveSpeechSession {
  pushAudio(data: ArrayBuffer): void;
  finish(audio: ArrayBuffer): Promise<SpeechResult>;
  close(): Promise<void>;
}

export type SpeechDownload = {
  languages: readonly string[];
  bytes: number;
  install(onStatus: (message: string) => void, signal: AbortSignal): Promise<void>;
};

export interface SpeechEngine {
  languageDownload?(language: SpeechLanguage): SpeechDownload | undefined;
  checkAvailability(language: SpeechLanguage): Promise<'ready' | 'unsupported' | 'download' | 'system_download' | 'unavailable'>;
  releaseIdleModel?(): Promise<void>;
  installLanguage?(language: SpeechLanguage): Promise<void>;
  transcribe(audioUri: string, request: SpeechRequest, onStatus: (message: string) => void): Promise<SpeechResult>;
  startLive(
    request: SpeechRequest & { trackPhrase?: boolean },
    onText: (transcript: LiveTranscript) => void,
    onError: (error: unknown) => void,
    onStatus: (message: string) => void,
  ): Promise<LiveSpeechSession>;
}
