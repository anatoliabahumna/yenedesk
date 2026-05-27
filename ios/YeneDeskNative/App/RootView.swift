import SwiftData
import SwiftUI

struct RootView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @EnvironmentObject private var workspace: WorkspaceStore
    @EnvironmentObject private var modules: ModulesState
    @EnvironmentObject private var auth: SupabaseAuthStore

    var body: some View {
        Group {
            switch auth.phase {
            case .loading:
                LoadingOverlay(label: "Checking session")
            case .signedOut:
                AuthGateView()
            case .signedIn:
                switch workspace.phase {
                case .loading:
                    LoadingOverlay(label: "Opening command center")
                case .needsConfiguration:
                    ConnectionSetupView()
                case .ready:
                    MainTabView(api: workspace.client)
                        .task {
                            await modules.refresh(api: workspace.client)
                        }
                }
            }
        }
        .task {
            auth.bootstrap()
            if auth.phase == .signedIn {
                workspace.attach(cache: OfflineCache(context: modelContext))
                workspace.attach(authSession: auth)
                await workspace.bootstrap()
            }
        }
        .onChange(of: auth.phase) { _, newPhase in
            guard newPhase == .signedIn else { return }
            Task {
                workspace.attach(cache: OfflineCache(context: modelContext))
                workspace.attach(authSession: auth)
                await workspace.bootstrap()
            }
        }
        .onChange(of: scenePhase) { _, newPhase in
            guard newPhase == .active else { return }
            Task {
                guard auth.phase == .signedIn else { return }
                await workspace.refreshBackendStatus()
                if workspace.phase == .ready {
                    await modules.refresh(api: workspace.client)
                }
            }
        }
    }
}
