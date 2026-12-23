// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CapacitorHomeWidgets",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapacitorHomeWidgets",
            targets: ["HomeWidgetsPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "example-app/ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "HomeWidgetsPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "Cordova", package: "capacitor-ios")
            ],
            path: "ios/Sources/HomeWidgetsPlugin")
    ]
)
