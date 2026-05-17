import SwiftUI

struct TodayView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @StateObject private var viewModel: TodayViewModel
    @State private var showCapture = false
    @State private var showAskDesk = false
    @State private var showDailyClose = false
    @State private var refreshRequest = 0
    let onOpenSettings: () -> Void
    let onOpenModule: (String) -> Void

    init(api: APIClient, onOpenSettings: @escaping () -> Void = {}, onOpenModule: @escaping (String) -> Void = { _ in }) {
        _viewModel = StateObject(wrappedValue: TodayViewModel(api: api))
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
                        if viewModel.showingCachedData { StaleSnapshotBanner(metadata: viewModel.snapshot.meta, sync: viewModel.sync) }
                        hero
                        attentionSection
                        focusStack
                        nextActionsSection
                        signalsSection
                        contextStrip
                        notesSection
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
            .overlay { if viewModel.isLoading && viewModel.snapshot.recentNotes.isEmpty { LoadingOverlay(label: "Loading workspace") } }
            .refreshable { await viewModel.refresh() }
            .task(id: refreshRequest) { await viewModel.refresh() }
            .onChange(of: dataChangeBus.revision) { _, _ in
                guard dataChangeBus.lastChange?.affectsDashboard ?? true else { return }
                refreshRequest += 1
            }
            .sheet(isPresented: $showCapture) {
                CaptureSheet { kind, title, body, dueDate in
                    try await viewModel.saveCapture(type: kind, title: title, body: body, dueDate: dueDate)
                }
            }
            .sheet(isPresented: $showAskDesk) { AskDeskSheet(viewModel: viewModel) }
            .sheet(isPresented: $showDailyClose) { DailyCloseSheet(snapshot: viewModel.snapshot) }
        }
    }

    private var hero: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 8) {
                    StatusPill(title: "Desk Brief", systemImage: "command", tint: DeskDesign.teal)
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
        .adaptiveGlassCard(cornerRadius: 28, interactive: false, tint: DeskDesign.teal.opacity(0.12))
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
        .adaptiveGlass(cornerRadius: 18, interactive: false, tint: DeskDesign.amber.opacity(0.12))
        .accessibilityElement(children: .combine)
    }

    private var greeting: String {
        if viewModel.snapshot.priority.now.isEmpty && viewModel.snapshot.inbox.pending.isEmpty {
            return "Your desk is calm."
        }
        let count = viewModel.snapshot.priority.now.count + viewModel.snapshot.inbox.pending.count
        return "\(count) things need attention."
    }

    private var focusStack: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Focus Stack", subtitle: "The few actions worth attention now")
            if viewModel.snapshot.priority.now.isEmpty {
                EmptyPanel(title: "No focus tasks", subtitle: "Capture a task or promote one from Desk when it matters.", systemImage: "target")
            } else {
                ForEach(viewModel.snapshot.priority.now.prefix(3)) { task in
                    TaskFocusRow(task: task) {
                        Task { await viewModel.toggle(task: task) }
                    } onDelete: {
                        Task { await viewModel.delete(task: task) }
                    }
                }
                if viewModel.snapshot.priority.now.count > 3 {
                    Text("\(viewModel.snapshot.priority.now.count - 3) more focus items in Desk")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    private var signalsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Signals", subtitle: "Gentle nudges from your operations")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 158), spacing: 12)], spacing: 12) {
                Button { onOpenModule("inbox") } label: {
                    SignalCard(
                        title: "Inbox",
                        message: viewModel.snapshot.signals.inboxPending == 0 ? "Nothing waiting." : "\(viewModel.snapshot.signals.inboxPending) captures need triage.",
                        systemImage: "tray.full",
                        tint: DeskDesign.teal
                    )
                }
                .buttonStyle(.plain)
                Button { onOpenModule("finance") } label: {
                    SignalCard(
                        title: "Spend",
                        message: "\(DisplayFormatters.currency(viewModel.snapshot.signals.spendThisWeek)) this week across \(viewModel.snapshot.signals.expenseCount) expenses.",
                        systemImage: "creditcard",
                        tint: DeskDesign.amber
                    )
                }
                .buttonStyle(.plain)
                Button { onOpenModule("fitness") } label: {
                    SignalCard(
                        title: "Movement",
                        message: "\(viewModel.snapshot.signals.workoutMinutes) minutes logged this week.",
                        systemImage: "figure.run",
                        tint: DeskDesign.mint
                    )
                }
                .buttonStyle(.plain)
                Button { onOpenModule("meals") } label: {
                    SignalCard(
                        title: "Meals",
                        message: "\(viewModel.snapshot.signals.plannedMeals) meals planned in the next week.",
                        systemImage: "fork.knife",
                        tint: DeskDesign.violet
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var contextStrip: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Quick Actions", subtitle: "Fast paths into the daily loop")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 10)], spacing: 10) {
                QuickActionButton(title: "Capture", systemImage: "plus") { showCapture = true }
                QuickActionButton(title: "Ask Desk", systemImage: "sparkles", tint: DeskDesign.violet) { showAskDesk = true }
                QuickActionButton(title: "Close Day", systemImage: "checkmark.seal", tint: DeskDesign.amber) { showDailyClose = true }
            }
        }
    }

    private var notesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "Recent Notes", subtitle: "Ideas and journal entries worth keeping visible")
            if viewModel.snapshot.recentNotes.isEmpty {
                EmptyPanel(title: "No notes yet", subtitle: "Capture a thought and it will appear here.", systemImage: "note.text")
            } else {
                ForEach(viewModel.snapshot.recentNotes.prefix(3)) { note in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(note.title).font(.headline)
                            if note.isPinned { Image(systemName: "pin.fill").foregroundStyle(.tint) }
                            Spacer()
                        }
                        Text(RichTextCodec.plainText(fromHTML: note.content))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .lineLimit(3)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .adaptiveGlassCard(cornerRadius: 18, interactive: false, tint: DeskDesign.violet.opacity(0.08))
                }
            }
        }
    }

    private var attentionSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: "What needs attention?", subtitle: "Overdue, stale, or waiting items surfaced from the whole desk")
            if viewModel.snapshot.attention.isEmpty {
                EmptyPanel(title: "Nothing urgent", subtitle: "The command center will surface overdue tasks, stale loops, inbox captures, money, movement, and meal gaps here.", systemImage: "checkmark.seal")
            } else {
                ForEach(viewModel.snapshot.attention.prefix(4)) { item in
                    Button { onOpenModule(item.module ?? "desk") } label: {
                        DashboardCueRow(
                            title: item.title,
                            detail: item.detail ?? "Open \(item.module ?? "desk")",
                            systemImage: icon(for: item.kind ?? item.module),
                            tint: tint(for: item.severity ?? item.module)
                        )
                    }
                    .buttonStyle(.plain)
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
                    Button { onOpenModule(item.module ?? "desk") } label: {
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
            if viewModel.snapshot.recentChanges.isEmpty {
                EmptyPanel(title: "No recent changes", subtitle: "Saved notes, tasks, logs, meals, and inbox decisions will appear here.", systemImage: "clock.arrow.circlepath")
            } else {
                ForEach(viewModel.snapshot.recentChanges.prefix(5)) { item in
                    Button { onOpenModule(item.module ?? "desk") } label: {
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
        .adaptiveGlassCard(cornerRadius: 18, interactive: false, tint: DeskDesign.amber.opacity(0.12))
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
        .adaptiveGlassCard(cornerRadius: 16, interactive: false, tint: tint.opacity(0.10))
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
            .accessibilityLabel("Delete task")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: 16, interactive: true, tint: task.isCompleted ? DeskDesign.mint.opacity(0.10) : DeskDesign.teal.opacity(0.10))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Task \(task.content)")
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
                    DailyCloseCard(title: "Still open", value: "\(snapshot.priority.now.count + snapshot.priority.later.count)", detail: "Pick tomorrow’s top three from Desk when you are ready.", systemImage: "target")
                    DailyCloseCard(title: "Inbox", value: "\(snapshot.inbox.pending.count)", detail: snapshot.inbox.pending.isEmpty ? "Inbox is clear." : "Process pending captures before they become stale.", systemImage: "tray.full")
                    DailyCloseCard(title: "Rhythm", value: "\(snapshot.signals.workoutMinutes)m", detail: "Spend \(DisplayFormatters.currency(snapshot.signals.spendThisWeek)) · \(snapshot.signals.plannedMeals) meals planned", systemImage: "waveform.path.ecg")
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
        .adaptiveGlassCard(cornerRadius: 18, interactive: false, tint: DeskDesign.teal.opacity(0.10))
    }
}
