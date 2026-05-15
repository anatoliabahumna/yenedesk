import Combine
import Foundation

@MainActor
final class FinanceViewModel: ObservableObject {
    @Published var categories: [FinanceCategory] = []
    @Published var transactions: [FinanceTransaction] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    private let api: APIClient

    init(api: APIClient) { self.api = api }

    var expenseTotal: Double { transactions.filter { $0.categoryKind == .expense }.reduce(0) { $0 + $1.amount } }
    var incomeTotal: Double { transactions.filter { $0.categoryKind == .income }.reduce(0) { $0 + $1.amount } }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            categories = try await api.get(APIEndpoints.financeCategories)
            transactions = try await api.get(APIEndpoints.financeTransactions)
            errorMessage = nil
        } catch { errorMessage = error.localizedDescription }
    }

    func saveCategory(id: Int?, name: String, kind: FinanceKind) async throws {
        let errors = Validators.validateCategory(name: name)
        guard errors.isEmpty else { throw errors[0] }
        let payload = CategoryPayload(name: name, kind: kind)
        if let id { let _: FinanceCategory = try await api.patch(APIEndpoints.financeCategory(id), body: payload) }
        else { let _: FinanceCategory = try await api.post(APIEndpoints.financeCategories, body: payload) }
        DataChangeBus.shared.publish()
        await refresh()
    }

    func deleteCategory(_ category: FinanceCategory) async throws {
        try await api.delete(APIEndpoints.financeCategory(category.id))
        DataChangeBus.shared.publish()
        await refresh()
    }

    func saveTransaction(id: Int?, categoryId: Int?, amount: Double, date: String, note: String) async throws {
        let errors = Validators.validateTransaction(categoryId: categoryId, amount: amount, date: date)
        guard errors.isEmpty else { throw errors[0] }
        let payload = TransactionPayload(categoryId: categoryId!, amount: amount, date: date, note: note)
        if let id { let _: FinanceTransaction = try await api.patch(APIEndpoints.financeTransaction(id), body: payload) }
        else { let _: FinanceTransaction = try await api.post(APIEndpoints.financeTransactions, body: payload) }
        DataChangeBus.shared.publish()
        await refresh()
    }

    func deleteTransaction(_ transaction: FinanceTransaction) async throws {
        try await api.delete(APIEndpoints.financeTransaction(transaction.id))
        DataChangeBus.shared.publish()
        await refresh()
    }
}

@MainActor
final class FitnessViewModel: ObservableObject {
    @Published var workouts: [Workout] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    private let api: APIClient

    init(api: APIClient) { self.api = api }

    var thisWeek: [Workout] {
        let week = DateUtilities.weekRange()
        return workouts.filter { DateUtilities.isWithin($0.date, start: week.start, end: week.end) }
    }
    var weeklyMinutes: Int { thisWeek.reduce(0) { $0 + $1.durationMinutes } }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            workouts = try await api.get(APIEndpoints.fitnessWorkouts)
            errorMessage = nil
        } catch { errorMessage = error.localizedDescription }
    }

    func save(id: Int?, date: String, type: String, duration: Int, calories: Int, steps: Int, note: String) async throws {
        guard !date.isEmpty else { throw ValidationError.required("Date") }
        let payload = WorkoutPayload(date: date, type: type, durationMinutes: max(duration, 0), caloriesBurned: max(calories, 0), steps: max(steps, 0), note: note)
        if let id { let _: Workout = try await api.patch(APIEndpoints.fitnessWorkout(id), body: payload) }
        else { let _: Workout = try await api.post(APIEndpoints.fitnessWorkouts, body: payload) }
        DataChangeBus.shared.publish()
        await refresh()
    }

    func delete(_ workout: Workout) async throws {
        try await api.delete(APIEndpoints.fitnessWorkout(workout.id))
        DataChangeBus.shared.publish()
        await refresh()
    }
}

@MainActor
final class MealsViewModel: ObservableObject {
    @Published var recipes: [Recipe] = []
    @Published var plans: [MealPlan] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    private let api: APIClient

    init(api: APIClient) { self.api = api }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            recipes = try await api.get(APIEndpoints.mealRecipes)
            plans = try await api.get(APIEndpoints.mealPlans)
            errorMessage = nil
        } catch { errorMessage = error.localizedDescription }
    }

    func saveRecipe(id: Int?, title: String, ingredients: String, steps: String) async throws {
        guard !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw ValidationError.required("Recipe title") }
        let payload = RecipePayload(title: title, ingredients: ingredients, steps: steps)
        if let id { let _: Recipe = try await api.patch(APIEndpoints.mealRecipe(id), body: payload) }
        else { let _: Recipe = try await api.post(APIEndpoints.mealRecipes, body: payload) }
        DataChangeBus.shared.publish()
        await refresh()
    }

    func deleteRecipe(_ recipe: Recipe) async throws {
        try await api.delete(APIEndpoints.mealRecipe(recipe.id))
        DataChangeBus.shared.publish()
        await refresh()
    }

    func savePlan(id: Int?, date: String, type: MealType, recipeId: Int?, note: String) async throws {
        guard !date.isEmpty else { throw ValidationError.required("Date") }
        let payload = MealPlanPayload(date: date, type: type, recipeId: recipeId, note: note)
        if let id { let _: MealPlan = try await api.patch(APIEndpoints.mealPlan(id), body: payload) }
        else { let _: MealPlan = try await api.post(APIEndpoints.mealPlans, body: payload) }
        DataChangeBus.shared.publish()
        await refresh()
    }

    func deletePlan(_ plan: MealPlan) async throws {
        try await api.delete(APIEndpoints.mealPlan(plan.id))
        DataChangeBus.shared.publish()
        await refresh()
    }
}

@MainActor
final class SettingsViewModel: ObservableObject {
    @Published var config: IntegrationConfig?
    @Published var weatherLocation: WeatherLocation?
    @Published var webhook: WebhookEnvelope?
    @Published var isLoading = false
    @Published var errorMessage: String?

    private let api: APIClient

    init(api: APIClient) { self.api = api }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        var messages: [String] = []
        do { config = try await api.get(APIEndpoints.integrationStatus) }
        catch { messages.append("Integrations: \(error.localizedDescription)") }
        do { weatherLocation = try await api.get(APIEndpoints.weatherLocation) }
        catch { messages.append("Weather: \(error.localizedDescription)") }
        errorMessage = messages.isEmpty ? nil : messages.joined(separator: "\n")
    }

    func saveWeather(_ location: WeatherLocation) async throws {
        weatherLocation = try await api.put(APIEndpoints.weatherLocation, body: location)
    }

    func loadWebhook() async throws {
        webhook = try await api.get(APIEndpoints.telegramWebhook)
    }

}
