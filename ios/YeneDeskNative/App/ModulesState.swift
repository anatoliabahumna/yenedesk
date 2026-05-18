import Foundation

@MainActor
final class ModulesState: ObservableObject {
    @Published private(set) var finance = false
    @Published private(set) var fitness = false
    @Published private(set) var meal = false
    @Published private(set) var isRefreshing = false
    @Published var errorMessage: String?
    private var stateGeneration = 0
    private var refreshGeneration = 0
    private var mutationGenerations: [ModuleKind: Int] = [:]

    var snapshot: ModuleFlags {
        ModuleFlags(finance: finance, fitness: fitness, meal: meal)
    }

    func isEnabled(_ kind: ModuleKind) -> Bool {
        snapshot.isEnabled(kind)
    }

    func refresh(api: any APIClientProtocol) async {
        let generation = stateGeneration
        refreshGeneration += 1
        let refreshID = refreshGeneration
        isRefreshing = true
        defer {
            if refreshGeneration == refreshID {
                isRefreshing = false
            }
        }
        do {
            let response: SettingsResponse = try await api.get(APIEndpoints.settings, cacheable: false)
            guard stateGeneration == generation, refreshGeneration == refreshID else { return }
            apply(response)
            errorMessage = nil
        } catch {
            guard stateGeneration == generation, refreshGeneration == refreshID else { return }
            guard !RefreshSupport.isCancellation(error) else { return }
            errorMessage = error.localizedDescription
        }
    }

    func setEnabled(_ kind: ModuleKind, _ value: Bool, api: any APIClientProtocol) async {
        let previous = snapshot.isEnabled(kind)
        stateGeneration += 1
        let mutationID = (mutationGenerations[kind] ?? 0) + 1
        mutationGenerations[kind] = mutationID
        setLocal(kind, value)
        do {
            let response: SettingsResponse = try await api.put(APIEndpoints.settings, body: SettingsPayload(values: [kind.settingKey: value]))
            guard mutationGenerations[kind] == mutationID else { return }
            setLocal(kind, response.values[kind.settingKey]?.boolValue ?? value)
            errorMessage = nil
            DataChangeBus.shared.publish(.settings)
        } catch {
            guard mutationGenerations[kind] == mutationID else { return }
            setLocal(kind, previous)
            guard !RefreshSupport.isCancellation(error) else { return }
            errorMessage = error.localizedDescription
        }
    }

    @discardableResult
    func enableAfterCaptureIfNeeded(_ kind: ModuleKind, api: any APIClientProtocol) async -> Bool {
        guard !isEnabled(kind) else { return false }
        await setEnabled(kind, true, api: api)
        return isEnabled(kind)
    }

    private func apply(_ response: SettingsResponse) {
        finance = response.values[ModuleKind.finance.settingKey]?.boolValue ?? false
        fitness = response.values[ModuleKind.fitness.settingKey]?.boolValue ?? false
        meal = response.values[ModuleKind.meal.settingKey]?.boolValue ?? false
    }

    private func setLocal(_ kind: ModuleKind, _ value: Bool) {
        switch kind {
        case .finance:
            finance = value
        case .fitness:
            fitness = value
        case .meal:
            meal = value
        }
    }
}
