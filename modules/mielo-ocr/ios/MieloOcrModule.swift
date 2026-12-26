import ExpoModulesCore
import Foundation
import UIKit

private struct ImageRegion: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0

  var rect: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

public final class MieloOcrModule: Module {
  private let queue = DispatchQueue(label: "com.mielo.ocr", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("MieloOcr")

    AsyncFunction("canTakePhoto") { @MainActor () async -> Bool in
      UIImagePickerController.isSourceTypeAvailable(.camera)
        && UIImagePickerController.isCameraDeviceAvailable(.rear)
    }

    AsyncFunction("isSupported") {
      KoreanOCR.isSupported()
    }.runOnQueue(queue)

    AsyncFunction("canBuildPhotoPhrases") {
      KoreanOCR.isSupported()
    }.runOnQueue(queue)

    View(PhotoWordComposerView.self) {
      Events("onAnalysis", "onSelection", "onZoom")
      Prop("uri") { (view: PhotoWordComposerView, uri: String) in view.uri = uri }
      Prop("region") { (view: PhotoWordComposerView, region: ImageRegion?) in view.region = region?.rect }
      AsyncFunction("clearSelection") { (view: PhotoWordComposerView) in view.clearSelection() }
      AsyncFunction("removeWord") { (view: PhotoWordComposerView, id: Int) in view.removeWord(id) }
      AsyncFunction("stepZoom") { (view: PhotoWordComposerView, increase: Bool) in view.stepZoom(increase: increase) }
      OnViewDidUpdateProps { (view: PhotoWordComposerView) in view.loadIfNeeded() }
    }

    AsyncFunction("recognize") { (uri: String, region: ImageRegion?) throws -> [[String: Any]] in
      return try autoreleasepool {
        try KoreanOCR.recognize(uri: uri, region: region?.rect)
      }
    }.runOnQueue(queue)
  }
}
