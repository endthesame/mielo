import ExpoModulesCore
import Foundation
import Translation

public final class MieloTranslationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MieloTranslation")

    AsyncFunction("availability") { (source: String, target: String) async -> String in
      #if targetEnvironment(simulator)
      return "simulator"
      #else
      guard #available(iOS 18.0, *) else { return "unavailable" }
      let status = await LanguageAvailability().status(
        from: Locale.Language(identifier: source),
        to: Locale.Language(identifier: target)
      )
      switch status {
      case .installed: return "installed"
      case .supported: return "downloadRequired"
      case .unsupported: return "unsupported"
      @unknown default: return "unavailable"
      }
      #endif
    }

    View(TranslationTaskHost.self)
  }
}
