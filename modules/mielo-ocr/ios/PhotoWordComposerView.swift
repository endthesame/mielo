import ExpoModulesCore
import UIKit

final class PhotoWordComposerView: ExpoView, UIScrollViewDelegate {
  private struct Source: Equatable {
    let uri: String
    let region: CGRect?
  }

  private let scrollView = UIScrollView()
  private let photoView = UIImageView()
  private var words: [KoreanOCR.PhotoWord] = []
  private var buttons: [UIButton] = []
  private var badges: [Int: UILabel] = [:]
  private var selected: [Int] = []
  private static let accent = UIColor(red: 49.0 / 255, green: 87.0 / 255, blue: 69.0 / 255, alpha: 1)
  private var loadedSource: Source?
  private var lastViewport = CGSize.zero
  private var analysisTask: Task<Void, Never>?

  var wordBoxes: [KoreanOCR.PhotoWord] = []
  var initialSelection: [Int] = []
  var uri = ""
  var region: CGRect?
  let onAnalysis = EventDispatcher()
  let onSelection = EventDispatcher()
  let onZoom = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    scrollView.delegate = self
    scrollView.maximumZoomScale = 4
    scrollView.contentInsetAdjustmentBehavior = .never
    scrollView.showsHorizontalScrollIndicator = false
    scrollView.showsVerticalScrollIndicator = false
    photoView.contentMode = .scaleAspectFit
    photoView.isUserInteractionEnabled = true
    scrollView.addSubview(photoView)
    addSubview(scrollView)
  }

  deinit {
    analysisTask?.cancel()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.size != lastViewport else { return }
    let center = photoCenter()
    let zoom = scrollView.zoomScale
    scrollView.frame = bounds
    lastViewport = bounds.size
    fitPhoto(center: center, zoom: zoom)
  }

  private func fitPhoto(center: CGPoint = CGPoint(x: 0.5, y: 0.5), zoom: CGFloat = 1) {
    guard let image = photoView.image, bounds.width > 0, bounds.height > 0 else { return }
    let scale = min(bounds.width / image.size.width, bounds.height / image.size.height)
    scrollView.setZoomScale(1, animated: false)
    photoView.frame = CGRect(x: 0, y: 0, width: image.size.width * scale, height: image.size.height * scale)
    scrollView.contentSize = photoView.frame.size
    layoutWords()
    setZoom(zoom, centeredAt: center)
  }

  private func photoCenter() -> CGPoint {
    let size = photoView.bounds.size
    guard size.width > 0, size.height > 0 else { return CGPoint(x: 0.5, y: 0.5) }
    let center = photoView.convert(CGPoint(x: scrollView.bounds.midX, y: scrollView.bounds.midY), from: scrollView)
    return CGPoint(x: center.x / size.width, y: center.y / size.height)
  }

  private func setZoom(_ scale: CGFloat, centeredAt center: CGPoint) {
    scrollView.setZoomScale(scale, animated: false)
    scrollViewDidZoom(scrollView)
    let inset = scrollView.contentInset
    let size = scrollView.contentSize
    let viewport = scrollView.bounds.size
    scrollView.contentOffset = CGPoint(
      x: min(max(center.x * size.width - viewport.width / 2, -inset.left), size.width - viewport.width + inset.right),
      y: min(max(center.y * size.height - viewport.height / 2, -inset.top), size.height - viewport.height + inset.bottom)
    )
    publishZoom()
  }

  func stepZoom(increase: Bool) {
    guard photoView.image != nil else { return }
    let zoom = scrollView.zoomScale * (increase ? 1.5 : 1 / 1.5)
    let scale = min(max(zoom, scrollView.minimumZoomScale), scrollView.maximumZoomScale)
    setZoom(scale, centeredAt: photoCenter())
  }

  func loadIfNeeded() {
    let source = Source(uri: uri, region: region)
    guard !source.uri.isEmpty, loadedSource != source else { return }
    loadedSource = source
    analysisTask?.cancel()
    clearSelection()
    renderWords([])
    analysisTask = Task { [weak self] in
      do {
        let image = try await Task.detached(priority: .userInitiated) {
          try KoreanOCR.prepareImage(uri: source.uri, region: source.region).input
        }.value
        try Task.checkCancellation()
        self?.photoView.image = UIImage(cgImage: image)
        self?.fitPhoto()
        guard let self else { return }
        self.renderWords(self.wordBoxes)
        self.selected = self.initialSelection.filter { self.words.indices.contains($0) }
        self.updateSelection()
        // Enlarge small targets while keeping the full width of the page visible.
        if let height = self.buttons.map({ $0.bounds.height }).sorted().dropFirst(self.buttons.count / 2).first,
           height > 0, self.photoView.bounds.width > 0 {
          let scale = min(2, self.bounds.width / self.photoView.bounds.width, 32 / height)
          if scale > 1 {
            self.setZoom(scale, centeredAt: CGPoint(x: 0.5, y: 0))
          }
        }
        self.onAnalysis(["state": self.words.isEmpty ? "empty" : "ready"])
      } catch {
        if !Task.isCancelled {
          self?.onAnalysis(["state": "error"])
        }
      }
    }
  }

  private func renderWords(_ recognized: [KoreanOCR.PhotoWord]) {
    buttons.forEach { $0.removeFromSuperview() }
    words = recognized
    buttons = words.enumerated().map { index, word in
      let button = UIButton(type: .custom)
      button.tag = index
      button.accessibilityLabel = word.text
      button.accessibilityLanguage = "ko"
      button.layer.cornerRadius = 4
      button.layer.borderWidth = 1
      button.addTarget(self, action: #selector(toggleWord(_:)), for: .touchUpInside)
      photoView.addSubview(button)
      return button
    }
    buttons.forEach { styleWord($0, position: nil) }
    layoutWords()
  }

  private func layoutWords() {
    let size = photoView.bounds.size
    for (word, button) in zip(words, buttons) {
      let box = word.bounds.applying(CGAffineTransform(scaleX: size.width, y: size.height))
      button.frame = box.insetBy(dx: -1, dy: -2).intersection(photoView.bounds)
    }
  }

  private func styleWord(_ button: UIButton, position: Int?) {
    let active = position != nil
    button.isSelected = active
    button.accessibilityValue = position.map { String($0) }
    button.backgroundColor = Self.accent.withAlphaComponent(active ? 0.34 : 0.10)
    button.layer.borderColor = Self.accent.withAlphaComponent(active ? 0.96 : 0.48).cgColor
  }

  @objc private func toggleWord(_ button: UIButton) {
    if selected.contains(button.tag) {
      removeWord(button.tag)
    } else {
      selected.append(button.tag)
      updateSelection()
    }
  }

  func removeWord(_ id: Int) {
    guard let index = selected.firstIndex(of: id) else { return }
    selected.remove(at: index)
    deselectWord(id)
    updateSelection()
  }

  func clearSelection() {
    guard !selected.isEmpty else { return }
    selected.forEach(deselectWord)
    selected.removeAll()
    updateSelection()
  }

  private func deselectWord(_ id: Int) {
    styleWord(buttons[id], position: nil)
    badges.removeValue(forKey: id)?.removeFromSuperview()
  }

  private func updateSelection() {
    for (index, id) in selected.enumerated() {
      let position = index + 1
      styleWord(buttons[id], position: position)
      let badge = badges[id] ?? makeBadge(for: id)
      badge.text = String(position)
    }
    layoutBadges()
    onSelection(["words": selected.map { ["id": $0, "text": words[$0].text] }])
  }

  private func makeBadge(for id: Int) -> UILabel {
    let badge = UILabel()
    badge.isAccessibilityElement = false
    badge.isUserInteractionEnabled = false
    badge.textAlignment = .center
    badge.textColor = .white
    badge.backgroundColor = Self.accent
    badge.layer.borderColor = UIColor.white.cgColor
    badge.layer.masksToBounds = true
    photoView.addSubview(badge)
    badges[id] = badge
    return badge
  }

  private func layoutBadges() {
    let zoom = scrollView.zoomScale
    let height = 16 / zoom
    for (id, badge) in badges {
      let word = buttons[id].frame
      badge.font = .monospacedDigitSystemFont(ofSize: 10 / zoom, weight: .semibold)
      let width = max(height, badge.intrinsicContentSize.width + 6 / zoom)
      // Keep the numbers above the glyphs and within the edges of the photo.
      badge.frame = CGRect(x: min(word.minX, max(0, photoView.bounds.width - width)),
                           y: max(0, word.minY - height + 1 / zoom), width: width, height: height)
      badge.layer.cornerRadius = height / 2
      badge.layer.borderWidth = 1 / zoom
    }
  }

  func viewForZooming(in scrollView: UIScrollView) -> UIView? { photoView }

  func scrollViewDidZoom(_ scrollView: UIScrollView) {
    let horizontal = max(0, (scrollView.bounds.width - scrollView.contentSize.width) / 2)
    let vertical = max(0, (scrollView.bounds.height - scrollView.contentSize.height) / 2)
    scrollView.contentInset = UIEdgeInsets(top: vertical, left: horizontal, bottom: vertical, right: horizontal)
    layoutBadges()
  }

  func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
    publishZoom()
  }

  private func publishZoom() {
    onZoom([
      "canZoomIn": scrollView.zoomScale < scrollView.maximumZoomScale - 0.01,
      "canZoomOut": scrollView.zoomScale > scrollView.minimumZoomScale + 0.01
    ])
  }
}
