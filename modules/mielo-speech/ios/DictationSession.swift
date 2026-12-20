import AVFoundation
import Speech

@available(iOS 26, *)
@MainActor
final class DictationSession {
  static func transcriber(language: String) async -> DictationTranscriber? {
    guard let locale = await DictationTranscriber.supportedLocale(equivalentTo: Locale(identifier: language)) else { return nil }
    return DictationTranscriber(locale: locale, contentHints: [.shortForm], transcriptionOptions: [],
      reportingOptions: [.volatileResults, .alternativeTranscriptions], attributeOptions: [])
  }

  private let analyzer: SpeechAnalyzer
  private let input: AsyncStream<AnalyzerInput>.Continuation
  private let output: AVAudioFormat?
  private let converter: AVAudioConverter?
  private var analysis: Task<Void, Never>?
  private var updates: Task<Void, Never>?

  init(transcriber: DictationTranscriber, hints: [String], source: AVAudioFormat?, file: AVAudioFile?,
       report: @escaping ([String], Bool, Bool) -> Void) async throws {
    analyzer = SpeechAnalyzer(modules: [transcriber])
    let context = AnalysisContext()
    context.contextualStrings = [.general: hints]
    try await analyzer.setContext(context)
    let stream = AsyncStream<AnalyzerInput>.makeStream()
    input = stream.continuation
    if let source {
      let target = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber], considering: source)
      guard let target else { throw CocoaError(.featureUnsupported) }
      output = target
      converter = source == target ? nil : AVAudioConverter(from: source, to: target)
      guard source == target || converter != nil else { throw CocoaError(.featureUnsupported) }
      try await analyzer.prepareToAnalyze(in: target)
    } else {
      output = nil
      converter = nil
    }
    let analyzer = self.analyzer
    updates = Task {
      var texts: [String] = []
      var alternatives: [String] = []
      do {
        for try await update in transcriber.results {
          guard !Task.isCancelled else { return }
          let text = String(update.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
          guard !text.isEmpty else { continue }
          if update.isFinal {
            texts.append(text)
            alternatives = update.alternatives.map { String($0.characters) }
          }
          let combined = (update.isFinal ? texts : texts + [text]).joined(separator: " ")
          report([combined], false, false)
        }
        guard !Task.isCancelled else { return }
        let best = texts.joined(separator: " ")
        let others = texts.count == 1 ? alternatives.filter { !$0.isEmpty && $0 != best } : []
        report(best.isEmpty ? [] : [best] + others, true, false)
      } catch {
        if !Task.isCancelled { report([], false, true) }
      }
    }
    analysis = Task {
      do {
        if let file {
          try await analyzer.start(inputAudioFile: file, finishAfterFile: true)
        } else {
          _ = try await analyzer.analyzeSequence(stream.stream)
          try await analyzer.finalizeAndFinishThroughEndOfInput()
        }
      } catch {
        if !Task.isCancelled { report([], false, true) }
      }
    }
  }

  func append(_ buffer: AVAudioPCMBuffer) {
    guard let converter, let output else {
      input.yield(AnalyzerInput(buffer: buffer))
      return
    }
    let frames = ceil(Double(buffer.frameLength) * output.sampleRate / buffer.format.sampleRate)
    guard let converted = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: AVAudioFrameCount(frames)) else { return }
    var supplied = false
    var error: NSError?
    let status = converter.convert(to: converted, error: &error) { _, flag in
      flag.pointee = supplied ? .noDataNow : .haveData
      defer { supplied = true }
      return supplied ? nil : buffer
    }
    if status != .error, converted.frameLength > 0 { input.yield(AnalyzerInput(buffer: converted)) }
  }

  func finish() { input.finish() }

  func cancel() {
    updates?.cancel()
    analysis?.cancel()
    input.finish()
    let analyzer = self.analyzer
    Task { await analyzer.cancelAndFinishNow() }
  }
}
