import ExpoModulesCore
import Foundation
import UIKit

private struct ImageRegion: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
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

    AsyncFunction("recognize") { (uri: String, region: ImageRegion?) throws -> [[String: Any]] in
      let rect = region.map { CGRect(x: $0.x, y: $0.y, width: $0.width, height: $0.height) }
      return try autoreleasepool {
        try KoreanOCR.recognize(uri: uri, region: rect)
      }
    }.runOnQueue(queue)
  }
}
