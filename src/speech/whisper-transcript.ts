const nonSpeechMarker = /^(?:\[(?:blank[_ ]audio|silence|music|noise|applause)\]|\((?:silence|music|noise|applause)\))$/iu;

export function cleanWhisperTranscript(text: string): string {
  return text.split('\n').map((line) => line.trim()).filter((line) => line && !nonSpeechMarker.test(line)).join(' ');
}
