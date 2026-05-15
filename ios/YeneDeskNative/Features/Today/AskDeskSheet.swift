import SwiftUI

struct AskDeskSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var viewModel: TodayViewModel
    @State private var question = ""
    @State private var isAsking = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Question") {
                    TextEditor(text: $question)
                        .frame(minHeight: 120)
                        .accessibilityLabel("Question")
                }
                if let answer = viewModel.askAnswer {
                    Section("Answer") {
                        Text(answer).textSelection(.enabled)
                    }
                }
                if let errorMessage { Section { ErrorBanner(message: errorMessage) } }
            }
            .navigationTitle("Ask Desk")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        Task { await ask() }
                    } label: {
                        if isAsking { ProgressView() } else { Text("Ask") }
                    }
                    .disabled(isAsking || question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func ask() async {
        isAsking = true
        errorMessage = nil
        defer { isAsking = false }
        do { try await viewModel.askDesk(question) }
        catch { errorMessage = error.localizedDescription }
    }
}
