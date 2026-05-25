import SwiftUI

struct DeskView: View {
    enum Mode: String, CaseIterable, Identifiable {
        case open
        case inbox
        case notes
        case completed

        var id: String { rawValue }
        var title: String { rawValue.capitalized }
    }

    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @EnvironmentObject private var modules: ModulesState
    @StateObject private var tasks: TasksViewModel
    @StateObject private var inbox: InboxViewModel
    @StateObject private var notes: NotesViewModel
    private let api: APIClient

    @State private var mode: Mode = .open
    @State private var editingTask: TaskItem?
    @State private var showTaskEditor = false
    @State private var editingNote: Note?
    @State private var showNoteEditor = false
    @State private var editingIngestion: Ingestion?
    @State private var deleteNoteTarget: Note?
    @State private var errorMessage: String?
    @State private var refreshRequest = 0
    @State private var pendingRefreshChange: DataChange?

    init(api: APIClient) {
        self.api = api
        _tasks = StateObject(wrappedValue: TasksViewModel(api: api))
        _inbox = StateObject(wrappedValue: InboxViewModel(api: api))
        _notes = StateObject(wrappedValue: NotesViewModel(api: api))
    }

    var body: some View {
        NavigationStack {
            List {
                if let message = errorMessage ?? tasks.errorMessage ?? inbox.errorMessage ?? notes.errorMessage {
                    Section { ErrorBanner(message: message) }
                }

                Section {
                    Picker("Desk mode", selection: $mode) {
                        ForEach(Mode.allCases) { Text($0.title).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }

                switch mode {
                case .open:
                    openSection
                    pinnedNotesSection
                    pendingInboxPreview
                case .inbox:
                    inboxSection
                case .notes:
                    notesSection
                case .completed:
                    completedSection
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(DeskScreenBackground())
            .tint(DeskDesign.teal)
            .navigationTitle("Desk")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    SyncStatusPill(sync: combinedSync)
                    Button { requestRefresh(.workspace) } label: { Label("Refresh", systemImage: "arrow.clockwise") }
                    Button { editingTask = nil; showTaskEditor = true } label: { Label("New Task", systemImage: "plus") }
                }
            }
            .overlay { if isLoading { LoadingOverlay(label: "Organizing desk") } }
            .refreshable { await refreshAll(for: .workspace) }
            .task(id: refreshRequest) { await refreshAll(for: pendingRefreshChange) }
            .onChange(of: dataChangeBus.revision) { _, _ in
                guard let change = dataChangeBus.lastChange, shouldRefresh(for: change) else { return }
                requestRefresh(change)
            }
            .sheet(isPresented: $showTaskEditor) {
                TaskEditor(task: editingTask) { id, content, type, dueDate in
                    try await tasks.save(id: id, content: content, type: type, dueDate: dueDate)
                }
            }
            .sheet(isPresented: $showNoteEditor) {
                NoteEditor(note: editingNote) { id, title, text, kind, pinned in
                    try await notes.save(id: id, title: title, plainText: text, kind: kind, pinned: pinned)
                }
            }
            .sheet(item: $editingIngestion) { ingestion in
                DraftActionsEditor(ingestion: ingestion, viewModel: inbox)
            }
            .confirmationDialog("Delete note?", isPresented: isDeleteNoteDialogPresented, presenting: deleteNoteTarget) { note in
                Button("Delete \"\(note.title)\"", role: .destructive) {
                    deleteNoteTarget = nil
                    Task { await perform { try await notes.delete(note) } }
                }
                Button("Cancel", role: .cancel) {}
            } message: { _ in
                Text("This note will be permanently removed.")
            }
        }
    }

    private var isLoading: Bool { tasks.isLoading || inbox.isLoading || notes.isLoading }

    private var combinedSync: SyncSnapshot {
        var sections = tasks.sync.sections
        sections.append(contentsOf: inbox.sync.sections)
        sections.append(contentsOf: notes.sync.sections)
        return SyncSnapshot(sections: sections, lastCompletedAt: Date())
    }

    private var openSection: some View {
        Section {
            if tasks.openTasks.isEmpty {
                EmptyPanel(title: "No open tasks", subtitle: "Create a task or capture something actionable.", systemImage: "checkmark.circle")
            } else {
                ForEach(tasks.openTasks) { task in
                    DeskTaskRow(task: task) {
                        Task { await perform { try await tasks.toggle(task) } }
                    } onEdit: {
                        editingTask = task
                        showTaskEditor = true
                    } onDelete: {
                        Task { await perform { try await tasks.delete(task) } }
                    }
                }
            }
        } header: {
            Text("Open Loops")
        } footer: {
            Text("Complete what is done, edit what changed, and delete what no longer matters.")
        }
    }

    private var pinnedNotesSection: some View {
        Section("Pinned Notes") {
            let pinned = notes.notes.filter(\.isPinned).prefix(4)
            if pinned.isEmpty {
                Text("Pin important notes to keep them on the desk.").foregroundStyle(.secondary)
            } else {
                ForEach(Array(pinned)) { note in
                    NoteRow(note: note, previewText: notes.previewText(for: note)) {
                        editingNote = note
                        showNoteEditor = true
                    } onTogglePin: {
                        Task { await perform { try await notes.togglePin(note) } }
                    } onDelete: {
                        deleteNoteTarget = note
                    }
                }
            }
        }
    }

    private var pendingInboxPreview: some View {
        Section("Waiting in Inbox") {
            if inbox.pending.isEmpty {
                Text("No captures waiting.").foregroundStyle(.secondary)
            } else {
                ForEach(inbox.pending.prefix(3)) { ingestion in
                    IngestionRow(ingestion: ingestion, isPending: true) {
                        Task { await confirm(ingestion) }
                    } onCancel: {
                        Task { await perform { try await inbox.cancel(ingestion) } }
                    } onEdit: {
                        editingIngestion = ingestion
                    }
                }
            }
        }
    }

    private var inboxSection: some View {
        Group {
            Section("Pending Captures") {
                if inbox.pending.isEmpty {
                    EmptyPanel(title: "Inbox clear", subtitle: "External captures appear here before they become tasks, notes, logs, or meals.", systemImage: "tray")
                } else {
                    ForEach(inbox.pending) { ingestion in
                        IngestionRow(ingestion: ingestion, isPending: true) {
                            Task { await confirm(ingestion) }
                        } onCancel: {
                            Task { await perform { try await inbox.cancel(ingestion) } }
                        } onEdit: {
                            editingIngestion = ingestion
                        }
                    }
                }
            }
            Section("Recent Processed") {
                if inbox.recent.isEmpty {
                    Text("No recent processed captures.").foregroundStyle(.secondary)
                } else {
                    ForEach(inbox.recent) { ingestion in
                        IngestionRow(ingestion: ingestion, isPending: false, onConfirm: {}, onCancel: {}, onEdit: {})
                    }
                }
            }
        }
    }

    private var notesSection: some View {
        Group {
            Section {
                Picker("Filter", selection: $notes.filter) {
                    ForEach(NoteFilter.allCases) { filter in Text(filter.title).tag(filter) }
                }
                .pickerStyle(.segmented)
                TextField("Search notes", text: $notes.searchText)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button { editingNote = nil; showNoteEditor = true } label: { Label("New Note", systemImage: "plus") }
            }
            Section("Notes") {
                if notes.filteredNotes.isEmpty {
                    EmptyPanel(title: "No notes", subtitle: "Capture ideas, journal entries, or reference material.", systemImage: "note.text")
                } else {
                    ForEach(notes.filteredNotes) { note in
                        NoteRow(note: note, previewText: notes.previewText(for: note)) {
                            editingNote = note
                            showNoteEditor = true
                        } onTogglePin: {
                            Task { await perform { try await notes.togglePin(note) } }
                        } onDelete: {
                            deleteNoteTarget = note
                        }
                    }
                }
            }
        }
    }

    private var completedSection: some View {
        Section("Completed Tasks") {
            if tasks.completedTasks.isEmpty {
                EmptyPanel(title: "Nothing completed yet", subtitle: "Completed tasks will appear here for review.", systemImage: "checkmark.seal")
            } else {
                ForEach(tasks.completedTasks) { task in
                    DeskTaskRow(task: task) {
                        Task { await perform { try await tasks.toggle(task) } }
                    } onEdit: {
                        editingTask = task
                        showTaskEditor = true
                    } onDelete: {
                        Task { await perform { try await tasks.delete(task) } }
                    }
                }
            }
        }
    }

    private var isDeleteNoteDialogPresented: Binding<Bool> {
        Binding(
            get: { deleteNoteTarget != nil },
            set: { isPresented in if !isPresented { deleteNoteTarget = nil } }
        )
    }

    private func requestRefresh(_ change: DataChange?) {
        pendingRefreshChange = change
        refreshRequest += 1
    }

    private func shouldRefresh(for change: DataChange) -> Bool {
        switch change {
        case .tasks, .notes, .inbox, .workspace:
            return true
        case .finance, .fitness, .meals, .settings:
            return false
        }
    }

    private func refreshAll(for change: DataChange?) async {
        switch change {
        case .tasks:
            await tasks.refresh()
        case .notes:
            await notes.refresh()
        case .inbox:
            await inbox.refresh()
        default:
            async let taskRefresh: Void = tasks.refresh()
            async let inboxRefresh: Void = inbox.refresh()
            async let notesRefresh: Void = notes.refresh()
            _ = await (taskRefresh, inboxRefresh, notesRefresh)
        }
    }

    private func perform(_ action: () async throws -> Void) async {
        do { try await action(); errorMessage = nil }
        catch { errorMessage = error.localizedDescription }
    }

    private func confirm(_ ingestion: Ingestion) async {
        do {
            let confirmed = try await inbox.confirmAndReturn(ingestion)
            for module in confirmed.enabledModules {
                await modules.enableAfterCaptureIfNeeded(module, api: api)
            }
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct InboxView: View {
    let api: APIClient
    var body: some View { DeskView(api: api) }
}

struct DeskTaskRow: View {
    let task: TaskItem
    var onToggle: () -> Void
    var onEdit: () -> Void
    var onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                Button(action: onToggle) {
                    Image(systemName: task.isCompleted ? "checkmark.circle.fill" : "circle")
                        .imageScale(.large)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 4) {
                    Text(task.content)
                        .font(.body.weight(.medium))
                    Text(task.type.title + (task.dueDate.map { " · \(DateUtilities.formatRelative($0))" } ?? ""))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
            }
            HStack {
                Button("Edit", action: onEdit)
                Button(task.isCompleted ? "Reopen" : "Complete", action: onToggle)
                Spacer()
                Button("Delete", role: .destructive, action: onDelete)
            }
            .font(.caption)
            .buttonStyle(.bordered)
        }
        .padding(.vertical, 6)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: DeskDesign.compactCornerRadius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

struct TaskEditor: View {
    @Environment(\.dismiss) private var dismiss
    let task: TaskItem?
    var onSave: (Int?, String, TaskKind, String?) async throws -> Void

    @State private var content: String
    @State private var type: TaskKind
    @State private var hasDueDate: Bool
    @State private var dueDate: Date
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(task: TaskItem?, onSave: @escaping (Int?, String, TaskKind, String?) async throws -> Void) {
        self.task = task
        self.onSave = onSave
        _content = State(initialValue: task?.content ?? "")
        _type = State(initialValue: task?.type ?? .general)
        _hasDueDate = State(initialValue: task?.dueDate != nil)
        _dueDate = State(initialValue: DateUtilities.parseDateLike(task?.dueDate) ?? Date())
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Task") {
                    TextField("What needs to happen?", text: $content, axis: .vertical)
                    Picker("Type", selection: $type) {
                        ForEach(TaskKind.allCases) { Text($0.title).tag($0) }
                    }
                }
                Section("Due") {
                    Toggle("Set due date", isOn: $hasDueDate)
                    if hasDueDate { DatePicker("Date", selection: $dueDate, displayedComponents: .date) }
                }
                if let errorMessage { Section { ErrorBanner(message: errorMessage) } }
            }
            .navigationTitle(task == nil ? "New Task" : "Edit Task")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } }.disabled(isSaving) }
            }
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            try await onSave(task?.id, content, type, hasDueDate ? DateUtilities.localDateString(dueDate) : nil)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}

struct IngestionRow: View {
    let ingestion: Ingestion
    let isPending: Bool
    var onConfirm: () -> Void
    var onCancel: () -> Void
    var onEdit: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label(ingestion.provider.capitalized, systemImage: "paperplane")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(ingestion.status.capitalized)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(isPending ? Color.orange : Color.gray)
            }
            Text(ingestion.rawText)
                .font(.body)
                .textSelection(.enabled)
            if ingestion.draftActions.isEmpty {
                Text("No draft actions detected. Edit this capture or cancel it.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(ingestion.draftActions.enumerated()), id: \.offset) { _, action in
                        Label {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(action.kindLabel).font(.caption.weight(.semibold))
                                Text(action.summary).font(.caption).foregroundStyle(.secondary)
                            }
                        } icon: {
                            Image(systemName: "checkmark.seal")
                        }
                    }
                }
            }
            if isPending {
                HStack {
                    Button("Apply", action: onConfirm).buttonStyle(.borderedProminent)
                    Button("Edit", action: onEdit).buttonStyle(.bordered)
                    Button("Cancel", role: .destructive, action: onCancel).buttonStyle(.bordered)
                }
                .font(.caption)
            }
            if let error = ingestion.errorMessage, !error.isEmpty {
                ErrorBanner(message: error)
            }
        }
        .padding(.vertical, 6)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: DeskDesign.compactCornerRadius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

struct DraftActionsEditor: View {
    @Environment(\.dismiss) private var dismiss
    let ingestion: Ingestion
    @ObservedObject var viewModel: InboxViewModel

    @State private var json: String = "[]"
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var showAdvanced = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Capture") {
                    Text(ingestion.rawText)
                        .textSelection(.enabled)
                }
                Section("Draft actions") {
                    if ingestion.draftActions.isEmpty {
                        Text("No actions detected. Use Advanced JSON to add actions manually.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(Array(ingestion.draftActions.enumerated()), id: \.offset) { _, action in
                            VStack(alignment: .leading, spacing: 4) {
                                Label(action.kindLabel, systemImage: "checkmark.seal")
                                    .font(.headline)
                                Text(action.summary)
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
                Section {
                    DisclosureGroup("Advanced JSON", isExpanded: $showAdvanced) {
                        TextEditor(text: $json)
                            .font(.system(.body, design: .monospaced))
                            .frame(minHeight: 260)
                            .accessibilityLabel("Draft actions JSON")
                    }
                } footer: {
                    Text("Use JSON only when the detected actions need a structural change. The normal review flow stays readable by default.")
                }
                if let errorMessage { Section { ErrorBanner(message: errorMessage) } }
            }
            .navigationTitle("Edit Capture")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } }.disabled(isSaving) }
            }
            .onAppear { json = viewModel.jsonString(for: ingestion.draftActions) }
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let actions = try viewModel.actions(from: json)
            try await viewModel.update(ingestion, draftActions: actions)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}
