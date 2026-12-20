export type SpeechLanguage = string;
export type SpeechEngineId = 'ios_native' | 'whisper';

export type SpeechRequest = {
  language: SpeechLanguage;
  hints: readonly string[];
  signal?: AbortSignal;
};

export type SpeechResult = {
  candidates: readonly string[];
};

export interface LiveSpeechSession {
  pushAudio(data: ArrayBuffer): void;
  finish(audio: ArrayBuffer): Promise<SpeechResult>;
  close(): Promise<void>;
}

export interface SpeechEngine {
  checkAvailability(language: SpeechLanguage): Promise<'ready' | 'unsupported' | 'download' | 'system_download' | 'unavailable'>;
  installLanguage?(language: SpeechLanguage): Promise<void>;
  transcribe(audioUri: string, request: SpeechRequest, onStatus: (message: string) => void): Promise<SpeechResult>;
  startLive(
    request: SpeechRequest,
    onText: (text: string) => void,
    onError: (error: unknown) => void,
    onStatus: (message: string) => void,
  ): Promise<LiveSpeechSession>;
}
