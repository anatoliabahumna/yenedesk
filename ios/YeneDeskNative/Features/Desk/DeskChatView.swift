import SwiftUI

struct DeskChatView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var configuration: AppConfiguration
    @StateObject private var viewModel: DeskChatViewModel
    @StateObject private var inboxViewModel: InboxViewModel
    
    @State private var question = ""
    @State private var showHistorySidebar = false
    @State private var editingIngestion: Ingestion? = nil
    
    init(api: APIClient) {
        _viewModel = StateObject(wrappedValue: DeskChatViewModel(api: api, config: api.configuration))
        _inboxViewModel = StateObject(wrappedValue: InboxViewModel(api: api))
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                DeskScreenBackground()
                
                VStack(spacing: 0) {
                    if let error = viewModel.errorMessage {
                        HStack(spacing: 8) {
                            ErrorBanner(message: error)
                            
                            Button {
                                Task {
                                    await viewModel.retry()
                                }
                            } label: {
                                Label("Retry", systemImage: "arrow.clockwise")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DeskDesign.danger)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(DeskDesign.danger.opacity(0.12), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                            }
                        }
                        .padding(.horizontal)
                        .padding(.top, 8)
                    }
                    
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(spacing: 14) {
                                if viewModel.messages.isEmpty && !viewModel.isLoading {
                                    welcomeBubble
                                } else {
                                    ForEach(viewModel.messages) { message in
                                        DeskChatBubbleView(
                                            message: message,
                                            isStreamingActive: viewModel.isStreaming && message.id == viewModel.messages.last?.id,
                                            inboxViewModel: inboxViewModel,
                                            onEditIngestion: { ingestion in
                                                self.editingIngestion = ingestion
                                            }
                                        )
                                        .id(message.id)
                                    }
                                }
                            }
                            .padding()
                        }
                        .onChange(of: viewModel.messages.count) { _, _ in
                            if let last = viewModel.messages.last {
                                withAnimation {
                                    proxy.scrollTo(last.id, anchor: .bottom)
                                }
                            }
                        }
                        .onChange(of: viewModel.messages.last?.content) { _, _ in
                            if viewModel.isStreaming, let last = viewModel.messages.last {
                                proxy.scrollTo(last.id, anchor: .bottom)
                            }
                        }
                    }
                    
                    composerView
                }
            }
            .navigationTitle("Desk Chat")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showHistorySidebar = true
                    } label: {
                        Label("History", systemImage: "clock.arrow.circlepath")
                    }
                }
                
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task {
                            await viewModel.newChat()
                        }
                    } label: {
                        Label("New Chat", systemImage: "plus")
                    }
                }
                
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        dismiss()
                    }
                }
            }
            .sheet(isPresented: $showHistorySidebar) {
                DeskHistorySidebarView(viewModel: viewModel) {
                    showHistorySidebar = false
                }
            }
            .sheet(item: $editingIngestion) { ingestion in
                DraftActionsEditor(ingestion: ingestion, viewModel: inboxViewModel)
            }
            .task {
                await viewModel.load()
                await inboxViewModel.refresh()
            }
        }
    }
    
    private var welcomeBubble: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "sparkles")
                    .foregroundStyle(DeskDesign.accent)
                Text("Desk Chat")
                    .font(.headline)
            }
            Text(welcomeMessage)
                .font(.body)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .adaptiveGlassCard(cornerRadius: DeskDesign.cornerRadius, interactive: false, tint: DeskDesign.accent.opacity(0.08))
        .padding(.vertical)
    }
    
    private var welcomeMessage: String {
        if let scope = viewModel.activeScope {
            return "Ask about \(scope.module.capitalized), or anything else on your Desk."
        }
        return "Ask anything about your focus stack, tasks, financial metrics, journals, or physical movement."
    }
    
    private var composerView: some View {
        VStack(spacing: 8) {
            if let seed = viewModel.activeSeed {
                HStack {
                    Label("Seeded: \(seed.title)", systemImage: "sparkles")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(DeskDesign.accent)
                        .lineLimit(1)
                    Spacer()
                    Button {
                        viewModel.activeSeed = nil
                        viewModel.activeScope = nil
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                    }
                    .accessibilityLabel("Clear active Desk Chat context")
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(DeskDesign.accent.opacity(0.12), in: RoundedRectangle(cornerRadius: 8))
                .padding(.horizontal)
            }
            
            HStack(spacing: 10) {
                TextField("Ask anything...", text: $question)
                    .textFieldStyle(.plain)
                    .padding(10)
                    .accessibilityLabel("Ask Desk Chat")
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(Color.secondary.opacity(0.2), lineWidth: 1)
                    )
                
                if viewModel.isStreaming {
                    Button {
                        viewModel.stop()
                    } label: {
                        Image(systemName: "stop.circle.fill")
                            .font(.title2)
                            .foregroundStyle(DeskDesign.danger)
                    }
                    .accessibilityLabel("Stop Desk Chat response")
                } else {
                    Button {
                        let textToSend = question
                        question = ""
                        Task {
                            await viewModel.send(textToSend, scope: viewModel.activeScope, seed: viewModel.activeSeed)
                        }
                    } label: {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.title2)
                            .foregroundStyle(question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? Color.secondary : DeskDesign.accent)
                    }
                    .disabled(question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .accessibilityLabel("Send Desk Chat message")
                }
            }
            .padding()
            .background(.ultraThinMaterial)
        }
    }
}

struct DeskChatBubbleView: View {
    let message: DeskChatMessage
    let isStreamingActive: Bool
    @ObservedObject var inboxViewModel: InboxViewModel
    var onEditIngestion: (Ingestion) -> Void
    
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            if !message.isUser {
                avatar(systemImage: "sparkles", background: DeskDesign.accent.opacity(0.1), foreground: DeskDesign.accent)
            } else {
                Spacer(minLength: 40)
            }
            
            VStack(alignment: message.isUser ? .trailing : .leading, spacing: 4) {
                Text(message.isUser ? "You" : "Desk Chat")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.secondary.opacity(0.8))
                    .padding(.horizontal, 4)
                
                VStack(alignment: .leading, spacing: 8) {
                    if isStreamingActive && message.content.isEmpty {
                        ProgressView()
                            .scaleEffect(0.8)
                            .padding(4)
                    } else {
                        // Native SwiftUI Text handles standard markdown (e.g. bold highlights) directly when initialized with Markdown
                        Text(LocalizedStringKey(message.content))
                            .font(.subheadline)
                            .textSelection(.enabled)
                    }
                    
                    if !message.isUser && !message.content.isEmpty {
                        HStack {
                            Spacer()
                            Button {
                                UIPasteboard.general.string = message.content
                                Haptics.light()
                            } label: {
                                Image(systemName: "doc.on.doc")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary.opacity(0.7))
                                    .padding(4)
                                    .background(Color.secondary.opacity(0.1), in: Circle())
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.top, 2)
                    }
                    
                    if let toolCalls = message.toolCallsJson, !toolCalls.isEmpty {
                        HStack(spacing: 6) {
                            Image(systemName: "terminal")
                                .font(.caption2)
                            Text("Executed tools")
                                .font(.caption2.weight(.medium))
                        }
                        .foregroundStyle(.secondary)
                        .padding(.top, 4)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(
                    message.isUser ? DeskDesign.accent : Color(.secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                )
                .foregroundStyle(message.isUser ? .white : .primary)
                .shadow(color: .black.opacity(0.03), radius: 2, y: 1)
                .contextMenu {
                    Button {
                        UIPasteboard.general.string = message.content
                        Haptics.success()
                    } label: {
                        Label("Copy Message", systemImage: "doc.on.doc")
                    }
                }
                
                if let ingestionId = message.ingestionId {
                    DeskActionCardView(
                        ingestionId: ingestionId,
                        inboxViewModel: inboxViewModel,
                        onEdit: onEditIngestion
                    )
                    .padding(.top, 4)
                }
            }
            
            if message.isUser {
                avatar(systemImage: "person.fill", background: Color(.systemGray5), foreground: .secondary)
            } else {
                Spacer(minLength: 40)
            }
        }
    }
    
    private func avatar(systemImage: String, background: Color, foreground: Color) -> some View {
        Image(systemName: systemImage)
            .font(.caption)
            .foregroundStyle(foreground)
            .frame(width: 28, height: 28)
            .background(background, in: Circle())
    }
}

struct DeskActionCardView: View {
    let ingestionId: Int
    @ObservedObject var inboxViewModel: InboxViewModel
    var onEdit: (Ingestion) -> Void
    
    @State private var isProcessing = false
    @State private var errorMessage: String? = nil
    
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let ingestion = currentIngestion {
                HStack {
                    Label(statusTitle(ingestion), systemImage: statusIcon(ingestion))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(statusColor(ingestion))
                    Spacer()
                }
                
                if !ingestion.draftActions.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(ingestion.draftActions.enumerated()), id: \.offset) { _, action in
                            HStack(spacing: 6) {
                                Image(systemName: actionIcon(action))
                                    .font(.caption2)
                                    .foregroundStyle(DeskDesign.accent)
                                Text(action.summary)
                                    .font(.caption)
                                    .lineLimit(1)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
                
                if ingestion.status == "pending" {
                    HStack(spacing: 8) {
                        Button {
                            Task {
                                await confirm(ingestion)
                            }
                        } label: {
                            if isProcessing {
                                ProgressView().scaleEffect(0.8)
                            } else {
                                Label("Commit", systemImage: "checkmark")
                                    .font(.caption.weight(.medium))
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(DeskDesign.success)
                        .disabled(isProcessing)
                        
                        Button {
                            onEdit(ingestion)
                        } label: {
                            Label("Edit", systemImage: "pencil")
                                .font(.caption.weight(.medium))
                        }
                        .buttonStyle(.bordered)
                        
                        Spacer()
                        
                        Button(role: .destructive) {
                            Task {
                                await cancel(ingestion)
                            }
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption)
                        }
                        .buttonStyle(.bordered)
                        .tint(DeskDesign.danger)
                        .disabled(isProcessing)
                    }
                    .controlSize(.mini)
                } else if ingestion.status == "applied" {
                    Text("✓ Committed to workspace")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(DeskDesign.success)
                        .padding(.vertical, 2)
                } else if ingestion.status == "cancelled" {
                    Text("✗ Cancelled")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .padding(.vertical, 2)
                }
            } else {
                HStack(spacing: 8) {
                    ProgressView().scaleEffect(0.8)
                    Text("Loading action details...")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .task {
                    // Try to refresh to get updated list
                    try? await Task.sleep(nanoseconds: 200_000_000)
                    await inboxViewModel.refresh()
                }
            }
            
            if let errorMessage {
                Text(errorMessage)
                    .font(.caption2)
                    .foregroundStyle(DeskDesign.danger)
            }
        }
        .padding(10)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.secondary.opacity(0.12), lineWidth: 1)
        )
    }
    
    private var currentIngestion: Ingestion? {
        inboxViewModel.pending.first(where: { $0.id == ingestionId }) ??
        inboxViewModel.recent.first(where: { $0.id == ingestionId })
    }
    
    private func statusTitle(_ ingestion: Ingestion) -> String {
        switch ingestion.status {
        case "pending": return "Staged Workspace Actions"
        case "applied": return "Actions Committed"
        case "cancelled": return "Discarded"
        default: return ingestion.status.capitalized
        }
    }
    
    private func statusIcon(_ ingestion: Ingestion) -> String {
        switch ingestion.status {
        case "pending": return "tray.and.arrow.down.fill"
        case "applied": return "checkmark.circle.fill"
        case "cancelled": return "xmark.circle.fill"
        default: return "questionmark.circle"
        }
    }
    
    private func statusColor(_ ingestion: Ingestion) -> Color {
        switch ingestion.status {
        case "pending": return DeskDesign.accent
        case "applied": return DeskDesign.success
        case "cancelled": return .secondary
        default: return .secondary
        }
    }
    
    private func actionIcon(_ action: DraftAction) -> String {
        switch action {
        case .task, .reminder:
            return "checkmark.circle"
        case .expense:
            return "creditcard"
        case .note:
            return "note.text"
        case .workout:
            return "figure.run"
        case .meal:
            return "fork.knife"
        case .unknown:
            return "sparkles"
        }
    }
    
    private func confirm(_ ingestion: Ingestion) async {
        isProcessing = true
        errorMessage = nil
        defer { isProcessing = false }
        do {
            _ = try await inboxViewModel.confirmAndReturn(ingestion)
            Haptics.success()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
    }
    
    private func cancel(_ ingestion: Ingestion) async {
        isProcessing = true
        errorMessage = nil
        defer { isProcessing = false }
        do {
            try await inboxViewModel.cancel(ingestion)
            Haptics.success()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
    }
}

struct DeskHistorySidebarView: View {
    @ObservedObject var viewModel: DeskChatViewModel
    var onSelect: () -> Void
    
    var body: some View {
        NavigationStack {
            List {
                if viewModel.conversations.isEmpty {
                    Section {
                        Text("No past conversations")
                            .foregroundStyle(.secondary)
                            .font(.subheadline)
                    }
                } else {
                    Section("Recent Chats") {
                        ForEach(viewModel.conversations) { summary in
                            Button {
                                Task {
                                    await viewModel.selectConversation(summary.id)
                                    onSelect()
                                }
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(summary.title ?? "Conversation #\(summary.id)")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(viewModel.config.activeConversationId == String(summary.id) ? DeskDesign.accent : .primary)
                                    HStack {
                                        Text("\(summary.messageCount) messages")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                        Spacer()
                                        Text(DateUtilities.formatDateTime(summary.updatedAt))
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                                Button(role: .destructive) {
                                    Task {
                                        await viewModel.deleteConversation(summary.id)
                                    }
                                } label: {
                                    Label("Delete", systemImage: "trash")
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Conversations")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        onSelect()
                    }
                }
            }
        }
    }
}
