// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "YeneDeskKit",
    platforms: [
        .iOS(.v17)
    ],
    products: [
        .library(name: "YeneDeskDomain", targets: ["YeneDeskDomain"]),
        .library(name: "YeneDeskAPI", targets: ["YeneDeskAPI"]),
        .library(name: "YeneDeskPersistence", targets: ["YeneDeskPersistence"]),
        .library(name: "YeneDeskApplication", targets: ["YeneDeskApplication"])
    ],
    targets: [
        .target(name: "YeneDeskDomain"),
        .target(name: "YeneDeskAPI", dependencies: ["YeneDeskDomain"]),
        .target(name: "YeneDeskPersistence", dependencies: ["YeneDeskDomain"]),
        .target(name: "YeneDeskApplication", dependencies: ["YeneDeskDomain", "YeneDeskAPI", "YeneDeskPersistence"]),
        .testTarget(
            name: "YeneDeskKitTests",
            dependencies: ["YeneDeskDomain", "YeneDeskAPI", "YeneDeskPersistence", "YeneDeskApplication"]
        )
    ]
)
