import ExpoModulesCore
import SwiftUI
import Translation

struct TranslationItem: Record {
  @Field var id: String = ""
  @Field var text: String = ""
}

struct TranslationJob: Record {
  @Field var id: String = ""
  @Field var source: String = ""
  @Field var target: String = ""
  @Field var items: [TranslationItem] = []
  @Field var allowDownload: Bool = false
}

final class TranslationTaskProps: ExpoSwiftUI.ViewProps {
  @Field var job: TranslationJob?
  let onUpdate = EventDispatcher()
}

struct TranslationTaskHost: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: TranslationTaskProps

  var body: some View {
    if let job = props.job {
      #if targetEnvironment(simulator)
      Color.clear.onAppear {
        props.onUpdate(["jobId": job.id, "kind": "failed", "reason": "unavailable"])
      }
      #else
      if #available(iOS 18.0, *) {
        Color.clear
          .translationTask(
            source: Locale.Language(identifier: job.source),
            target: Locale.Language(identifier: job.target)
          ) { session in
            await run(job, session: session)
          }
          .id(job.id)
      } else {
        Color.clear.onAppear {
          props.onUpdate(["jobId": job.id, "kind": "failed", "reason": "unavailable"])
        }
      }
      #endif
    }
  }

  @available(iOS 18.0, *)
  @MainActor
  private func run(_ job: TranslationJob, session: TranslationSession) async {
    do {
      try Task.checkCancellation()
      guard let source = session.sourceLanguage, let target = session.targetLanguage else {
        send(job, kind: "failed", fields: ["reason": "unsupported"])
        return
      }
      switch await LanguageAvailability().status(from: source, to: target) {
      case .installed: break
      case .supported where job.allowDownload:
        try Task.checkCancellation()
        try await session.prepareTranslation()
      case .supported:
        send(job, kind: "failed", fields: ["reason": "downloadRequired"])
        return
      case .unsupported:
        send(job, kind: "failed", fields: ["reason": "unsupported"])
        return
      @unknown default:
        send(job, kind: "failed", fields: ["reason": "unavailable"])
        return
      }
      try Task.checkCancellation()
      send(job, kind: "ready")
      let requests = job.items.map { TranslationSession.Request(sourceText: $0.text, clientIdentifier: $0.id) }
      for try await response in session.translate(batch: requests) {
        try Task.checkCancellation()
        guard let id = response.clientIdentifier else { continue }
        send(job, kind: "item", fields: ["itemId": id, "text": response.targetText])
      }
      send(job, kind: "done")
    } catch {
      let details = error as NSError
      send(job, kind: "failed", fields: [
        "reason": isCancellation(error) ? "cancelled" : "failed",
        "diagnostic": "\(details.domain) \(details.code)"
      ])
    }
  }

  private func send(_ job: TranslationJob, kind: String, fields: [String: Any] = [:]) {
    guard !Task.isCancelled else { return }
    var event = fields
    event["jobId"] = job.id
    event["kind"] = kind
    props.onUpdate(event)
  }

  private func isCancellation(_ error: Error) -> Bool {
    let details = error as NSError
    return error is CancellationError || (details.domain == NSCocoaErrorDomain && details.code == NSUserCancelledError)
  }
}
