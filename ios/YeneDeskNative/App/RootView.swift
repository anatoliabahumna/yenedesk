import SwiftData
import SwiftUI

struct RootView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @EnvironmentObject private var workspace: WorkspaceStore
    @EnvironmentObject private var modules: ModulesState

    var body: some View {
        Group {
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
        .task {
            workspace.attach(cache: OfflineCache(context: modelContext))
            await workspace.bootstrap()
        }
        .onChange(of: scenePhase) { _, newPhase in
            guard newPhase == .active else { return }
            Task {
                await workspace.refreshBackendStatus()
                if workspace.phase == .ready {
                    await modules.refresh(api: workspace.client)
                }
            }
        }
    }
}
