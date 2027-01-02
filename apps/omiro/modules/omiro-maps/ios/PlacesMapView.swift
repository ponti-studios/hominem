import CoreLocation
import ExpoModulesCore
import MapKit
import UIKit

struct MapCoordinate: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0

  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  }
}

struct MapRegion: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var latitudeDelta: Double = 0.05
  @Field var longitudeDelta: Double = 0.05

  var coordinateRegion: MKCoordinateRegion {
    MKCoordinateRegion(
      center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
      span: MKCoordinateSpan(latitudeDelta: latitudeDelta, longitudeDelta: longitudeDelta)
    )
  }
}

struct MapPin: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var saved: Bool = true
}

/// Where the camera should go. The map moves only when `key` changes, so a re-render never
/// pulls the map back from where someone has panned it.
struct MapFocus: Record {
  @Field var key: String = ""
  @Field var coordinates: [MapCoordinate] = []
}

private final class PinAnnotation: NSObject, MKAnnotation {
  let pin: MapPin
  let coordinate: CLLocationCoordinate2D
  var title: String? { pin.title }

  init(_ pin: MapPin) {
    self.pin = pin
    coordinate = CLLocationCoordinate2D(latitude: pin.latitude, longitude: pin.longitude)
  }

  func matches(_ other: MapPin) -> Bool {
    pin.title == other.title && pin.saved == other.saved && pin.latitude == other.latitude
      && pin.longitude == other.longitude
  }
}

private let closeUpMeters = 900.0
private let clusterID = "places"

final class PlacesMapView: ExpoView, MKMapViewDelegate, CLLocationManagerDelegate {
  let onSelectPin = EventDispatcher()
  let onSelectPlace = EventDispatcher()
  let onRegionChange = EventDispatcher()
  let onUserLocation = EventDispatcher()

  var pins: [MapPin] = []
  var selectedId: String?
  var focus: MapFocus?
  var bottomInset = 0.0
  var pinColor = UIColor.systemRed

  // The dark theme's pin colour is light, so white would wash out on it.
  private let glyphColor = UIColor { $0.userInterfaceStyle == .dark ? .black : .white }
  private let map = MKMapView()
  private let location = CLLocationManager()
  private var annotations: [String: PinAnnotation] = [:]
  private var appliedFocusKey: String?
  private var applyingSelection = false
  private var wantsUserLocation = false
  private var placeRequest: Task<Void, Never>?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    map.delegate = self
    map.selectableMapFeatures = [.pointsOfInterest]
    map.showsCompass = false
    map.insetsLayoutMarginsFromSafeArea = false
    map.accessibilityIdentifier = "places-map"
    let configuration = MKStandardMapConfiguration(elevationStyle: .realistic)
    configuration.pointOfInterestFilter = .includingAll
    map.preferredConfiguration = configuration
    map.register(
      MKMarkerAnnotationView.self,
      forAnnotationViewWithReuseIdentifier: MKMapViewDefaultAnnotationViewReuseIdentifier)
    addSubview(map)
    location.delegate = self
  }

  deinit { placeRequest?.cancel() }

  override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    applyFocus()
  }

  func applyProps() {
    // Keeps Apple's logo and legal link above the sheet.
    map.layoutMargins = UIEdgeInsets(top: 0, left: 16, bottom: bottomInset, right: 16)
    syncPins()
    syncSelection()
    applyFocus()
  }

  private func syncPins() {
    let wanted = Dictionary(pins.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    let stale = annotations.filter { id, annotation in
      guard let pin = wanted[id] else { return true }
      return !annotation.matches(pin)
    }
    applyingSelection = true
    map.removeAnnotations(Array(stale.values))
    applyingSelection = false
    for id in stale.keys { annotations[id] = nil }
    let added = wanted.values.filter { annotations[$0.id] == nil }.map(PinAnnotation.init)
    for annotation in added { annotations[annotation.pin.id] = annotation }
    map.addAnnotations(added)
  }

  private func syncSelection() {
    let current = map.selectedAnnotations.first
    let target = selectedId.flatMap { annotations[$0] }
    guard current !== target else { return }
    // A tapped Apple place stays highlighted while its card is open.
    if target == nil, selectedId != nil, current is MKMapFeatureAnnotation { return }
    applyingSelection = true
    if let current {
      map.deselectAnnotation(current, animated: true)
      map.view(for: current)?.clusteringIdentifier = clusterID
    }
    if let target {
      // A view joins or leaves a cluster only when its annotation is added, so a clustered pin is
      // added again to stand on its own while its card is open.
      if let view = map.view(for: target), view.cluster == nil {
        view.clusteringIdentifier = nil
      } else {
        map.removeAnnotation(target)
        map.addAnnotation(target)
      }
      map.selectAnnotation(target, animated: true)
    }
    applyingSelection = false
  }

  private func applyFocus() {
    guard let focus, focus.key != appliedFocusKey, !focus.coordinates.isEmpty,
      bounds.width > 0, bounds.height > 0
    else { return }
    let animated = appliedFocusKey != nil && !UIAccessibility.isReduceMotionEnabled
    appliedFocusKey = focus.key
    let rect = focus.coordinates.reduce(MKMapRect.null) { rect, item in
      let side = closeUpMeters * MKMapPointsPerMeterAtLatitude(item.latitude)
      let point = MKMapPoint(item.coordinate)
      return rect.union(
        MKMapRect(x: point.x - side / 2, y: point.y - side / 2, width: side, height: side))
    }
    map.setVisibleMapRect(framed(rect), animated: animated)
  }

  /// The rect to give MapKit so that `rect` lands in the part the sheet and buttons leave clear.
  /// MapKit fits what it is given inside the layout margins, so this describes that inner area.
  private func framed(_ rect: MKMapRect) -> MKMapRect {
    let fitted = bounds.inset(by: map.layoutMargins)
    let clear = bounds.inset(
      by: UIEdgeInsets(top: safeAreaInsets.top + 88, left: 40, bottom: bottomInset + 32, right: 40))
    let unitsPerPoint = max(rect.width / max(clear.width, 1), rect.height / max(clear.height, 1))
    return MKMapRect(
      x: rect.midX - (clear.midX - fitted.minX) * unitsPerPoint,
      y: rect.midY - (clear.midY - fitted.minY) * unitsPerPoint,
      width: fitted.width * unitsPerPoint,
      height: fitted.height * unitsPerPoint)
  }

  func showUserLocation() {
    wantsUserLocation = true
    switch location.authorizationStatus {
    case .notDetermined: location.requestWhenInUseAuthorization()
    case .authorizedAlways, .authorizedWhenInUse: followUser()
    default: onUserLocation(["denied": true])
    }
  }

  private func followUser() {
    wantsUserLocation = false
    map.showsUserLocation = true
    map.setUserTrackingMode(.follow, animated: !UIAccessibility.isReduceMotionEnabled)
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    switch manager.authorizationStatus {
    case .authorizedAlways, .authorizedWhenInUse:
      map.showsUserLocation = true
      if wantsUserLocation { followUser() }
    case .denied, .restricted:
      if wantsUserLocation { onUserLocation(["denied": true]) }
      wantsUserLocation = false
    default: break
    }
  }

  func mapView(_ mapView: MKMapView, didUpdate userLocation: MKUserLocation) {
    guard let coordinate = userLocation.location?.coordinate else { return }
    onUserLocation(["latitude": coordinate.latitude, "longitude": coordinate.longitude])
  }

  func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    if let cluster = annotation as? MKClusterAnnotation {
      let view = mapView.dequeueReusableAnnotationView(
        withIdentifier: MKMapViewDefaultClusterAnnotationViewReuseIdentifier, for: cluster)
      let anySaved = cluster.memberAnnotations.contains { ($0 as? PinAnnotation)?.pin.saved == true }
      (view as? MKMarkerAnnotationView)?.markerTintColor = anySaved ? pinColor : .systemGray
      return view
    }
    guard let annotation = annotation as? PinAnnotation else { return nil }
    let view = mapView.dequeueReusableAnnotationView(
      withIdentifier: MKMapViewDefaultAnnotationViewReuseIdentifier, for: annotation)
    guard let marker = view as? MKMarkerAnnotationView else { return view }
    marker.markerTintColor = annotation.pin.saved ? pinColor : .systemGray
    marker.glyphTintColor = annotation.pin.saved ? glyphColor : .white
    marker.glyphImage = annotation.pin.saved ? UIImage(systemName: "bookmark.fill") : nil
    marker.clusteringIdentifier = annotation.pin.id == selectedId ? nil : clusterID
    marker.displayPriority = annotation.pin.saved ? .required : .defaultHigh
    marker.titleVisibility = .adaptive
    marker.accessibilityIdentifier = "places-pin-\(annotation.pin.id)"
    return marker
  }

  func mapView(_ mapView: MKMapView, didSelect annotation: MKAnnotation) {
    guard !applyingSelection else { return }
    placeRequest?.cancel()
    if let annotation = annotation as? PinAnnotation {
      onSelectPin(["id": annotation.pin.id])
    } else if let cluster = annotation as? MKClusterAnnotation {
      mapView.deselectAnnotation(cluster, animated: false)
      mapView.showAnnotations(
        cluster.memberAnnotations, animated: !UIAccessibility.isReduceMotionEnabled)
    } else if let feature = annotation as? MKMapFeatureAnnotation {
      placeRequest = Task { @MainActor [weak self] in
        let item = try? await MKMapItemRequest(mapFeatureAnnotation: feature).mapItem
        guard let self, let item, !Task.isCancelled else { return }
        self.onSelectPlace(["place": placeDictionary(from: item, fallback: feature.title ?? "")])
      }
    }
  }

  func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
    let region = mapView.region
    onRegionChange([
      "latitude": region.center.latitude,
      "longitude": region.center.longitude,
      "latitudeDelta": region.span.latitudeDelta,
      "longitudeDelta": region.span.longitudeDelta,
    ])
  }
}

/// Apple's street-level imagery for one coordinate. Reports whether there is any, so the card can
/// leave the space out where Apple has no coverage.
final class LookAroundView: ExpoView {
  let onAvailability = EventDispatcher()

  private let controller = MKLookAroundViewController()
  private var request: Task<Void, Never>?
  private var shown: CLLocationCoordinate2D?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    addSubview(controller.view)
  }

  deinit { request?.cancel() }

  override func layoutSubviews() {
    super.layoutSubviews()
    controller.view.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil, controller.parent == nil, let parent = owningController else { return }
    parent.addChild(controller)
    controller.didMove(toParent: parent)
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    guard newWindow == nil, controller.parent != nil else { return }
    controller.willMove(toParent: nil)
    controller.removeFromParent()
  }

  private var owningController: UIViewController? {
    var responder: UIResponder? = superview
    while let current = responder {
      if let controller = current as? UIViewController { return controller }
      responder = current.next
    }
    return nil
  }

  func show(_ target: MapCoordinate) {
    let coordinate = target.coordinate
    if let shown, shown.latitude == coordinate.latitude, shown.longitude == coordinate.longitude {
      return
    }
    shown = coordinate
    request?.cancel()
    request = Task { @MainActor [weak self] in
      let scene = try? await MKLookAroundSceneRequest(coordinate: coordinate).scene
      guard let self, !Task.isCancelled else { return }
      self.controller.scene = scene
      self.onAvailability(["available": scene != nil])
    }
  }
}
