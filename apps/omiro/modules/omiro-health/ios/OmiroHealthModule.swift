import ExpoModulesCore
import Foundation
import HealthKit

// Read-only HealthKit bridge. HealthKit never says whether a read request was
// granted (that would leak that the user has no data), so "determined" only
// means the permission sheet has been shown; an empty result is how a denial
// looks from here.
public class OmiroHealthModule: Module {
  private let store = HKHealthStore()

  private var weightType: HKQuantityType { HKQuantityType(.bodyMass) }

  private var readTypes: Set<HKObjectType> {
    [weightType, HKObjectType.workoutType()]
  }

  public func definition() -> ModuleDefinition {
    Name("OmiroHealth")

    Function("isAvailable") { () -> Bool in
      HKHealthStore.isHealthDataAvailable()
    }

    AsyncFunction("getAuthorizationStatus") { () async throws -> String in
      guard HKHealthStore.isHealthDataAvailable() else { return "unavailable" }
      let status = try await self.store.statusForAuthorizationRequest(toShare: [], read: self.readTypes)
      return status == .shouldRequest ? "notDetermined" : "determined"
    }

    AsyncFunction("requestAccess") { () async throws -> String in
      guard HKHealthStore.isHealthDataAvailable() else { return "unavailable" }
      try await self.store.requestAuthorization(toShare: [], read: self.readTypes)
      return "determined"
    }

    // `sinceMs` is epoch milliseconds; nil reads everything. Oldest first, so a
    // capped batch can be continued from its last sample.
    AsyncFunction("queryWeights") { (sinceMs: Double?, limit: Int) async throws -> [[String: Any]] in
      let descriptor = HKSampleQueryDescriptor(
        predicates: [.quantitySample(type: self.weightType, predicate: Self.predicate(sinceMs))],
        sortDescriptors: [SortDescriptor(\.startDate, order: .forward)],
        limit: limit
      )
      let samples = try await descriptor.result(for: self.store)
      return samples.map { sample in
        [
          "externalId": sample.uuid.uuidString,
          "kg": sample.quantity.doubleValue(for: .gramUnit(with: .kilo)),
          "measuredAtMs": sample.startDate.timeIntervalSince1970 * 1000,
        ]
      }
    }

    AsyncFunction("queryWorkouts") { (sinceMs: Double?, limit: Int) async throws -> [[String: Any]] in
      let descriptor = HKSampleQueryDescriptor(
        predicates: [.workout(Self.predicate(sinceMs))],
        sortDescriptors: [SortDescriptor(\.startDate, order: .forward)],
        limit: limit
      )
      let workouts = try await descriptor.result(for: self.store)
      return workouts.map { workout in
        [
          "externalId": workout.uuid.uuidString,
          "activityType": Self.activityName(workout.workoutActivityType),
          "startedAtMs": workout.startDate.timeIntervalSince1970 * 1000,
          "endedAtMs": workout.endDate.timeIntervalSince1970 * 1000,
          "durationS": workout.duration,
          "calories": Self.activeCalories(workout) as Any,
          "distanceM": Self.distanceMeters(workout) as Any,
        ]
      }
    }
  }

  private static func predicate(_ sinceMs: Double?) -> NSPredicate? {
    guard let sinceMs else { return nil }
    return HKQuery.predicateForSamples(
      withStart: Date(timeIntervalSince1970: sinceMs / 1000),
      end: nil,
      options: .strictStartDate
    )
  }

  private static func activeCalories(_ workout: HKWorkout) -> Double? {
    workout.statistics(for: HKQuantityType(.activeEnergyBurned))?
      .sumQuantity()?
      .doubleValue(for: .kilocalorie())
  }

  private static func distanceMeters(_ workout: HKWorkout) -> Double? {
    let distanceTypes: [HKQuantityTypeIdentifier] = [
      .distanceWalkingRunning, .distanceCycling, .distanceSwimming, .distanceWheelchair,
      .distanceDownhillSnowSports,
    ]
    for identifier in distanceTypes {
      if let meters = workout.statistics(for: HKQuantityType(identifier))?
        .sumQuantity()?
        .doubleValue(for: .meter())
      {
        return meters
      }
    }
    return nil
  }

  private static func activityName(_ type: HKWorkoutActivityType) -> String {
    switch type {
    case .running: return "running"
    case .walking: return "walking"
    case .hiking: return "hiking"
    case .cycling: return "cycling"
    case .swimming: return "swimming"
    case .yoga: return "yoga"
    case .pilates: return "pilates"
    case .rowing: return "rowing"
    case .elliptical: return "elliptical"
    case .stairClimbing: return "stairs"
    case .traditionalStrengthTraining, .functionalStrengthTraining: return "strength"
    case .highIntensityIntervalTraining: return "hiit"
    case .coreTraining: return "core"
    case .dance, .cardioDance, .socialDance: return "dance"
    case .soccer: return "soccer"
    case .basketball: return "basketball"
    case .tennis: return "tennis"
    case .golf: return "golf"
    case .mixedCardio: return "cardio"
    case .flexibility: return "stretching"
    case .cooldown: return "cooldown"
    default: return "other"
    }
  }
}
