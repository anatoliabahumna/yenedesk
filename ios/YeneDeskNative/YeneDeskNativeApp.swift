import SwiftData
import SwiftUI

@main
struct YeneDeskNativeApp: App {
    @StateObject private var workspaceStore = WorkspaceStore()
    @StateObject private var dataChangeBus = DataChangeBus.shared
    @StateObject private var modulesState = ModulesState()
    @StateObject private var authStore = SupabaseAuthStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(workspaceStore)
                .environmentObject(workspaceStore.configuration)
                .environmentObject(dataChangeBus)
                .environmentObject(modulesState)
                .environmentObject(authStore)
        }
        .modelContainer(for: CachedResponse.self)
    }
}
