import ExpoModulesCore
import Foundation
import MapKit
import UIKit

final class OmiroMapsException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

private func clean(_ value: String?) -> String? {
  guard let value else { return nil }
  let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
  return trimmed.isEmpty ? nil : trimmed
}

func placeDictionary(from item: MKMapItem, fallback: String) -> [String: Any] {
  let coordinate = item.location.coordinate
  let address =
    clean(item.addressRepresentations?.fullAddress(includingRegion: true, singleLine: true))
    ?? clean(item.address?.fullAddress)
    ?? clean(item.name)
    ?? fallback
  let title = clean(item.name) ?? address
  let subtitle = address == title ? "" : address
  var place: [String: Any] = [
    "id": item.identifier?.rawValue ?? "\(coordinate.latitude),\(coordinate.longitude):\(title)",
    "title": title,
    "subtitle": subtitle,
    "address": address,
    "latitude": coordinate.latitude,
    "longitude": coordinate.longitude,
  ]
  place["phoneNumber"] = clean(item.phoneNumber)
  place["websiteUri"] = item.url?.absoluteString
  place["category"] = item.pointOfInterestCategory?.rawValue
  return place
}

private func findPlaces(
  query: String, limit: Int, near region: MKCoordinateRegion? = nil
) async throws -> [MKMapItem] {
  let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !trimmed.isEmpty else { return [] }
  let request = MKLocalSearch.Request()
  request.naturalLanguageQuery = trimmed
  request.resultTypes = [.address, .pointOfInterest]
  if let region { request.region = region }
  let response = try await MKLocalSearch(request: request).start()
  return Array(response.mapItems.prefix(limit))
}

private func snapshotMap(
  latitude: Double,
  longitude: Double,
  width: Double,
  height: Double
) async throws -> String {
  let coordinate = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  let options = MKMapSnapshotter.Options()
  options.region = MKCoordinateRegion(
    center: coordinate,
    span: MKCoordinateSpan(latitudeDelta: 0.012, longitudeDelta: 0.012)
  )
  options.size = CGSize(width: max(width, 120), height: max(height, 100))
  let snapshotter = MKMapSnapshotter(options: options)
  let snapshot = try await snapshotter.start()
  let image = snapshot.image
  let point = snapshot.point(for: coordinate)
  let format = UIGraphicsImageRendererFormat()
  format.scale = image.scale
  let renderer = UIGraphicsImageRenderer(size: image.size, format: format)
  let marked = renderer.image { _ in
    image.draw(at: .zero)
    let radius = max(5, min(image.size.width, image.size.height) * 0.035)
    let marker = CGRect(
      x: point.x - radius,
      y: point.y - radius,
      width: radius * 2,
      height: radius * 2
    )
    let path = UIBezierPath(ovalIn: marker)
    UIColor(red: 0x2f / 255.0, green: 0x5d / 255.0, blue: 0x50 / 255.0, alpha: 1).setFill()
    path.fill()
    UIColor.white.setStroke()
    path.lineWidth = 2
    path.stroke()
  }
  guard let data = marked.pngData() else {
    throw OmiroMapsException("The map snapshot could not be rendered.")
  }
  let fileURL = FileManager.default.temporaryDirectory
    .appendingPathComponent("omiro-map-\(UUID().uuidString).png")
  try data.write(to: fileURL, options: [.atomic])
  return fileURL.absoluteString
}

public class OmiroMapsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OmiroMaps")

    AsyncFunction("search") { (query: String) async throws -> [[String: Any]] in
      let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
      let items = try await findPlaces(query: trimmed, limit: 5)
      return items.map { placeDictionary(from: $0, fallback: trimmed) }
    }

    AsyncFunction("searchNear") {
      (query: String, region: MapRegion) async throws -> [[String: Any]] in
      let items = try await findPlaces(query: query, limit: 20, near: region.coordinateRegion)
      return items.map { placeDictionary(from: $0, fallback: query) }
    }

    AsyncFunction("lookup") { (query: String) async throws -> [String: Any]? in
      let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
      let items = try await findPlaces(query: trimmed, limit: 1)
      guard let first = items.first else { return nil }
      return placeDictionary(from: first, fallback: trimmed)
    }

    AsyncFunction("snapshot") {
      (latitude: Double, longitude: Double, width: Double, height: Double) async throws -> String in
      try await snapshotMap(
        latitude: latitude,
        longitude: longitude,
        width: width,
        height: height
      )
    }

    View(PlacesMapView.self) {
      ViewName("PlacesMap")
      Events("onSelectPin", "onSelectPlace", "onRegionChange", "onUserLocation")

      Prop("pins") { (view: PlacesMapView, pins: [MapPin]) in view.pins = pins }
      Prop("selectedId") { (view: PlacesMapView, id: String?) in view.selectedId = id }
      Prop("focus") { (view: PlacesMapView, focus: MapFocus?) in view.focus = focus }
      Prop("bottomInset") { (view: PlacesMapView, inset: Double) in view.bottomInset = inset }
      Prop("pinColor") { (view: PlacesMapView, color: UIColor) in view.pinColor = color }
      OnViewDidUpdateProps { view in view.applyProps() }

      AsyncFunction("showUserLocation") { (view: PlacesMapView) in view.showUserLocation() }
    }

    View(LookAroundView.self) {
      ViewName("LookAround")
      Events("onAvailability")

      Prop("coordinate") { (view: LookAroundView, coordinate: MapCoordinate) in
        view.show(coordinate)
      }
    }
  }
}
