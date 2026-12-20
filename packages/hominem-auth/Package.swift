// swift-tools-version: 6.2
import PackageDescription

// Better Auth email OTP, the session store and the SwiftUI sign-in. Nothing here depends on Expo or
// React Native: Omiro reaches it through apps/omiro/modules/hominem-auth-bridge, and native apps
// (Still, Thames) can depend on it directly.
let package = Package(
  name: "HominemAuth",
  platforms: [.macOS(.v15), .iOS(.v18), .watchOS(.v10)],
  products: [
    .library(name: "HominemAuth", targets: ["HominemAuth"]),
    .library(name: "HominemAuthUI", targets: ["HominemAuthUI"]),
  ],
  targets: [
    .target(name: "HominemAuth"),
    .target(
      name: "HominemAuthUI",
      dependencies: ["HominemAuth"],
      resources: [.process("Resources")]
    ),
    .testTarget(name: "HominemAuthTests", dependencies: ["HominemAuth"]),
    .testTarget(name: "HominemAuthUITests", dependencies: ["HominemAuthUI"]),
  ],
  swiftLanguageModes: [.v5]
)
