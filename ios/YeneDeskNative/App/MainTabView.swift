import SwiftUI

struct MainTabView: View {
    enum Tab: String {
        case today
        case notes
        case capture
        case review
        case more
    }

    let api: APIClient
    #if DEBUG
    @AppStorage("visualTestTab") private var selectedRaw = Tab.today.rawValue
    @AppStorage("visualTestMoreRoute") private var visualTestMoreRouteRaw = ""
    @State private var consumedVisualLaunchOverrides = false
    #else
    @State private var selectedRaw = Tab.today.rawValue
    #endif
    @State private var moreRoute: MoreRoute?

    private var selectedTab: Binding<Tab> {
        Binding(
            get: { Tab(rawValue: selectedRaw) ?? .today },
            set: { selectedRaw = $0.rawValue }
        )
    }

    var body: some View {
        TabView(selection: selectedTab) {
            TodayView(api: api, onOpenSettings: { openModule("settings") }, onOpenModule: openModule)
                .tabItem { Label("Today", systemImage: "sparkles") }
                .tag(Tab.today)
            NotesView(api: api)
                .tabItem { Label("Notes", systemImage: "note.text") }
                .tag(Tab.notes)
            CaptureTabView(api: api)
                .tabItem { Label("Capture", systemImage: "plus.circle.fill") }
                .tag(Tab.capture)
            ReviewView(api: api)
                .tabItem { Label("Review", systemImage: "checklist") }
                .tag(Tab.review)
            MoreView(api: api, requestedRoute: $moreRoute)
                .tabItem { Label("More", systemImage: "ellipsis.circle") }
                .tag(Tab.more)
        }
        .tint(DeskDesign.accent)
        #if DEBUG
        .onAppear {
            consumeVisualLaunchOverrides()
            consumeVisualTestRoute()
        }
        .onChange(of: visualTestMoreRouteRaw) { _, _ in consumeVisualTestRoute() }
        #endif
    }

    private func openModule(_ module: String) {
        switch module.lowercased() {
        case "notes", "note":
            selectedRaw = Tab.notes.rawValue
        case "tasks", "task", "inbox", "desk":
            selectedRaw = Tab.today.rawValue
        case "finance", "money", "fitness", "workouts", "workout", "meals", "meal":
            selectedRaw = Tab.more.rawValue
            switch module.lowercased() {
            case "finance", "money":
                moreRoute = .finance
            case "fitness", "workouts", "workout":
                moreRoute = .fitness
            default:
                moreRoute = .meal
            }
        case "settings":
            selectedRaw = Tab.more.rawValue
            moreRoute = .settings
        case "review", "open-loops", "loops":
            selectedRaw = Tab.review.rawValue
        case "capture":
            selectedRaw = Tab.capture.rawValue
        default:
            selectedRaw = Tab.today.rawValue
        }
    }

    #if DEBUG
    private func consumeVisualLaunchOverrides() {
        guard !consumedVisualLaunchOverrides else { return }
        consumedVisualLaunchOverrides = true
        let environment = ProcessInfo.processInfo.environment
        if let tabRaw = environment["YENEDESK_VISUAL_TAB"],
           let tab = Tab(rawValue: tabRaw) {
            selectedRaw = tab.rawValue
        }
        if let routeRaw = environment["YENEDESK_VISUAL_MORE_ROUTE"],
           let route = MoreRoute(rawValue: routeRaw) {
            selectedRaw = Tab.more.rawValue
            moreRoute = route
        }
    }

    private func consumeVisualTestRoute() {
        guard let route = MoreRoute(rawValue: visualTestMoreRouteRaw) else { return }
        selectedRaw = Tab.more.rawValue
        moreRoute = route
        visualTestMoreRouteRaw = ""
    }
    #endif
}

struct CaptureTabView: View {
    @EnvironmentObject private var modules: ModulesState
    @StateObject private var viewModel: CaptureTabViewModel
    @State private var showCapture = false
    private let api: APIClient

    init(api: APIClient) {
        self.api = api
        _viewModel = StateObject(wrappedValue: CaptureTabViewModel(api: api))
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        header
                        if let message = viewModel.message {
                            StatusPill(title: message, systemImage: "checkmark.circle.fill", tint: DeskDesign.success)
                                .transition(.opacity.combined(with: .move(edge: .top)))
                        }
                        PrimaryActionButton(title: "New Capture", systemImage: "square.and.pencil") {
                            showCapture = true
                        }
                        .accessibilityIdentifier("capture.new")
                        intentGrid
                        offlinePanel
                    }
                    .padding()
                    .safeAreaPadding(.bottom, 24)
                }
            }
            .navigationTitle("Capture")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showCapture = true
                    } label: {
                        Label("New Capture", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $showCapture) {
                CaptureSheet { kind, title, body, dueDate in
                    let outcome = try await viewModel.save(type: kind, title: title, body: body, dueDate: dueDate)
                    await reconcileModules(after: outcome)
                }
            }
            .task { viewModel.refreshDrafts() }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 14) {
            StatusPill(title: "Universal Inbox", systemImage: "command", tint: DeskDesign.accent)
            Text("Capture anything")
                .font(.largeTitle.weight(.bold))
                .fixedSize(horizontal: false, vertical: true)
            Text("Notes, journal entries, reminders, focus tasks, money, movement, and meals all start from the same fast form.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.06))
    }

    private var intentGrid: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Fast Defaults", subtitle: "Pick a mode only when it makes the capture clearer.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 132), spacing: 10)], spacing: 10) {
                StatusPill(title: "Smart", systemImage: "sparkles", tint: DeskDesign.accent)
                StatusPill(title: "Focus", systemImage: "target", tint: DeskDesign.accent)
                StatusPill(title: "Reminder", systemImage: "bell", tint: DeskDesign.warning)
                StatusPill(title: "Journal", systemImage: "book.closed", tint: DeskDesign.secondaryAccent)
                StatusPill(title: "Money", systemImage: "creditcard", tint: DeskDesign.warning)
                StatusPill(title: "Movement", systemImage: "figure.run", tint: DeskDesign.accent)
            }
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.secondaryAccent.opacity(0.05))
    }

    private var offlinePanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Offline Queue", subtitle: "Drafts saved while the backend is unavailable are replayed after the next successful capture.")
            HStack(spacing: 12) {
                MetricCard(
                    title: "Drafts",
                    value: "\(viewModel.offlineDrafts.count)",
                    systemImage: "tray.full",
                    caption: viewModel.offlineDrafts.isEmpty ? "Queue clear" : "Waiting to sync",
                    tint: viewModel.offlineDrafts.isEmpty ? DeskDesign.success : DeskDesign.warning
                )
            }
        }
    }

    private func reconcileModules(after outcome: CaptureOutcome) async {
        var toastModule: ModuleKind?
        if let module = outcome.enabledModule,
           await modules.enableAfterCaptureIfNeeded(module, api: api) {
            toastModule = module
        }
        if !outcome.replayedEnabledModules.isEmpty {
            await modules.refresh(api: api)
            toastModule = toastModule ?? outcome.replayedEnabledModules.first(where: { modules.isEnabled($0) })
        }
        if let toastModule {
            viewModel.showModuleEnabledToast(toastModule)
        }
    }
}

@MainActor
final class CaptureTabViewModel: ObservableObject {
    @Published var message: String?
    @Published var offlineDrafts: [OfflineCaptureDraft] = []

    private let service: CaptureService

    init(api: any APIClientProtocol) {
        self.service = CaptureService(api: api)
        refreshDrafts()
    }

    func refreshDrafts() {
        offlineDrafts = OfflineCaptureStore.load()
    }

    func save(type: CaptureKind, title: String, body: String, dueDate: String?) async throws -> CaptureOutcome {
        let outcome = try await service.save(type: type, title: title, body: body, dueDate: dueDate)
        refreshDrafts()
        message = outcome.message
        DataChangeBus.shared.publish(outcome.change)
        let currentMessage = outcome.message
        Task {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            await MainActor.run {
                if self.message == currentMessage {
                    withAnimation { self.message = nil }
                }
            }
        }
        return outcome
    }

    func showModuleEnabledToast(_ module: ModuleKind) {
        let toast = "\(module.title) added · manage in Settings"
        message = toast
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            await MainActor.run {
                if self.message == toast {
                    withAnimation { self.message = nil }
                }
            }
        }
    }
}
