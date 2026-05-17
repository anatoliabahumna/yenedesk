import Combine
import SwiftUI

struct TrackView: View {
    enum Tab: String, CaseIterable, Identifiable {
        case money, fitness, meals
        var id: String { rawValue }
        var title: String { self == .fitness ? "Movement" : rawValue.capitalized }
    }
    @State private var tab: Tab = .money
    let api: APIClient

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                VStack(spacing: 0) {
                    Picker("Log type", selection: $tab) {
                        ForEach(Tab.allCases) { Text($0.title).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .padding()
                    .adaptiveGlass(cornerRadius: DeskDesign.compactCornerRadius, interactive: false, tint: DeskDesign.teal.opacity(0.08))
                    .padding(.horizontal)

                    switch tab {
                    case .money: MoneyLogView(api: api)
                    case .fitness: FitnessLogView(api: api)
                    case .meals: MealsLogView(api: api)
                    }
                }
            }
            .navigationTitle("Track")
            .tint(DeskDesign.teal)
        }
    }
}

struct LogsView: View {
    let api: APIClient
    var body: some View { TrackView(api: api) }
}

// MARK: - Money

struct MoneyLogView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @StateObject private var viewModel: FinanceViewModel
    @State private var showCategory = false
    @State private var showTransaction = false
    @State private var editingCategory: FinanceCategory?
    @State private var editingTransaction: FinanceTransaction?
    @State private var errorMessage: String?
    @State private var refreshRequest = 0

    init(api: APIClient) { _viewModel = StateObject(wrappedValue: FinanceViewModel(api: api)) }

    var body: some View {
        List {
            if let message = viewModel.errorMessage ?? errorMessage { Section { ErrorBanner(message: message) } }
            Section("Overview") {
                HStack {
                    MetricCard(title: "Income", value: DisplayFormatters.currency(viewModel.incomeTotal), systemImage: "arrow.down.circle")
                    MetricCard(title: "Expenses", value: DisplayFormatters.currency(viewModel.expenseTotal), systemImage: "arrow.up.circle")
                }
            }
            Section {
                Button { editingTransaction = nil; showTransaction = true } label: { Label("New Transaction", systemImage: "plus") }
                Button { editingCategory = nil; showCategory = true } label: { Label("New Category", systemImage: "folder.badge.plus") }
            }
            Section("Transactions") {
                if viewModel.transactions.isEmpty { Text("No transactions yet.").foregroundStyle(.secondary) }
                ForEach(viewModel.transactions) { txn in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(txn.categoryName).font(.headline)
                            Spacer()
                            Text(DisplayFormatters.currency(txn.amount)).font(.headline)
                        }
                        Text("\(txn.categoryKind.title) · \(DateUtilities.formatShort(txn.date))")
                            .font(.caption).foregroundStyle(.secondary)
                        if !txn.note.isEmpty { Text(txn.note).font(.caption).foregroundStyle(.secondary) }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture { editingTransaction = txn; showTransaction = true }
                    .swipeActions { Button("Delete", role: .destructive) { Task { await perform { try await viewModel.deleteTransaction(txn) } } } }
                }
            }
            Section("Categories") {
                if viewModel.categories.isEmpty { Text("Create a category before logging transactions.").foregroundStyle(.secondary) }
                ForEach(viewModel.categories) { category in
                    HStack { Text(category.name); Spacer(); Text(category.kind.title).foregroundStyle(.secondary) }
                        .contentShape(Rectangle())
                        .onTapGesture { editingCategory = category; showCategory = true }
                        .swipeActions { Button("Delete", role: .destructive) { Task { await perform { try await viewModel.deleteCategory(category) } } } }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(Color.clear)
        .overlay { if viewModel.isLoading { LoadingOverlay(label: "Loading money logs") } }
        .refreshable { await viewModel.refresh() }
        .task(id: refreshRequest) { await viewModel.refresh() }
        .onChange(of: dataChangeBus.revision) { _, _ in
            guard let change = dataChangeBus.lastChange, change == .finance || change == .workspace else { return }
            refreshRequest += 1
        }
        .sheet(isPresented: $showCategory) {
            CategoryEditor(category: editingCategory) { id, name, kind in try await viewModel.saveCategory(id: id, name: name, kind: kind) }
        }
        .sheet(isPresented: $showTransaction) {
            TransactionEditor(transaction: editingTransaction, categories: viewModel.categories) { id, categoryId, amount, date, note in
                try await viewModel.saveTransaction(id: id, categoryId: categoryId, amount: amount, date: date, note: note)
            }
        }
    }

    private func perform(_ action: () async throws -> Void) async {
        do { try await action(); errorMessage = nil } catch { errorMessage = error.localizedDescription }
    }
}

struct CategoryEditor: View {
    @Environment(\.dismiss) private var dismiss
    let category: FinanceCategory?
    var onSave: (Int?, String, FinanceKind) async throws -> Void
    @State private var name: String
    @State private var kind: FinanceKind
    @State private var errorMessage: String?

    init(category: FinanceCategory?, onSave: @escaping (Int?, String, FinanceKind) async throws -> Void) {
        self.category = category; self.onSave = onSave
        _name = State(initialValue: category?.name ?? "")
        _kind = State(initialValue: category?.kind ?? .expense)
    }

    var body: some View {
        NavigationStack { Form {
            TextField("Name", text: $name)
            Picker("Kind", selection: $kind) { ForEach(FinanceKind.allCases) { Text($0.title).tag($0) } }
            if let errorMessage { ErrorBanner(message: errorMessage) }
        }.navigationTitle(category == nil ? "New Category" : "Edit Category")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } } } }
        }
    }
    private func save() async { do { try await onSave(category?.id, name, kind); dismiss() } catch { errorMessage = error.localizedDescription } }
}

struct TransactionEditor: View {
    @Environment(\.dismiss) private var dismiss
    let transaction: FinanceTransaction?
    let categories: [FinanceCategory]
    var onSave: (Int?, Int?, Double, String, String) async throws -> Void
    @State private var categoryId: Int?
    @State private var amount = ""
    @State private var date = Date()
    @State private var note = ""
    @State private var errorMessage: String?

    init(transaction: FinanceTransaction?, categories: [FinanceCategory], onSave: @escaping (Int?, Int?, Double, String, String) async throws -> Void) {
        self.transaction = transaction; self.categories = categories; self.onSave = onSave
        _categoryId = State(initialValue: transaction?.categoryId ?? categories.first?.id)
        _amount = State(initialValue: transaction.map { String($0.amount) } ?? "")
        _date = State(initialValue: DateUtilities.parseDateLike(transaction?.date) ?? Date())
        _note = State(initialValue: transaction?.note ?? "")
    }

    var body: some View {
        NavigationStack { Form {
            Picker("Category", selection: $categoryId) { ForEach(categories) { Text("\($0.name) · \($0.kind.title)").tag(Optional($0.id)) } }
            TextField("Amount", text: $amount).keyboardType(.decimalPad)
            DatePicker("Date", selection: $date, displayedComponents: .date)
            TextField("Note", text: $note, axis: .vertical)
            if let errorMessage { ErrorBanner(message: errorMessage) }
        }.navigationTitle(transaction == nil ? "New Transaction" : "Edit Transaction")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } } } }
        }
    }
    private func save() async { do { try await onSave(transaction?.id, categoryId, Double(amount) ?? 0, DateUtilities.localDateString(date), note); dismiss() } catch { errorMessage = error.localizedDescription } }
}

// MARK: - Fitness

struct FitnessLogView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @StateObject private var viewModel: FitnessViewModel
    @State private var editingWorkout: Workout?
    @State private var showEditor = false
    @State private var errorMessage: String?
    @State private var refreshRequest = 0
    init(api: APIClient) { _viewModel = StateObject(wrappedValue: FitnessViewModel(api: api)) }

    var body: some View {
        List {
            if let message = viewModel.errorMessage ?? errorMessage { Section { ErrorBanner(message: message) } }
            Section("This week") {
                HStack {
                    MetricCard(title: "Sessions", value: "\(viewModel.thisWeek.count)", systemImage: "figure.run")
                    MetricCard(title: "Minutes", value: "\(viewModel.weeklyMinutes)", systemImage: "timer")
                }
                Button { editingWorkout = nil; showEditor = true } label: { Label("Log Activity", systemImage: "plus") }
            }
            Section("Workouts") {
                if viewModel.workouts.isEmpty { Text("No activities yet.").foregroundStyle(.secondary) }
                ForEach(viewModel.workouts) { workout in
                    VStack(alignment: .leading) {
                        Text(workout.type).font(.headline)
                        Text("\(DateUtilities.formatShort(workout.date)) · \(workout.durationMinutes)m · \(workout.steps) steps").font(.caption).foregroundStyle(.secondary)
                        if !workout.note.isEmpty { Text(workout.note).font(.caption).foregroundStyle(.secondary) }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture { editingWorkout = workout; showEditor = true }
                    .swipeActions { Button("Delete", role: .destructive) { Task { await perform { try await viewModel.delete(workout) } } } }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(Color.clear)
        .overlay { if viewModel.isLoading { LoadingOverlay(label: "Loading fitness logs") } }
        .refreshable { await viewModel.refresh() }
        .task(id: refreshRequest) { await viewModel.refresh() }
        .onChange(of: dataChangeBus.revision) { _, _ in
            guard let change = dataChangeBus.lastChange, change == .fitness || change == .workspace else { return }
            refreshRequest += 1
        }
        .sheet(isPresented: $showEditor) { WorkoutEditor(workout: editingWorkout) { id, date, type, duration, calories, steps, note in try await viewModel.save(id: id, date: date, type: type, duration: duration, calories: calories, steps: steps, note: note) } }
    }
    private func perform(_ action: () async throws -> Void) async { do { try await action(); errorMessage = nil } catch { errorMessage = error.localizedDescription } }
}

struct WorkoutEditor: View {
    @Environment(\.dismiss) private var dismiss
    let workout: Workout?
    var onSave: (Int?, String, String, Int, Int, Int, String) async throws -> Void
    @State private var date: Date
    @State private var type: String
    @State private var duration: String
    @State private var calories: String
    @State private var steps: String
    @State private var note: String
    @State private var errorMessage: String?
    let types = ["Gym", "Running", "Cycling", "Walking", "Yoga", "Sports", "Other"]

    init(workout: Workout?, onSave: @escaping (Int?, String, String, Int, Int, Int, String) async throws -> Void) {
        self.workout = workout; self.onSave = onSave
        _date = State(initialValue: DateUtilities.parseDateLike(workout?.date) ?? Date())
        _type = State(initialValue: workout?.type ?? "Gym")
        _duration = State(initialValue: workout.map { String($0.durationMinutes) } ?? "")
        _calories = State(initialValue: workout.map { String($0.caloriesBurned) } ?? "")
        _steps = State(initialValue: workout.map { String($0.steps) } ?? "")
        _note = State(initialValue: workout?.note ?? "")
    }

    var body: some View { NavigationStack { Form {
        DatePicker("Date", selection: $date, displayedComponents: .date)
        Picker("Type", selection: $type) { ForEach(types, id: \.self) { Text($0) } }
        TextField("Minutes", text: $duration).keyboardType(.numberPad)
        TextField("Calories", text: $calories).keyboardType(.numberPad)
        TextField("Steps", text: $steps).keyboardType(.numberPad)
        TextField("Note", text: $note, axis: .vertical)
        if let errorMessage { ErrorBanner(message: errorMessage) }
    }.navigationTitle(workout == nil ? "Log Activity" : "Edit Activity")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } } } }
    } }
    private func save() async { do { try await onSave(workout?.id, DateUtilities.localDateString(date), type, Int(duration) ?? 0, Int(calories) ?? 0, Int(steps) ?? 0, note); dismiss() } catch { errorMessage = error.localizedDescription } }
}

// MARK: - Meals

struct MealsLogView: View {
    enum ViewMode: String, CaseIterable, Identifiable { case plans, recipes; var id: String { rawValue }; var title: String { rawValue.capitalized } }
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @StateObject private var viewModel: MealsViewModel
    @State private var mode: ViewMode = .plans
    @State private var showPlan = false
    @State private var showRecipe = false
    @State private var editingPlan: MealPlan?
    @State private var editingRecipe: Recipe?
    @State private var errorMessage: String?
    @State private var refreshRequest = 0
    init(api: APIClient) { _viewModel = StateObject(wrappedValue: MealsViewModel(api: api)) }

    var body: some View {
        List {
            if let message = viewModel.errorMessage ?? errorMessage { Section { ErrorBanner(message: message) } }
            Section { Picker("View", selection: $mode) { ForEach(ViewMode.allCases) { Text($0.title).tag($0) } }.pickerStyle(.segmented) }
            if mode == .plans { planSection } else { recipeSection }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(Color.clear)
        .overlay { if viewModel.isLoading { LoadingOverlay(label: "Loading meal logs") } }
        .refreshable { await viewModel.refresh() }
        .task(id: refreshRequest) { await viewModel.refresh() }
        .onChange(of: dataChangeBus.revision) { _, _ in
            guard let change = dataChangeBus.lastChange, change == .meals || change == .workspace else { return }
            refreshRequest += 1
        }
        .sheet(isPresented: $showPlan) { MealPlanEditor(plan: editingPlan, recipes: viewModel.recipes) { id, date, type, recipeId, note in try await viewModel.savePlan(id: id, date: date, type: type, recipeId: recipeId, note: note) } }
        .sheet(isPresented: $showRecipe) { RecipeEditor(recipe: editingRecipe) { id, title, ingredients, steps in try await viewModel.saveRecipe(id: id, title: title, ingredients: ingredients, steps: steps) } }
    }

    private var planSection: some View {
        Section("Meal Plans") {
            Button { editingPlan = nil; showPlan = true } label: { Label("Plan Meal", systemImage: "plus") }
            if viewModel.plans.isEmpty { Text("No meal plans yet.").foregroundStyle(.secondary) }
            ForEach(viewModel.plans) { plan in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Text("\(plan.type.title) · \(DateUtilities.formatShort(plan.date))")
                            .font(.headline)
                        if plan.recipeTitle?.nilIfBlank != nil {
                            StatusPill(title: "Recipe", systemImage: "book.closed", tint: DeskDesign.violet)
                        }
                    }
                    Text(plan.displayTitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    if let note = plan.note.nilIfBlank, note != plan.displayTitle {
                        Text(note)
                            .font(.caption2)
                            .foregroundStyle(.tertiary)
                    }
                }
                .contentShape(Rectangle()).onTapGesture { editingPlan = plan; showPlan = true }
                .swipeActions { Button("Delete", role: .destructive) { Task { await perform { try await viewModel.deletePlan(plan) } } } }
            }
        }
    }

    private var recipeSection: some View {
        Section("Recipes") {
            Button { editingRecipe = nil; showRecipe = true } label: { Label("New Recipe", systemImage: "plus") }
            if viewModel.recipes.isEmpty { Text("No recipes yet.").foregroundStyle(.secondary) }
            ForEach(viewModel.recipes) { recipe in
                VStack(alignment: .leading) {
                    Text(recipe.title).font(.headline)
                    Text(recipe.ingredients).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
                .contentShape(Rectangle()).onTapGesture { editingRecipe = recipe; showRecipe = true }
                .swipeActions { Button("Delete", role: .destructive) { Task { await perform { try await viewModel.deleteRecipe(recipe) } } } }
            }
        }
    }

    private func perform(_ action: () async throws -> Void) async { do { try await action(); errorMessage = nil } catch { errorMessage = error.localizedDescription } }
}

struct MealPlanEditor: View {
    @Environment(\.dismiss) private var dismiss
    let plan: MealPlan?
    let recipes: [Recipe]
    var onSave: (Int?, String, MealType, Int?, String) async throws -> Void
    @State private var date: Date
    @State private var type: MealType
    @State private var recipeId: Int?
    @State private var note: String
    @State private var errorMessage: String?
    init(plan: MealPlan?, recipes: [Recipe], onSave: @escaping (Int?, String, MealType, Int?, String) async throws -> Void) {
        self.plan = plan; self.recipes = recipes; self.onSave = onSave
        _date = State(initialValue: DateUtilities.parseDateLike(plan?.date) ?? Date())
        _type = State(initialValue: plan?.type ?? .dinner)
        _recipeId = State(initialValue: plan?.recipeId)
        _note = State(initialValue: plan?.note ?? "")
    }
    var body: some View { NavigationStack { Form {
        DatePicker("Date", selection: $date, displayedComponents: .date)
        Picker("Meal", selection: $type) { ForEach(MealType.allCases) { Text($0.title).tag($0) } }
        Picker("Recipe", selection: $recipeId) { Text("No recipe").tag(Optional<Int>.none); ForEach(recipes) { Text($0.title).tag(Optional($0.id)) } }
        TextField("Note", text: $note, axis: .vertical)
        if let errorMessage { ErrorBanner(message: errorMessage) }
    }.navigationTitle(plan == nil ? "Plan Meal" : "Edit Meal")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } } } }
    } }
    private func save() async { do { try await onSave(plan?.id, DateUtilities.localDateString(date), type, recipeId, note); dismiss() } catch { errorMessage = error.localizedDescription } }
}

struct RecipeEditor: View {
    @Environment(\.dismiss) private var dismiss
    let recipe: Recipe?
    var onSave: (Int?, String, String, String) async throws -> Void
    @State private var title: String
    @State private var ingredients: String
    @State private var steps: String
    @State private var errorMessage: String?
    init(recipe: Recipe?, onSave: @escaping (Int?, String, String, String) async throws -> Void) {
        self.recipe = recipe; self.onSave = onSave
        _title = State(initialValue: recipe?.title ?? "")
        _ingredients = State(initialValue: recipe?.ingredients ?? "")
        _steps = State(initialValue: recipe?.steps ?? "")
    }
    var body: some View { NavigationStack { Form {
        TextField("Title", text: $title)
        TextField("Ingredients", text: $ingredients, axis: .vertical).lineLimit(3...8)
        TextField("Steps", text: $steps, axis: .vertical).lineLimit(3...10)
        if let errorMessage { ErrorBanner(message: errorMessage) }
    }.navigationTitle(recipe == nil ? "New Recipe" : "Edit Recipe")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } } } }
    } }
    private func save() async { do { try await onSave(recipe?.id, title, ingredients, steps); dismiss() } catch { errorMessage = error.localizedDescription } }
}
