import SwiftUI

struct TodayView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @EnvironmentObject private var modules: ModulesState
    @StateObject private var viewModel: TodayViewModel
    @StateObject private var inboxViewModel: InboxViewModel
    @State private var showCapture = false
    @State private var showAskDesk = false
    @State private var showDailyClose = false
    @State private var editingIngestion: Ingestion?
    @State private var refreshRequest = 0
    let onOpenSettings: () -> Void
    let onOpenModule: (String) -> Void
    private let api: APIClient

    init(api: APIClient, onOpenSettings: @escaping () -> Void = {}, onOpenModule: @escaping (String) -> Void = { _ in }) {
        self.api = api
        _viewModel = StateObject(wrappedValue: TodayViewModel(api: api))
        _inboxViewModel = StateObject(wrappedValue: InboxViewModel(api: api))
        self.onOpenSettings = onOpenSettings
        self.onOpenModule = onOpenModule
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 22) {
                        if let message = viewModel.errorMessage { ErrorBanner(message: message) }
                        if let message = viewModel.lastCaptureMessage {
                            StatusPill(title: message, systemImage: "checkmark.circle.fill", tint: DeskDesign.success)
                        }
                        if viewModel.showingCachedData { StaleSnapshotBanner(metadata: viewModel.snapshot.meta, sync: viewModel.sync) }
                        hero
                        attentionSection
                        focusStack
                        nextActionsSection
                        contextStrip
                        recentChangesSection
                        laterSection
                    }
                    .padding()
                    .safeAreaPadding(.bottom, 24)
                }
            }
            .navigationTitle("Today")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    SyncStatusPill(sync: viewModel.sync)
                    Button { refreshRequest += 1 } label: { Label("Refresh", systemImage: "arrow.clockwise") }
                    Button { showAskDesk = true } label: { Label("Ask Desk", systemImage: "sparkles") }
                    Button(action: onOpenSettings) { Label("Settings", systemImage: "gearshape") }
                }
            }
            .overlay { if viewModel.isLoading && isCold { LoadingOverlay(label: "Loading workspace") } }
            .refreshable { await refresh() }
            .task(id: refreshRequest) { await refresh() }
            .onChange(of: dataChangeBus.revision) { _, _ in
                guard dataChangeBus.lastChange?.affectsDashboard(modules: modules.snapshot) ?? true else { return }
                refreshRequest += 1
            }
            .sheet(isPresented: $showCapture) {
                CaptureSheet { kind, title, body, dueDate in
                    let outcome = try await viewModel.saveCapture(type: kind, title: title, body: body, dueDate: dueDate)
                    await reconcileModules(after: outcome)
                }
            }
            .sheet(isPresented: $showAskDesk) { DeskChatView(api: api) }
            .sheet(isPresented: $showDailyClose) { DailyCloseSheet(snapshot: viewModel.snapshot) }
            .sheet(item: $editingIngestion) { ingestion in
                DraftActionsEditor(ingestion: ingestion, viewModel: inboxViewModel)
            }
        }
    }

    private var hero: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 8) {
                    StatusPill(title: "Today", systemImage: "command", tint: DeskDesign.accent)
                    Text(greeting)
                        .font(.largeTitle.weight(.bold))
                        .minimumScaleFactor(0.7)
                    Text(Date.now.formatted(.dateTime.weekday(.wide).month(.wide).day()))
                        .font(.headline)
                        .foregroundStyle(.secondary)
                    Text(viewModel.snapshot.context.quote.text)
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if !viewModel.snapshot.context.quote.author.isEmpty {
                        Text("— \(viewModel.snapshot.context.quote.author)")
                            .font(.caption)
                            .foregroundStyle(.tertiary)
                    }
                }
                Spacer(minLength: 16)
                weatherBadge
            }

            HStack(spacing: 10) {
                Button { showCapture = true } label: { Label("Capture", systemImage: "plus.circle.fill") }
                    .buttonStyle(.borderedProminent)
                Button { showDailyClose = true } label: { Label("Daily Close", systemImage: "checkmark.seal") }
                    .buttonStyle(.bordered)
            }
            .controlSize(.regular)
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.08))
    }

    private var weatherBadge: some View {
        VStack(alignment: .trailing, spacing: 4) {
            Text(viewModel.snapshot.context.weather.temp)
                .font(.title2.weight(.bold).monospacedDigit())
            Text(viewModel.snapshot.context.weather.condition)
                .font(.caption)
                .foregroundStyle(.secondary)
            if !viewModel.snapshot.context.weather.location.isEmpty {
                Text(viewModel.snapshot.context.weather.location)
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
                    .lineLimit(1)
            }
        }
        .padding(12)
            .adaptiveGlass(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.warning.opacity(0.06))
        .accessibilityElement(children: .combine)
    }

    private var greeting: String {
        let attentionCount = viewModel.snapshot.attention.count + viewModel.snapshot.inbox.pending.count
        if attentionCount > 0 {
            return "\(attentionCount) things need attention."
        }
        let focusCount = viewModel.snapshot.priority.now.count
        if focusCount > 0 {
            return focusCount == 1 ? "1 focus task queued." : "\(focusCount) focus tasks queued."
        }
        return "Your desk is calm."
    }

    private var focusStack: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Focus Stack", subtitle: "The few actions worth attention now")
            if viewModel.snapshot.priority.now.isEmpty {
                EmptyPanel(title: "No focus tasks", subtitle: "Capture a task or mark one as focus when it matters.", systemImage: "target")
            } else {
                ForEach(viewModel.snapshot.priority.now.prefix(3)) { task in
                    TaskFocusRow(task: task) {
                        Task { await viewModel.toggle(task: task) }
                    } onDelete: {
                        Task { await viewModel.delete(task: task) }
                    }
                }
                if viewModel.snapshot.priority.now.count > 3 {
                    Text("\(viewModel.snapshot.priority.now.count - 3) more focus items")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    private var contextStrip: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Quick Actions", subtitle: "Fast paths into the daily loop")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                QuickActionButton(title: "Capture", systemImage: "plus") { showCapture = true }
                QuickActionButton(title: "Ask", systemImage: "sparkles", tint: DeskDesign.secondaryAccent) { showAskDesk = true }
                QuickActionButton(title: "Close Day", systemImage: "checkmark.seal", tint: DeskDesign.warning) { showDailyClose = true }
            }
            if capturedToday {
                Label("Captured something today", systemImage: "checkmark.circle.fill")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(DeskDesign.success)
            }
        }
    }

    private var attentionSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "What needs attention?", subtitle: "Overdue, stale, or waiting items surfaced from the whole desk")
            if viewModel.snapshot.attention.isEmpty && viewModel.snapshot.inbox.pending.isEmpty {
                EmptyPanel(title: "Nothing urgent", subtitle: "Overdue tasks, stale loops, and inbox captures will appear here.", systemImage: "checkmark.seal")
            } else {
                pendingCapturesPreview
                ForEach(viewModel.snapshot.attention.prefix(4)) { item in
                    Button { onOpenModule(item.module ?? "today") } label: {
                        DashboardCueRow(
                            title: item.title,
                            detail: item.detail ?? "Open \(item.module ?? "today")",
                            systemImage: icon(for: item.kind ?? item.module),
                            tint: tint(for: item.severity ?? item.module)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    @ViewBuilder
    private var pendingCapturesPreview: some View {
        if !viewModel.snapshot.inbox.pending.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("Pending Captures")
                    .font(.subheadline.weight(.semibold))
                ForEach(viewModel.snapshot.inbox.pending.prefix(3)) { ingestion in
                    IngestionRow(ingestion: ingestion, isPending: true) {
                        confirm(ingestion)
                    } onCancel: {
                        cancel(ingestion)
                    } onEdit: {
                        editingIngestion = ingestion
                    }
                }
            }
        }
    }

    private var nextActionsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Next Best Actions", subtitle: "Small decisions that move today forward")
            if viewModel.snapshot.nextActions.isEmpty {
                EmptyPanel(title: "No recommended action", subtitle: "Add a focus task or inbox capture and YeneDesk will suggest a next move.", systemImage: "sparkles")
            } else {
                ForEach(viewModel.snapshot.nextActions.prefix(4)) { item in
                    Button { onOpenModule(item.module ?? "today") } label: {
                        DashboardCueRow(
                            title: item.title,
                            detail: item.detail ?? "Tap into \(item.module ?? "the module")",
                            systemImage: icon(for: item.kind ?? item.module),
                            tint: tint(for: item.module)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var recentChangesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Recently Changed", subtitle: "A lightweight memory of what moved")
            if visibleRecentChanges.isEmpty {
                EmptyPanel(title: "No recent changes", subtitle: "Tasks, reminders, and inbox decisions will appear here.", systemImage: "clock.arrow.circlepath")
            } else {
                ForEach(visibleRecentChanges.prefix(5)) { item in
                    Button { onOpenModule(item.module ?? "today") } label: {
                        DashboardCueRow(
                            title: item.title,
                            detail: [item.detail?.nilIfBlank, item.changedAt.map { DateUtilities.formatDateTime($0) }].compactMap { $0 }.joined(separator: " · "),
                            systemImage: icon(for: item.kind ?? item.module),
                            tint: tint(for: item.module)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func icon(for value: String?) -> String {
        switch value {
        case "task", "tasks": return "checkmark.circle"
        case "inbox": return "tray.full"
        case "finance": return "creditcard"
        case "fitness": return "figure.run"
        case "meal", "meals": return "fork.knife"
        case "note", "notes": return "note.text"
        default: return "sparkles"
        }
    }

    private func tint(for value: String?) -> Color {
        switch value {
        case "urgent": return DeskDesign.coral
        case "attention", "inbox", "finance": return DeskDesign.amber
        case "stale": return DeskDesign.violet
        case "fitness", "tasks", "task": return DeskDesign.teal
        case "meal", "meals", "note", "notes": return DeskDesign.mint
        default: return DeskDesign.teal
        }
    }

    private var laterSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Later", subtitle: "Visible, but not urgent")
            if viewModel.snapshot.priority.later.isEmpty {
                EmptyPanel(title: "No deferred tasks", subtitle: "Lower-pressure items will appear here.", systemImage: "clock")
            } else {
                ForEach(viewModel.snapshot.priority.later.prefix(5)) { task in
                    TaskFocusRow(task: task) {
                        Task { await viewModel.toggle(task: task) }
                    } onDelete: {
                        Task { await viewModel.delete(task: task) }
                    }
                }
            }
        }
    }

    private var isCold: Bool {
        viewModel.snapshot.priority.now.isEmpty &&
            viewModel.snapshot.priority.later.isEmpty &&
            viewModel.snapshot.inbox.pending.isEmpty &&
            viewModel.snapshot.recentChanges.isEmpty
    }

    private var visibleRecentChanges: [RecentChangeItem] {
        viewModel.snapshot.recentChanges.filter { item in
            switch item.module ?? item.kind {
            case "note", "notes", "finance", "fitness", "meal", "meals":
                return false
            default:
                return true
            }
        }
    }

    private var capturedToday: Bool {
        viewModel.snapshot.recentChanges.contains { item in
            guard let changedAt = item.changedAt else { return false }
            return String(changedAt.prefix(10)) == DateUtilities.localDateString()
        }
    }

    private func confirm(_ ingestion: Ingestion) {
        Task {
            do {
                let confirmed = try await inboxViewModel.confirmAndReturn(ingestion)
                for module in confirmed.enabledModules {
                    await reconcileEnabledModule(module)
                }
                refreshRequest += 1
            } catch {
                viewModel.errorMessage = error.localizedDescription
            }
        }
    }

    private func cancel(_ ingestion: Ingestion) {
        Task {
            do {
                try await inboxViewModel.cancel(ingestion)
                refreshRequest += 1
            } catch {
                viewModel.errorMessage = error.localizedDescription
            }
        }
    }

    private func refresh() async {
        await viewModel.refresh()
        let replayedModules = viewModel.consumeReplayedEnabledModules()
        guard !replayedModules.isEmpty else { return }
        await modules.refresh(api: viewModel.apiClient)
        if let module = replayedModules.first(where: { modules.isEnabled($0) }) {
            viewModel.showModuleEnabledToast(module)
        }
    }

    private func reconcileModules(after outcome: CaptureOutcome) async {
        var toastModule: ModuleKind?
        if let module = outcome.enabledModule,
           await modules.enableAfterCaptureIfNeeded(module, api: viewModel.apiClient) {
            toastModule = module
        }
        if !outcome.replayedEnabledModules.isEmpty {
            await modules.refresh(api: viewModel.apiClient)
            toastModule = toastModule ?? outcome.replayedEnabledModules.first(where: { modules.isEnabled($0) })
        }
        if let toastModule {
            viewModel.showModuleEnabledToast(toastModule)
        }
    }

    private func reconcileEnabledModule(_ module: ModuleKind) async {
        if await modules.enableAfterCaptureIfNeeded(module, api: viewModel.apiClient) {
            viewModel.showModuleEnabledToast(module)
        }
    }
}

struct StaleSnapshotBanner: View {
    var metadata: SnapshotMeta?
    var sync: SyncSnapshot

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "wifi.slash")
                .foregroundStyle(DeskDesign.amber)
                .imageScale(.large)
            VStack(alignment: .leading, spacing: 4) {
                Text("Showing cached snapshot")
                    .font(.headline)
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer()
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.warning.opacity(0.08))
        .accessibilityElement(children: .combine)
    }

    private var detail: String {
        if let cachedAt = sync.sections.first(where: { $0.status == .cached })?.updatedAt {
            return "Last local copy saved \(cachedAt.formatted(.dateTime.month(.abbreviated).day().hour().minute())). Mutating actions need the backend online."
        }
        if let last = metadata?.lastUpdatedAt ?? metadata?.generatedAt {
            return "Last backend timestamp: \(DateUtilities.formatDateTime(last)). Mutating actions need the backend online."
        }
        return "This data may be stale. Pull to retry the local backend."
    }
}

struct DashboardCueRow: View {
    var title: String
    var detail: String
    var systemImage: String
    var tint: Color

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: systemImage)
                .font(.headline)
                .foregroundStyle(tint)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 5) {
                Text(title)
                    .font(.body.weight(.semibold))
                    .lineLimit(2)
                if !detail.isEmpty {
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(3)
                }
            }
            Spacer()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: tint.opacity(0.08))
        .accessibilityElement(children: .combine)
    }
}

struct TaskFocusRow: View {
    let task: TaskItem
    var onToggle: () -> Void
    var onDelete: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Button(action: onToggle) {
                Image(systemName: task.isCompleted ? "checkmark.circle.fill" : "circle")
                    .imageScale(.large)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(task.isCompleted ? "Reopen task \(task.content)" : "Complete task \(task.content)")
            VStack(alignment: .leading, spacing: 5) {
                Text(task.content)
                    .font(.body.weight(.medium))
                    .foregroundStyle(.primary)
                Text(taskMeta)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Button(role: .destructive, action: onDelete) {
                Image(systemName: "trash")
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Delete task \(task.content)")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: true, tint: task.isCompleted ? DeskDesign.success.opacity(0.08) : DeskDesign.accent.opacity(0.08))
    }

    private var taskMeta: String {
        task.type.title + (task.dueDate.map { " · \(DateUtilities.formatRelative($0))" } ?? "")
    }
}

struct DailyCloseSheet: View {
    @Environment(\.dismiss) private var dismiss
    var snapshot: TodayViewModel.Snapshot

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Close the day")
                        .font(.largeTitle.weight(.bold))
                    Text("Review the few things that keep tomorrow clean.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    DailyCloseCard(title: "Completed", value: "\(snapshot.priority.done.count)", detail: snapshot.priority.done.isEmpty ? "No completed tasks in the latest snapshot." : snapshot.priority.done.map(\.content).joined(separator: "\n"), systemImage: "checkmark.circle")
                    DailyCloseCard(title: "Still open", value: "\(snapshot.priority.now.count + snapshot.priority.later.count)", detail: "Pick tomorrow's top three when you are ready.", systemImage: "target")
                    DailyCloseCard(title: "Inbox", value: "\(snapshot.inbox.pending.count)", detail: snapshot.inbox.pending.isEmpty ? "Inbox is clear." : "Process pending captures before they become stale.", systemImage: "tray.full")
                    DailyCloseCard(title: "Recent movement", value: "\(snapshot.recentChanges.count)", detail: "Use these changes to decide what should carry into tomorrow.", systemImage: "clock.arrow.circlepath")
                }
                .padding()
            }
            .navigationTitle("Daily Close")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}

struct DailyCloseCard: View {
    var title: String
    var value: String
    var detail: String
    var systemImage: String

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: systemImage)
                .font(.title3)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(title).font(.headline)
                    Spacer()
                    Text(value).font(.headline.monospacedDigit())
                }
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.08))
    }
}
