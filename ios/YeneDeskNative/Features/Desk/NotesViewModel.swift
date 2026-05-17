import Combine
import Foundation

@MainActor
final class NotesViewModel: ObservableObject {
    @Published var notes: [Note] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var searchText = "" {
        didSet { scheduleSearchDebounce() }
    }
    @Published var filter: NoteFilter = .all
    @Published var sync = SyncSnapshot()
    @Published private var debouncedSearchText = ""

    private let api: any APIClientProtocol
    private var notePlainText: [Int: String] = [:]
    private var searchTask: Task<Void, Never>?
    private var refreshGate = RefreshGate()

    init(api: any APIClientProtocol) { self.api = api }

    deinit {
        searchTask?.cancel()
    }

    var filteredNotes: [Note] {
        let scoped = filter == .all ? notes : notes.filter { $0.kind == filter.kind }
        let query = debouncedSearchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else { return scoped }
        return scoped.filter {
            $0.title.lowercased().contains(query) || (notePlainText[$0.id] ?? "").lowercased().contains(query)
        }
    }

    func previewText(for note: Note) -> String {
        notePlainText[note.id] ?? RichTextCodec.plainText(fromHTML: note.content)
    }

    func refresh() async {
        let generation = refreshGate.begin()
        isLoading = true
        defer {
            if refreshGate.isCurrent(generation) { isLoading = false }
        }
        if let cached: APIResult<[Note]> = try? await api.cached(APIEndpoints.notes) {
            apply(cached, generation: generation)
        }
        do {
            let result: APIResult<[Note]> = try await api.getWithMetadata(APIEndpoints.notes)
            apply(result, generation: generation)
        } catch {
            guard refreshGate.isCurrent(generation), !RefreshSupport.isCancellation(error) else { return }
            errorMessage = error.localizedDescription
            sync = SyncSnapshot(sections: [.failed("notes", title: "Notes", message: error.localizedDescription)], lastCompletedAt: Date())
        }
    }

    func save(id: Int?, title: String, plainText: String, kind: NoteKind, pinned: Bool) async throws {
        let errors = Validators.validateNote(title: title)
        guard errors.isEmpty else { throw errors[0] }
        let payload = NotePayload(title: title, content: RichTextCodec.html(fromPlainText: plainText), kind: kind, isPinned: pinned ? 1 : 0)
        if let id {
            let _: Note = try await api.patch(APIEndpoints.note(id), body: payload)
        } else {
            let _: Note = try await api.post(APIEndpoints.notes, body: payload)
        }
        DataChangeBus.shared.publish(.notes)
    }

    func togglePin(_ note: Note) async throws {
        let payload = NotePayload(title: note.title, content: note.content, kind: note.kind, isPinned: note.isPinned ? 0 : 1)
        let _: Note = try await api.patch(APIEndpoints.note(note.id), body: payload)
        DataChangeBus.shared.publish(.notes)
    }

    func delete(_ note: Note) async throws {
        try await api.delete(APIEndpoints.note(note.id))
        DataChangeBus.shared.publish(.notes)
    }

    private func apply(_ result: APIResult<[Note]>, generation: Int) {
        guard refreshGate.isCurrent(generation) else { return }
        notes = result.value
        notePlainText = Dictionary(uniqueKeysWithValues: result.value.map { ($0.id, RichTextCodec.plainText(fromHTML: $0.content)) })
        sync = SyncSnapshot(sections: [.from(result.metadata, id: "notes", title: "Notes")], lastCompletedAt: Date())
        errorMessage = result.metadata.message
    }

    private func scheduleSearchDebounce() {
        searchTask?.cancel()
        let query = searchText
        searchTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 250_000_000)
            guard let self, self.searchText == query else { return }
            self.debouncedSearchText = query
        }
    }
}

enum NoteFilter: String, CaseIterable, Identifiable {
    case all, note, journal
    var id: String { rawValue }
    var title: String { rawValue.capitalized }
    var kind: NoteKind? {
        switch self {
        case .all: return nil
        case .note: return .note
        case .journal: return .journal
        }
    }
}
