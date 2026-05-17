import SwiftUI

struct MainTabView: View {
    enum Tab: String {
        case today
        case desk
        case capture
        case track
        case review
    }

    let api: APIClient
    #if DEBUG
    @AppStorage("visualTestTab") private var selectedRaw = Tab.today.rawValue
    #else
    @State private var selectedRaw = Tab.today.rawValue
    #endif
    @State private var showSettings = false

    private var selectedTab: Binding<Tab> {
        Binding(
            get: { Tab(rawValue: selectedRaw) ?? .today },
            set: { selectedRaw = $0.rawValue }
        )
    }

    var body: some View {
        TabView(selection: selectedTab) {
            TodayView(api: api, onOpenSettings: { showSettings = true }, onOpenModule: openModule)
                .tabItem { Label("Today", systemImage: "sparkles") }
                .tag(Tab.today)
            DeskView(api: api)
                .tabItem { Label("Desk", systemImage: "tray.and.arrow.down.fill") }
                .tag(Tab.desk)
            CaptureTabView(api: api)
                .tabItem { Label("Capture", systemImage: "plus.circle.fill") }
                .tag(Tab.capture)
            TrackView(api: api)
                .tabItem { Label("Track", systemImage: "chart.bar.xaxis") }
                .tag(Tab.track)
            ReviewView(api: api)
                .tabItem { Label("Review", systemImage: "checklist") }
                .tag(Tab.review)
        }
        .tint(DeskDesign.teal)
        .sheet(isPresented: $showSettings) {
            SettingsView(api: api)
        }
    }

    private func openModule(_ module: String) {
        switch module.lowercased() {
        case "tasks", "task", "inbox", "notes", "note", "desk":
            selectedRaw = Tab.desk.rawValue
        case "finance", "money", "fitness", "workouts", "workout", "meals", "meal":
            selectedRaw = Tab.track.rawValue
        case "review", "open-loops", "loops":
            selectedRaw = Tab.review.rawValue
        case "capture":
            selectedRaw = Tab.capture.rawValue
        default:
            selectedRaw = Tab.desk.rawValue
        }
    }
}

struct CaptureTabView: View {
    @StateObject private var viewModel: CaptureTabViewModel
    @State private var showCapture = false

    init(api: APIClient) {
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
                            StatusPill(title: message, systemImage: "checkmark.circle.fill", tint: DeskDesign.mint)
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
                    try await viewModel.save(type: kind, title: title, body: body, dueDate: dueDate)
                }
            }
            .task { viewModel.refreshDrafts() }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 14) {
            StatusPill(title: "Universal Inbox", systemImage: "command", tint: DeskDesign.teal)
            Text("Capture anything")
                .font(.largeTitle.weight(.bold))
                .fixedSize(horizontal: false, vertical: true)
            Text("Notes, journal entries, reminders, focus tasks, money, movement, and meals all start from the same fast form.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: 28, interactive: false, tint: DeskDesign.teal.opacity(0.12))
    }

    private var intentGrid: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Fast Defaults", subtitle: "Pick a mode only when it makes the capture clearer.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 132), spacing: 10)], spacing: 10) {
                StatusPill(title: "Smart", systemImage: "sparkles", tint: DeskDesign.teal)
                StatusPill(title: "Focus", systemImage: "target", tint: DeskDesign.mint)
                StatusPill(title: "Reminder", systemImage: "bell", tint: DeskDesign.amber)
                StatusPill(title: "Journal", systemImage: "book.closed", tint: DeskDesign.violet)
                StatusPill(title: "Money", systemImage: "creditcard", tint: DeskDesign.coral)
                StatusPill(title: "Movement", systemImage: "figure.run", tint: DeskDesign.teal)
            }
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.violet.opacity(0.08))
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
                    tint: viewModel.offlineDrafts.isEmpty ? DeskDesign.mint : DeskDesign.amber
                )
            }
        }
    }
}

@MainActor
final class CaptureTabViewModel: ObservableObject {
    @Published var message: String?
    @Published var offlineDrafts: [OfflineCaptureDraft] = []

    private let service: CaptureService

    init(api: APIClient) {
        self.service = CaptureService(api: api)
        refreshDrafts()
    }

    func refreshDrafts() {
        offlineDrafts = OfflineCaptureStore.load()
    }

    func save(type: CaptureKind, title: String, body: String, dueDate: String?) async throws {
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
    }
}
