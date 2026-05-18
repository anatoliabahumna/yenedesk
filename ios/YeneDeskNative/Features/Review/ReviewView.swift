import SwiftUI

struct ReviewView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @EnvironmentObject private var modules: ModulesState
    @StateObject private var viewModel: ReviewViewModel
    @State private var showWeeklyReview = false
    @State private var refreshRequest = 0

    init(api: APIClient) {
        _viewModel = StateObject(wrappedValue: ReviewViewModel(api: api))
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 22) {
                        if let message = viewModel.errorMessage { ErrorBanner(message: message) }
                        hero
                        summaryGrid
                        reviewSection("Highlights", prompt: "What moved this week?", systemImage: "sparkles", items: viewModel.highlights, empty: "No highlights yet.", tint: DeskDesign.mint)
                        reviewSection("Gaps", prompt: "What needs a decision before the week gets away?", systemImage: "exclamationmark.triangle", items: visibleGaps, empty: "No obvious gaps right now.", tint: DeskDesign.amber)
                        reviewSection("Open Loops", prompt: "What should be finished, dropped, or carried forward?", systemImage: "arrowshape.turn.up.right", items: viewModel.carryoverTasks.map { $0.content }, empty: "Nothing stale to carry forward.", tint: DeskDesign.teal)
                        reviewSection("Completed", prompt: "What moved this week?", systemImage: "checkmark.circle", items: viewModel.completedTasks.map { $0.content }, empty: "No tasks completed this week yet.", tint: DeskDesign.mint)
                        reviewSection("Notes", prompt: "Which notes should become action?", systemImage: "note.text", items: viewModel.recentNotes.map { $0.title }, empty: "No notes updated this week.", tint: DeskDesign.violet)
                        if modules.finance {
                            reviewSection("Money", prompt: "Where did spending concentrate?", systemImage: "creditcard", items: viewModel.transactions.map { "\($0.categoryName) · \(DisplayFormatters.currency($0.amount))" }, empty: "No transactions this week.", tint: DeskDesign.amber)
                        }
                        if modules.fitness {
                            reviewSection("Movement", prompt: "Did you move enough to feel good?", systemImage: "figure.run", items: viewModel.workouts.map { "\($0.type) · \(DateUtilities.formatShort($0.date)) · \($0.durationMinutes)m" }, empty: "No workouts this week.", tint: DeskDesign.teal)
                        }
                        if modules.meal {
                            reviewSection("Meals", prompt: "Which meals are worth repeating?", systemImage: "fork.knife", items: viewModel.mealPlans.map { "\($0.type.title) · \(DateUtilities.formatShort($0.date))" }, empty: "No meal plans this week.", tint: DeskDesign.violet)
                        }
                    }
                    .padding()
                    .safeAreaPadding(.bottom, 24)
                }
            }
            .navigationTitle("Review")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    SyncStatusPill(sync: viewModel.sync)
                    Button { showWeeklyReview = true } label: { Label("Guided Review", systemImage: "wand.and.stars") }
                    Button { refreshRequest += 1 } label: { Label("Refresh", systemImage: "arrow.clockwise") }
                }
            }
            .overlay { if viewModel.isLoading { LoadingOverlay(label: "Preparing review") } }
            .refreshable { await viewModel.refresh(enabledModules: modules.snapshot) }
            .task(id: refreshRequest) { await viewModel.refresh(enabledModules: modules.snapshot) }
            .onChange(of: dataChangeBus.revision) { _, _ in
                guard dataChangeBus.lastChange?.affectsReview(modules: modules.snapshot) ?? true else { return }
                refreshRequest += 1
            }
            .onChange(of: modules.snapshot) { _, _ in
                refreshRequest += 1
            }
            .sheet(isPresented: $showWeeklyReview) { GuidedReviewSheet(viewModel: viewModel, modules: modules.snapshot) }
        }
    }

    private var hero: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Close loops. Keep momentum.")
                .font(.largeTitle.weight(.bold))
            Text("Review turns scattered activity into decisions for the next cycle.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button { showWeeklyReview = true } label: {
                Label("Start Guided Review", systemImage: "checklist.checked")
            }
            .buttonStyle(.borderedProminent)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.secondaryAccent.opacity(0.08))
    }

    private var summaryGrid: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
            MetricCard(title: "Notes", value: "\(viewModel.summary.noteCount)", systemImage: "note.text", tint: DeskDesign.coral)
            MetricCard(title: "Inbox", value: "\(viewModel.summary.inboxPending)", systemImage: "tray.full", tint: DeskDesign.amber)
            MetricCard(title: "Loops", value: "\(viewModel.summary.carryoverCount)", systemImage: "arrowshape.turn.up.right", tint: DeskDesign.teal)
            if modules.finance {
                MetricCard(title: "Spend", value: DisplayFormatters.currency(viewModel.summary.spendThisWeek), systemImage: "creditcard", tint: DeskDesign.amber)
            }
            if modules.fitness {
                MetricCard(title: "Workouts", value: "\(viewModel.summary.workoutCount)", systemImage: "figure.run", tint: DeskDesign.teal)
                MetricCard(title: "Minutes", value: "\(viewModel.summary.workoutMinutes)", systemImage: "timer", tint: DeskDesign.mint)
            }
            if modules.meal {
                MetricCard(title: "Meals", value: "\(viewModel.summary.mealsPlanned)", systemImage: "fork.knife", tint: DeskDesign.violet)
            }
        }
    }

    private var visibleGaps: [String] {
        viewModel.gaps.filter { gap in
            let lower = gap.lowercased()
            if !modules.fitness && lower.contains("movement") { return false }
            if !modules.meal && lower.contains("meal") { return false }
            return true
        }
    }

    private func reviewSection(_ title: String, prompt: String, systemImage: String, items: [String], empty: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: title, subtitle: prompt)
            if items.isEmpty {
                EmptyPanel(title: empty, subtitle: "Review updates will appear as you use the workspace.", systemImage: systemImage)
            } else {
                VStack(spacing: 8) {
                    ForEach(items, id: \.self) { item in
                        Label(item, systemImage: systemImage)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: tint.opacity(0.08))
                    }
                }
            }
        }
    }
}

struct GuidedReviewSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var viewModel: ReviewViewModel
    var modules: ModuleFlags
    @State private var step = 0

    private var steps: [(title: String, question: String, value: String, detail: String, icon: String)] {
        var items = [
            ("Open loops", "What should be dropped or carried forward?", "\(viewModel.carryoverTasks.count)", viewModel.carryoverTasks.prefix(4).map(\.content).joined(separator: "\n").nilIfBlank ?? "No stale loops.", "arrowshape.turn.up.right"),
        ]
        if modules.finance {
            items.append(("Money", "Where did spending concentrate?", DisplayFormatters.currency(viewModel.summary.spendThisWeek), viewModel.transactions.prefix(4).map { "\($0.categoryName) · \(DisplayFormatters.currency($0.amount))" }.joined(separator: "\n").nilIfBlank ?? "No spending logged this week.", "creditcard"))
        }
        if modules.fitness {
            items.append(("Movement", "Did you move enough to feel good?", "\(viewModel.summary.workoutMinutes)m", viewModel.workouts.prefix(4).map { "\($0.type) · \($0.durationMinutes)m" }.joined(separator: "\n").nilIfBlank ?? "No workouts logged this week.", "figure.run"))
        }
        if modules.meal {
            items.append(("Meals", "Which meals are worth repeating?", "\(viewModel.summary.mealsPlanned)", viewModel.mealPlans.prefix(4).map { "\($0.type.title) · \(DateUtilities.formatShort($0.date))" }.joined(separator: "\n").nilIfBlank ?? "No meals planned this week.", "fork.knife"))
        }
        items.append(
            ("Next cycle", "Choose what tomorrow should feel like.", "Ready", "Use Today to pick the next focus stack, then close this review.", "sparkles")
        )
        return items
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 18) {
                ProgressView(value: Double(step + 1), total: Double(steps.count))
                let current = steps[step]
                Label(current.title, systemImage: current.icon)
                    .font(.title2.weight(.semibold))
                Text(current.question)
                    .font(.headline)
                Text(current.value)
                    .font(.largeTitle.weight(.bold).monospacedDigit())
                Text(current.detail)
                    .font(.body)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
                HStack {
                    Button("Back") { step = max(0, step - 1) }
                        .disabled(step == 0)
                    Spacer()
                    Button(step == steps.count - 1 ? "Complete Review" : "Next") {
                        if step == steps.count - 1 { dismiss() } else { step += 1 }
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
            .padding()
            .navigationTitle("Guided Review")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
    }
}
