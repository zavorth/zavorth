// swift-tools-version: 6.3

import PackageDescription

let package = Package(
    name: "ZavorthKit",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
        .watchOS(.v11),
    ],
    products: [
        .library(name: "ZavorthProtocol", targets: ["ZavorthProtocol"]),
        .library(name: "ZavorthNativeState", targets: ["ZavorthNativeState"]),
        .library(name: "ZavorthKit", targets: ["ZavorthKit"]),
        .library(name: "ZavorthChatUI", targets: ["ZavorthChatUI"]),
    ],
    traits: [
        .trait(name: "Talk", description: "ElevenLabs cloud TTS / talk support"),
        .default(enabledTraits: ["Talk"]),
    ],
    dependencies: [
        .package(url: "https://github.com/steipete/ElevenLabsKit", exact: "0.1.3"),
        .package(url: "https://github.com/groue/GRDB.swift.git", exact: "7.11.1"),
        .package(url: "https://github.com/mgriebling/SwiftMath", exact: "1.7.3"),
        .package(url: "https://github.com/swiftlang/swift-markdown", exact: "0.9.0"),
    ],
    targets: [
        .target(
            name: "ZavorthProtocol",
            path: "Sources/ZavorthProtocol",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ],
            plugins: ["GenerateGatewayProtocol"]),
        .plugin(
            name: "GenerateGatewayProtocol",
            capability: .buildTool()),
        .target(
            name: "ZavorthNativeState",
            path: "Sources/ZavorthNativeState",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "ZavorthKit",
            dependencies: [
                "ZavorthNativeState",
                "ZavorthProtocol",
                .product(
                    name: "ElevenLabsKit",
                    package: "ElevenLabsKit",
                    condition: .when(platforms: [.iOS, .macOS], traits: ["Talk"])),
            ],
            path: "Sources/ZavorthKit",
            resources: [
                .process("Resources"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "ZavorthChatUI",
            dependencies: [
                "ZavorthKit",
                "ZavorthProtocol",
                .product(name: "GRDB", package: "GRDB.swift"),
                .product(name: "Markdown", package: "swift-markdown"),
                .product(name: "SwiftMath", package: "SwiftMath"),
            ],
            path: "Sources/ZavorthChatUI",
            resources: [
                .copy("Resources/Mermaid"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .testTarget(
            name: "ZavorthKitTests",
            dependencies: [
                "ZavorthKit",
                "ZavorthChatUI",
                "ZavorthProtocol",
                .product(name: "GRDB", package: "GRDB.swift"),
            ],
            path: "Tests/ZavorthKitTests",
            resources: [.copy("Fixtures")],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
        .testTarget(
            name: "ZavorthNativeStateTests",
            dependencies: ["ZavorthNativeState"],
            path: "Tests/ZavorthNativeStateTests",
            resources: [.copy("Fixtures")],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
    ])
