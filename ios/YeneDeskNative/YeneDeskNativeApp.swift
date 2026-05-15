import SwiftData
import SwiftUI

@main
struct YeneDeskNativeApp: App {
    @StateObject private var workspaceStore = WorkspaceStore()
    @StateObject private var dataChangeBus = DataChangeBus.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(workspaceStore)
                .environmentObject(workspaceStore.configuration)
                .environmentObject(dataChangeBus)
        }
        .modelContainer(for: CachedResponse.self)
    }
}
