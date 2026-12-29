import AVFoundation
import ExpoModulesCore
import Speech

public final class MieloSpeechModule: Module {
  private var activeID: String?
  private var recognizer: SFSpeechRecognizer?
  private var audioRequest: SFSpeechAudioBufferRecognitionRequest?
  private var dictation: AnyObject?
  private var task: SFSpeechRecognitionTask?
  private let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)

  public func definition() -> ModuleDefinition {
    Name("MieloSpeech")
    Events("recognition")

    // Keep downloadable weights offline without including them in iCloud backups.
    AsyncFunction("prepareModelDirectory") { () throws -> String in
      var url = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask,
                                            appropriateFor: nil, create: true)
        .appendingPathComponent("speech-models", isDirectory: true)
      try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
      return url.absoluteString
    }

    AsyncFunction("availability") { @MainActor (language: String) async -> String in
      if #available(iOS 26, *), let transcriber = await DictationSession.transcriber(language: self.makeRecognizer(language)?.locale.identifier ?? language) {
        let status = await AssetInventory.status(forModules: [transcriber])
        if status == .installed { return "ready" }
        if status == .supported || status == .downloading {
          if let recognizer = self.makeRecognizer(language), recognizer.supportsOnDeviceRecognition, recognizer.isAvailable { return "ready" }
          return "system_download"
        }
      }
      guard let recognizer = self.makeRecognizer(language) else { return "unsupported" }
      guard recognizer.supportsOnDeviceRecognition else { return "unsupported" }
      return recognizer.isAvailable ? "ready" : "unavailable"
    }

    AsyncFunction("installLanguage") { @MainActor (language: String) async throws in
      guard #available(iOS 26, *), let transcriber = await DictationSession.transcriber(language: self.makeRecognizer(language)?.locale.identifier ?? language) else {
        throw SpeechUnavailable()
      }
      if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
        try await request.downloadAndInstall()
      }
      guard await AssetInventory.status(forModules: [transcriber]) == .installed else { throw SpeechUnavailable() }
    }

    AsyncFunction("authorize") { (promise: Promise) in
      if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
        SFSpeechRecognizer.requestAuthorization { status in promise.resolve(status == .authorized) }
      } else {
        promise.resolve(SFSpeechRecognizer.authorizationStatus() == .authorized)
      }
    }.runOnQueue(.main)

    AsyncFunction("start") { @MainActor (id: String, language: String, hints: [String], uri: String?) async throws in
      self.cancel()
      self.activeID = id
      if #available(iOS 26, *), let transcriber = await DictationSession.transcriber(language: self.makeRecognizer(language)?.locale.identifier ?? language),
         await AssetInventory.status(forModules: [transcriber]) == .installed {
        guard self.activeID == id else { return }
        let file = try uri.map { uri in
          guard let url = URL(string: uri), url.isFileURL else { throw SpeechUnavailable() }
          return try AVAudioFile(forReading: url)
        }
        let session = try await DictationSession(transcriber: transcriber, hints: hints,
          source: file == nil ? self.format : nil, file: file) { [weak self] candidates, final, failed in
          self?.emit(id, candidates, final, failed)
        }
        guard self.activeID == id else { session.cancel(); return }
        self.dictation = session
        return
      }
      guard self.activeID == id else { return }
      try self.startLegacy(id, language: language, hints: hints, uri: uri)
    }

    AsyncFunction("pushAudio") { @MainActor (id: String, encoded: String) async in
      guard self.activeID == id,
            let data = Data(base64Encoded: encoded), !data.isEmpty, data.count.isMultiple(of: 2),
            let format = self.format,
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(data.count / 2)),
            let channel = buffer.int16ChannelData?.pointee else { return }
      buffer.frameLength = buffer.frameCapacity
      data.copyBytes(to: UnsafeMutableRawBufferPointer(start: channel, count: data.count))
      if #available(iOS 26, *), let session = self.dictation as? DictationSession { session.append(buffer) }
      else { self.audioRequest?.append(buffer) }
    }

    AsyncFunction("finish") { @MainActor (id: String) async in
      guard self.activeID == id else { return }
      if #available(iOS 26, *), let session = self.dictation as? DictationSession { session.finish() }
      self.audioRequest?.endAudio()
      self.audioRequest = nil
    }

    AsyncFunction("cancel") { @MainActor (id: String) async in
      if self.activeID == id { self.cancel() }
    }

    OnDestroy {
      DispatchQueue.main.async { self.cancel() }
    }
  }

  @MainActor
  private func startLegacy(_ id: String, language: String, hints: [String], uri: String?) throws {
    guard let recognizer = makeRecognizer(language),
          recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else { throw SpeechUnavailable() }
    let request: SFSpeechRecognitionRequest
    if let uri {
      guard let url = URL(string: uri), url.isFileURL else { throw SpeechUnavailable() }
      request = SFSpeechURLRecognitionRequest(url: url)
    } else {
      let audioRequest = SFSpeechAudioBufferRecognitionRequest()
      self.audioRequest = audioRequest
      request = audioRequest
    }
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = uri == nil
    request.contextualStrings = hints
    self.recognizer = recognizer
    task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      let candidates = result?.transcriptions.map(\.formattedString) ?? []
      let final = result?.isFinal == true
      let failed = error != nil && !final
      DispatchQueue.main.async { self?.emit(id, candidates, final, failed) }
    }
  }

  @MainActor
  private func emit(_ id: String, _ candidates: [String], _ final: Bool, _ failed: Bool) {
    guard activeID == id else { return }
    sendEvent("recognition", ["id": id, "candidates": candidates, "final": final, "failed": failed])
    if final || failed { cancel() }
  }

  private func makeRecognizer(_ language: String) -> SFSpeechRecognizer? {
    let preferred = Locale.Language(identifier: language)
    guard let code = preferred.languageCode?.identifier else { return nil }
    let locales = SFSpeechRecognizer.supportedLocales().filter { $0.language.languageCode?.identifier == code }
    let defaults = ["ko": "ko_KR", "en": "en_US", "ru": "ru_RU", "pt": "pt_BR", "zh": "zh_CN"]
    let locale = locales.first { $0.identifier.replacingOccurrences(of: "-", with: "_") == language.replacingOccurrences(of: "-", with: "_") }
      ?? locales.first { $0.identifier == Locale.current.identifier }
      ?? locales.first { $0.identifier == defaults[code] }
      ?? locales.sorted { $0.identifier < $1.identifier }.first
    return locale.flatMap(SFSpeechRecognizer.init(locale:))
  }

  @MainActor
  private func cancel() {
    if #available(iOS 26, *), let session = dictation as? DictationSession { session.cancel() }
    dictation = nil
    activeID = nil
    audioRequest = nil
    task?.cancel()
    task = nil
    recognizer = nil
  }
}

private final class SpeechUnavailable: Exception, @unchecked Sendable {
  override var reason: String { "Offline speech recognition is unavailable for this language." }
}
