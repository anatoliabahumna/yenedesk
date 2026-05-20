import SwiftUI

enum MoreRoute: String, Identifiable, Hashable {
    case settings
    case finance
    case fitness
    case meal
    case deskChat

    var id: String { rawValue }
}

struct MoreView: View {
    @EnvironmentObject private var modules: ModulesState
    let api: APIClient
    @Binding var requestedRoute: MoreRoute?
    @State private var path: [MoreRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    NavigationLink(value: MoreRoute.settings) {
                        Label("Settings", systemImage: "gearshape")
                    }
                    NavigationLink(value: MoreRoute.deskChat) {
                        Label("Desk Chat", systemImage: "sparkles")
                    }
                }

                Section {
                    if modules.finance {
                        NavigationLink(value: MoreRoute.finance) {
                            Label("Finance", systemImage: "creditcard")
                        }
                    }
                    if modules.fitness {
                        NavigationLink(value: MoreRoute.fitness) {
                            Label("Movement", systemImage: "figure.run")
                        }
                    }
                    if modules.meal {
                        NavigationLink(value: MoreRoute.meal) {
                            Label("Meals", systemImage: "fork.knife")
                        }
                    }
                    if !modules.finance && !modules.fitness && !modules.meal {
                        Text("Secondary modules are hidden until enabled in Settings or added through Capture.")
                            .foregroundStyle(.secondary)
                    }
                } header: {
                    Text("Modules")
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(DeskScreenBackground())
            .navigationTitle("More")
            .tint(DeskDesign.accent)
            .navigationDestination(for: MoreRoute.self) { route in
                destination(for: route)
            }
            .onAppear {
                consumeRequestedRoute()
            }
            .onChange(of: requestedRoute) { _, route in
                guard route != nil else { return }
                consumeRequestedRoute()
            }
        }
    }

    @ViewBuilder
    private func destination(for route: MoreRoute) -> some View {
        switch route {
        case .settings:
            SettingsView(api: api, embedsInNavigationStack: false)
        case .finance:
            MoneyLogView(api: api)
                .navigationTitle("Finance")
        case .fitness:
            FitnessLogView(api: api)
                .navigationTitle("Movement")
        case .meal:
            MealsLogView(api: api)
                .navigationTitle("Meals")
        case .deskChat:
            DeskChatView(api: api)
        }
    }

    private func availableRoute(for route: MoreRoute) -> MoreRoute {
        switch route {
        case .settings:
            return .settings
        case .finance:
            return modules.finance ? .finance : .settings
        case .fitness:
            return modules.fitness ? .fitness : .settings
        case .meal:
            return modules.meal ? .meal : .settings
        case .deskChat:
            return .deskChat
        }
    }

    private func consumeRequestedRoute() {
        guard let route = requestedRoute else { return }
        let destination = availableRoute(for: route)
        if path.last != destination {
            path.append(destination)
        }
        requestedRoute = nil
    }
}
