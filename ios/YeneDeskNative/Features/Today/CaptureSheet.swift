import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct CaptureSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onSave: (CaptureKind, String, String, String?) async throws -> Void

    @State private var kind: CaptureKind = .smart
    @State private var title = ""
    @State private var bodyText = ""
    @State private var dueDate = Date()
    @State private var hasDueDate = false
    @State private var isSaving = false
    @State private var errorMessage: String?
    @FocusState private var isTextFocused: Bool

    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        VStack(alignment: .leading, spacing: 10) {
                            StatusPill(title: "Quick Capture", systemImage: "sparkles", tint: DeskDesign.teal)
                            Text("Capture anything")
                                .font(.largeTitle.weight(.bold))
                            Text("Write first. YeneDesk will route it into the right part of your private desk.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.08))

                        typeChooser

                        VStack(alignment: .leading, spacing: 8) {
                            TextField(titlePlaceholder, text: $title)
                                .textFieldStyle(.roundedBorder)
                                .opacity(shouldShowTitle ? 1 : 0)
                                .frame(height: shouldShowTitle ? nil : 0)
                                .accessibilityHidden(!shouldShowTitle)

                            TextEditor(text: $bodyText)
                                .focused($isTextFocused)
                                .frame(minHeight: 180)
                                .padding(8)
                                .scrollContentBackground(.hidden)
                                .background(.background.opacity(0.7), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(alignment: .topLeading) {
                                    if bodyText.isEmpty {
                                        Text(prompt)
                                            .foregroundStyle(.tertiary)
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 16)
                                            .allowsHitTesting(false)
                                    }
                                }
                                .accessibilityLabel("Capture text")
                        }
                        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.secondaryAccent.opacity(0.06))

                        if showsDueDate {
                            VStack(alignment: .leading, spacing: 10) {
                                Toggle("Set due date", isOn: $hasDueDate)
                                if hasDueDate {
                                    DatePicker("Due", selection: $dueDate, displayedComponents: .date)
                                }
                            }
                            .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.warning.opacity(0.08))
                        }

                        if kind == .smart {
                            SignalCard(
                                title: inferredKind.title,
                                message: inferredExplanation,
                                systemImage: inferredKind.systemImage,
                                tint: DeskDesign.mint
                            )
                        }

                        if let errorMessage { ErrorBanner(message: errorMessage) }
                    }
                    .padding()
                }
            }
            .navigationTitle("Capture")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        Task { await save() }
                    } label: {
                        if isSaving { ProgressView() } else { Text("Save") }
                    }
                    .disabled(isSaving || bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .tint(DeskDesign.teal)
            .onAppear { isTextFocused = true }
        }
    }

    private var typeChooser: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Type")
                .font(.headline)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 10)], spacing: 10) {
                ForEach(CaptureKind.allCases) { item in
                    Button {
                        Haptics.light()
                        kind = item
                    } label: {
                        Label(item.title, systemImage: item.systemImage)
                            .font(.caption.weight(.semibold))
                            .lineLimit(1)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background {
                                Capsule().fill(kind == item ? DeskDesign.teal.opacity(0.16) : Color.clear)
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Capture type \(item.title)")
                }
            }
        }
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.06))
    }

    private var shouldShowTitle: Bool {
        kind == .note || kind == .journal || kind == .expense || kind == .income
    }

    private var showsDueDate: Bool {
        kind == .smart || kind == .reminder || kind == .focus || kind == .task
    }

    private var inferredKind: CaptureKind {
        CaptureInterpreter.inferKind(from: bodyText)
    }

    private var inferredExplanation: String {
        if bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return "Smart capture will infer note, task, expense, workout, or meal after you write."
        }
        switch inferredKind {
        case .expense: return "Looks like spending. Include an amount, for example: Paid 18 for lunch."
        case .income: return "Looks like income. Include the amount so it can be logged cleanly."
        case .workout: return "Looks like movement. Minutes and steps will be used when present."
        case .meal: return "Looks like a meal plan. Breakfast, lunch, dinner, and snack are detected."
        case .task, .focus, .reminder: return "Looks actionable. Today and tomorrow are detected as due dates."
        case .note, .journal, .smart: return "Looks like a note. You can change the type before saving."
        }
    }

    private var titlePlaceholder: String {
        switch kind {
        case .expense: return "Expense note"
        case .income: return "Income note"
        case .journal: return "Journal title"
        default: return "Title"
        }
    }

    private var prompt: String {
        switch kind {
        case .smart: return "Paid 18 for lunch\nCall Alex tomorrow\nRan 30 min\nDinner idea: lentil bowls"
        case .expense: return "Paid 18 for lunch"
        case .income: return "Received 250 from invoice"
        case .workout: return "Ran 30 min, 4200 steps"
        case .meal: return "Dinner: lentil bowls"
        case .reminder, .focus, .task: return "Call Alex tomorrow about invoice"
        case .journal: return "What happened today?"
        case .note: return "Write the note…"
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let due = hasDueDate ? DateUtilities.localDateString(dueDate) : nil
            try await onSave(kind, title, bodyText, due)
            Haptics.success()
            dismiss()
        } catch {
            Haptics.error()
            errorMessage = error.localizedDescription
        }
    }
}
