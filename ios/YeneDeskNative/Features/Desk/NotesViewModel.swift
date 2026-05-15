import Combine
import Foundation

@MainActor
final class NotesViewModel: ObservableObject {
    @Published var notes: [Note] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var searchText = ""
    @Published var filter: NoteFilter = .all
    @Published var sync = SyncSnapshot()

    private let api: APIClient

    init(api: APIClient) { self.api = api }

    var filteredNotes: [Note] {
        let scoped = filter == .all ? notes : notes.filter { $0.kind == filter.kind }
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else { return scoped }
        return scoped.filter {
            $0.title.lowercased().contains(query) || RichTextCodec.plainText(fromHTML: $0.content).lowercased().contains(query)
        }
    }

    func refresh() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let result: APIResult<[Note]> = try await api.getWithMetadata(APIEndpoints.notes)
            notes = result.value
            sync = SyncSnapshot(sections: [.from(result.metadata, id: "notes", title: "Notes")], lastCompletedAt: Date())
            errorMessage = nil
        } catch {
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
        DataChangeBus.shared.publish()
        await refresh()
    }

    func togglePin(_ note: Note) async throws {
        let payload = NotePayload(title: note.title, content: note.content, kind: note.kind, isPinned: note.isPinned ? 0 : 1)
        let _: Note = try await api.patch(APIEndpoints.note(note.id), body: payload)
        DataChangeBus.shared.publish()
        await refresh()
    }

    func delete(_ note: Note) async throws {
        try await api.delete(APIEndpoints.note(note.id))
        DataChangeBus.shared.publish()
        await refresh()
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
