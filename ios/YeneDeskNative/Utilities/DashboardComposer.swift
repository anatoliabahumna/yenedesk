import Foundation

struct PrioritySections: Codable, Equatable {
    var now: [TaskItem]
    var later: [TaskItem]
    var done: [TaskItem]
}

struct DailySpendPoint: Codable, Equatable, Identifiable {
    var id: String { day }
    var day: String
    var amount: Double
}

struct DashboardSignals: Codable, Equatable {
    var inboxPending: Int = 0
    var spendThisWeek: Double = 0
    var expenseCount: Int = 0
    var workoutCount: Int = 0
    var workoutMinutes: Int = 0
    var plannedMeals: Int = 0
    var dailySpend: [DailySpendPoint] = []
    var mealsByDay: [Bool] = []
    var workoutTarget: Int = 5
}

enum DashboardComposer {
    static func buildPrioritySections(openTasks: [TaskItem], completedTasks: [TaskItem], now: Date = Date()) -> PrioritySections {
        let today = DateUtilities.localDateString(now)
        let startOfToday = DateUtilities.parseDateLike(today) ?? now
        let sorted = openTasks.sorted { left, right in
            let leftScore = taskSortScore(left, today: today, startOfToday: startOfToday)
            let rightScore = taskSortScore(right, today: today, startOfToday: startOfToday)
            if leftScore != rightScore { return leftScore < rightScore }
            let leftDate = DateUtilities.parseDateLike(left.dueDate ?? left.createdAt)?.timeIntervalSince1970 ?? 0
            let rightDate = DateUtilities.parseDateLike(right.dueDate ?? right.createdAt)?.timeIntervalSince1970 ?? 0
            return leftDate < rightDate
        }

        var nowItems: [TaskItem] = []
        var laterItems: [TaskItem] = []
        for task in sorted {
            let dueDate = DateUtilities.parseDateLike(task.dueDate)
            let isToday = dueDate.map { DateUtilities.localDateString($0) == today } ?? false
            let isPastDue = dueDate.map { $0 < startOfToday } ?? false
            let belongsNow = task.type == .focus || isToday || isPastDue
            if belongsNow && nowItems.count < 6 {
                nowItems.append(task)
            } else if laterItems.count < 8 {
                laterItems.append(task)
            }
        }
        return PrioritySections(now: nowItems, later: laterItems, done: Array(completedTasks.prefix(4)))
    }

    static func buildSignals(
        inbox: InboxResponse,
        transactions: [FinanceTransaction],
        workouts: [Workout],
        meals: [MealPlan],
        now: Date = Date()
    ) -> DashboardSignals {
        let week = DateUtilities.weekRange(containing: now)
        let today = DateUtilities.localDateString(now)
        let mealWindowEnd = Calendar.current.date(byAdding: .day, value: 7, to: now) ?? now
        let labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

        let expenseTransactions = transactions.filter {
            $0.categoryKind == .expense && DateUtilities.isWithin($0.date, start: week.start, end: week.end)
        }
        let weeklyWorkouts = workouts.filter { DateUtilities.isWithin($0.date, start: week.start, end: week.end) }
        let upcomingMeals = meals.filter { meal in
            guard let date = DateUtilities.parseDateLike(meal.date), let start = DateUtilities.parseDateLike(today) else { return false }
            return date >= start && date <= mealWindowEnd
        }

        let dailySpend = labels.enumerated().map { index, label in
            let date = Calendar.current.date(byAdding: .day, value: index, to: week.start) ?? week.start
            let dateString = DateUtilities.localDateString(date)
            let amount = expenseTransactions
                .filter { DateUtilities.localDateString(DateUtilities.parseDateLike($0.date) ?? date) == dateString }
                .reduce(0) { $0 + $1.amount }
            return DailySpendPoint(day: label, amount: amount)
        }

        let mealsByDay = labels.indices.map { index in
            let date = Calendar.current.date(byAdding: .day, value: index, to: week.start) ?? week.start
            let dateString = DateUtilities.localDateString(date)
            return upcomingMeals.contains { DateUtilities.localDateString(DateUtilities.parseDateLike($0.date) ?? date) == dateString }
        }

        return DashboardSignals(
            inboxPending: inbox.pending.count,
            spendThisWeek: expenseTransactions.reduce(0) { $0 + $1.amount },
            expenseCount: expenseTransactions.count,
            workoutCount: weeklyWorkouts.count,
            workoutMinutes: weeklyWorkouts.reduce(0) { $0 + $1.durationMinutes },
            plannedMeals: upcomingMeals.count,
            dailySpend: dailySpend,
            mealsByDay: mealsByDay,
            workoutTarget: 5
        )
    }

    private static func taskSortScore(_ task: TaskItem, today: String, startOfToday: Date) -> Int {
        let dueDate = DateUtilities.parseDateLike(task.dueDate)
        if let dueDate, dueDate < startOfToday { return 0 }
        if let dueDate, DateUtilities.localDateString(dueDate) == today { return 1 }
        if task.type == .focus { return 2 }
        if dueDate != nil { return 3 }
        return 4
    }
}
