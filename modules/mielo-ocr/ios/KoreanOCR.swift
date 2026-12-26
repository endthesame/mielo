import ImageIO
import Vision

enum KoreanOCR {
  enum Failure: Error {
    case unsupportedLanguage, unreadableImage, invalidRegion
  }

  private static func makeRequest() throws -> VNRecognizeTextRequest {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    guard try request.supportedRecognitionLanguages().contains("ko-KR") else {
      throw Failure.unsupportedLanguage
    }
    request.recognitionLanguages = ["ko-KR"]
    request.usesLanguageCorrection = true
    request.minimumTextHeight = 0.01
    return request
  }

  static func isSupported() -> Bool {
    (try? makeRequest()) != nil
  }

  static func recognize(uri: String, region: CGRect?) throws -> [[String: Any]] {
    let request = try makeRequest()
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 2560
    ]
    guard let url = URL(string: uri), url.isFileURL,
          let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    else { throw Failure.unreadableImage }

    let bounds = CGRect(x: 0, y: 0, width: image.width, height: image.height)
    var crop = bounds
    var input = image
    if let region {
      guard region.size.width > 0, region.size.height > 0,
            CGRect(x: 0, y: 0, width: 1, height: 1).contains(region)
      else { throw Failure.invalidRegion }
      crop = region.applying(CGAffineTransform(scaleX: bounds.width, y: bounds.height)).integral.intersection(bounds)
      guard let cropped = image.cropping(to: crop) else { throw Failure.invalidRegion }
      input = cropped
    }

    try VNImageRequestHandler(cgImage: input, options: [:]).perform([request])
    return (request.results ?? []).compactMap { observation in
      guard let candidate = observation.topCandidates(1).first else { return nil }
      // Vision uses a bottom-left origin relative to the cropped input.
      let box = observation.boundingBox
      return [
        "text": candidate.string,
        "confidence": candidate.confidence,
        "bounds": [
          "x": (crop.minX + box.minX * crop.width) / bounds.width,
          "y": (crop.minY + (1 - box.maxY) * crop.height) / bounds.height,
          "width": box.width * crop.width / bounds.width,
          "height": box.height * crop.height / bounds.height
        ]
      ]
    }
  }
}
