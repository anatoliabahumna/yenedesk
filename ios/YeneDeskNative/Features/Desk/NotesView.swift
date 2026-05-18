import SwiftUI

struct NotesView: View {
    @EnvironmentObject private var dataChangeBus: DataChangeBus
    @StateObject private var viewModel: NotesViewModel
    @State private var editingNote: Note?
    @State private var showEditor = false
    @State private var deleteTarget: Note?
    @State private var refreshRequest = 0

    init(api: APIClient) {
        _viewModel = StateObject(wrappedValue: NotesViewModel(api: api))
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                filterBar
                notesContent
            }
            .background(DeskScreenBackground())
            .tint(DeskDesign.teal)
            .navigationTitle("Notes")
            .searchable(text: $viewModel.searchText, prompt: "Search notes")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { editingNote = nil; showEditor = true } label: { Label("New Note", systemImage: "plus") }
                }
            }
            .overlay { if viewModel.isLoading { LoadingOverlay(label: "Loading notes") } }
            .task(id: refreshRequest) { await viewModel.refresh() }
            .onChange(of: dataChangeBus.revision) { _, _ in
                guard let change = dataChangeBus.lastChange, change == .notes || change == .workspace else { return }
                refreshRequest += 1
            }
            .sheet(isPresented: $showEditor) {
                NoteEditor(note: editingNote) { id, title, text, kind, pinned in
                    try await viewModel.save(id: id, title: title, plainText: text, kind: kind, pinned: pinned)
                }
            }
            .confirmationDialog("Delete note?", isPresented: isDeleteDialogPresented, presenting: deleteTarget) { note in
                Button("Delete \"\(note.title)\"", role: .destructive) {
                    deleteTarget = nil
                    Task { try? await viewModel.delete(note) }
                }
                Button("Cancel", role: .cancel) {}
            } message: { _ in
                Text("This note will be permanently removed.")
            }
            .taskErrorAlert(message: $viewModel.errorMessage)
        }
    }

    private var filterBar: some View {
        Picker("Filter notes", selection: $viewModel.filter) {
            ForEach(NoteFilter.allCases) { filter in
                Text(filter.title).tag(filter)
            }
        }
        .pickerStyle(.segmented)
        .controlSize(.regular)
        .padding(.horizontal, DeskDesign.contentPadding)
        .padding(.top, 8)
        .padding(.bottom, 6)
        .background(Color(.systemGroupedBackground))
        .accessibilityIdentifier("notesFilter")
    }

    @ViewBuilder
    private var notesContent: some View {
        if viewModel.filteredNotes.isEmpty && !viewModel.isLoading {
            ScrollView {
                EmptyPanel(title: "No notes", subtitle: "Create a note or journal entry to start your workspace timeline.", systemImage: "note.text")
                    .padding(.horizontal, DeskDesign.contentPadding)
                    .padding(.top, DeskDesign.spacing)
            }
            .refreshable { await viewModel.refresh() }
        } else {
            List {
                ForEach(viewModel.filteredNotes) { note in
                    NoteRow(note: note, previewText: viewModel.previewText(for: note)) {
                        editingNote = note
                        showEditor = true
                    } onTogglePin: {
                        Task { try? await viewModel.togglePin(note) }
                    } onDelete: {
                        deleteTarget = note
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .refreshable { await viewModel.refresh() }
        }
    }

    private var isDeleteDialogPresented: Binding<Bool> {
        Binding(
            get: { deleteTarget != nil },
            set: { isPresented in
                if !isPresented { deleteTarget = nil }
            }
        )
    }
}

struct NoteRow: View {
    let note: Note
    var previewText: String? = nil
    var onEdit: () -> Void
    var onTogglePin: () -> Void
    var onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label(note.kind.title, systemImage: note.kind == .journal ? "book.closed" : "note.text")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if note.isPinned { Image(systemName: "pin.fill").foregroundStyle(.tint).accessibilityLabel("Pinned") }
                Spacer()
                Text(DateUtilities.formatDateTime(note.updatedAt)).font(.caption).foregroundStyle(.secondary)
            }
            Text(note.title).font(.headline)
            Text(previewText ?? RichTextCodec.plainText(fromHTML: note.content))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .lineLimit(4)
            HStack {
                Button("Edit", action: onEdit)
                Button(note.isPinned ? "Unpin" : "Pin", action: onTogglePin)
                Spacer()
                Button("Delete", role: .destructive, action: onDelete)
            }
            .font(.caption)
            .buttonStyle(.bordered)
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
    }
}

struct NoteEditor: View {
    @Environment(\.dismiss) private var dismiss
    let note: Note?
    var onSave: (Int?, String, String, NoteKind, Bool) async throws -> Void

    @State private var title: String
    @State private var kind: NoteKind
    @State private var text: String
    @State private var pinned: Bool
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(note: Note?, onSave: @escaping (Int?, String, String, NoteKind, Bool) async throws -> Void) {
        self.note = note
        self.onSave = onSave
        _title = State(initialValue: note?.title ?? "")
        _kind = State(initialValue: note?.kind ?? .note)
        _text = State(initialValue: RichTextCodec.plainText(fromHTML: note?.content))
        _pinned = State(initialValue: note?.isPinned ?? false)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Title") { TextField("Title", text: $title) }
                Section("Kind") {
                    Picker("Kind", selection: $kind) {
                        ForEach(NoteKind.allCases) { Text($0.title).tag($0) }
                    }
                    Toggle("Pinned", isOn: $pinned)
                }
                Section("Content") {
                    TextEditor(text: $text)
                        .frame(minHeight: 260)
                        .accessibilityLabel("Note content")
                }
                if let errorMessage { Section { ErrorBanner(message: errorMessage) } }
            }
            .navigationTitle(note == nil ? "New Note" : "Edit Note")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }.disabled(isSaving)
                }
            }
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            try await onSave(note?.id, title, text, kind, pinned)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}
