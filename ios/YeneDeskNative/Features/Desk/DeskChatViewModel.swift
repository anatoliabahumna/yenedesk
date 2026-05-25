import Foundation
import Combine
import SwiftUI

@MainActor
final class DeskChatViewModel: ObservableObject {
    @Published var messages: [DeskChatMessage] = []
    @Published var conversations: [ConversationSummary] = []
    @Published var isStreaming = false
    @Published var isLoading = false
    @Published var errorMessage: String? = nil
    @Published var activeScope: AskScope? = nil
    @Published var activeSeed: AskContextRef? = nil
    
    let api: any APIClientProtocol
    let config: AppConfiguration
    private var streamingTask: Task<Void, Never>?
    
    init(api: any APIClientProtocol, config: AppConfiguration) {
        self.api = api
        self.config = config
    }
    
    deinit {
        streamingTask?.cancel()
    }
    
    func handleAuthError() {
        stop()
        messages = []
        conversations = []
        config.activeConversationId = nil
        errorMessage = "Unauthorized access. Please check connection and authentication."
    }
    
    func load() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        
        do {
            let summaries = try await api.listConversations()
            self.conversations = summaries
            
            if let activeIdStr = config.activeConversationId, let activeId = Int(activeIdStr) {
                let historicMessages = try await api.getMessages(conversationId: activeId, before: nil, limit: 50)
                self.messages = historicMessages
            } else {
                self.messages = []
            }
        } catch {
            if let apiError = error as? APIError, case .unauthorized = apiError {
                handleAuthError()
            } else {
                self.errorMessage = error.localizedDescription
            }
        }
    }
    
    func selectConversation(_ conversationId: Int) async {
        stop()
        config.activeConversationId = String(conversationId)
        await load()
    }
    
    func newChat() async {
        stop()
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        
        do {
            let newConv = try await api.createConversation(title: nil)
            config.activeConversationId = String(newConv.id)
            self.messages = []
            await load()
        } catch {
            if let apiError = error as? APIError, case .unauthorized = apiError {
                handleAuthError()
            } else {
                self.errorMessage = error.localizedDescription
            }
        }
    }
    
    func deleteConversation(_ conversationId: Int) async {
        stop()
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        
        do {
            try await api.delete(APIEndpoints.aiConversation(conversationId))
            if config.activeConversationId == String(conversationId) {
                config.activeConversationId = nil
                self.messages = []
            }
            await load()
        } catch {
            if let apiError = error as? APIError, case .unauthorized = apiError {
                handleAuthError()
            } else {
                self.errorMessage = error.localizedDescription
            }
        }
    }
    
    func stop() {
        streamingTask?.cancel()
        streamingTask = nil
        isStreaming = false
    }
    
    func send(_ question: String, scope: AskScope? = nil, seed: AskContextRef? = nil) async {
        guard !question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        
        stop()
        isStreaming = true
        errorMessage = nil
        
        do {
            if config.activeConversationId == nil {
                let newConv = try await api.createConversation(title: nil)
                config.activeConversationId = String(newConv.id)
                self.conversations.insert(newConv, at: 0)
            }
            
            let userMsg = DeskChatMessage(
                id: -(messages.count + 1),
                role: "user",
                content: question,
                toolCallsJson: nil,
                ingestionId: nil,
                createdAt: ISO8601DateFormatter().string(from: Date())
            )
            messages.append(userMsg)
            
            let assistantMsg = DeskChatMessage(
                id: -(messages.count + 2),
                role: "assistant",
                content: "",
                toolCallsJson: nil,
                ingestionId: nil,
                createdAt: ISO8601DateFormatter().string(from: Date())
            )
            messages.append(assistantMsg)
            
            let assistantIndex = messages.count - 1
            let payload = AskPayload(question: question, scope: scope, contextRef: seed)
            
            streamingTask = Task { [weak self] in
                guard let self = self else { return }
                
                let stream = self.api.streamAsk(payload)
                do {
                    for try await event in stream {
                        if Task.isCancelled { break }
                        
                        await MainActor.run {
                            switch event.kind {
                            case .token(let text):
                                self.messages[assistantIndex].content += text
                            case .toolCall(let name):
                                if self.messages[assistantIndex].toolCallsJson == nil {
                                    self.messages[assistantIndex].toolCallsJson = "[\"\(name)\"]"
                                }
                            case .done(let donePayload):
                                self.messages[assistantIndex].content = donePayload.reply
                                self.messages[assistantIndex].ingestionId = donePayload.ingestionId
                            case .error(let errText):
                                self.errorMessage = errText
                            }
                        }
                    }
                    
                    if !Task.isCancelled {
                        let streamedMessages = await MainActor.run { self.messages }
                        try? await Task.sleep(nanoseconds: 500_000_000)
                        await self.load()
                        await MainActor.run {
                            self.restoreMissingOptimisticMessages(from: streamedMessages)
                        }
                    }
                } catch {
                    await MainActor.run {
                        if let apiError = error as? APIError, case .unauthorized = apiError {
                            self.handleAuthError()
                        } else if !Task.isCancelled {
                            self.errorMessage = error.localizedDescription
                        }
                    }
                }
                
                await MainActor.run {
                    self.isStreaming = false
                    self.activeSeed = nil
                }
            }
            
            await streamingTask?.value
            
        } catch {
            isStreaming = false
            if let apiError = error as? APIError, case .unauthorized = apiError {
                handleAuthError()
            } else {
                errorMessage = error.localizedDescription
            }
        }
    }
    
    func retry() async {
        guard let lastUserMsg = messages.last(where: { $0.role == "user" }) else { return }
        
        // Clean up the last failed attempt (the last user message and the failed assistant message)
        if let lastUserIdx = messages.lastIndex(where: { $0.role == "user" }) {
            messages = Array(messages.prefix(lastUserIdx))
        }
        
        await send(lastUserMsg.content, scope: activeScope, seed: activeSeed)
    }
    
    func openWithSeed(_ seed: AskContextRef) {
        self.activeSeed = seed
        self.activeScope = AskScope(module: seed.module, route: "/\(seed.module)")
    }

    private func restoreMissingOptimisticMessages(from streamedMessages: [DeskChatMessage]) {
        let pendingMessages = streamedMessages.filter { $0.id < 0 }
        guard !pendingMessages.isEmpty else { return }

        let missingMessages = pendingMessages.filter { pending in
            !messages.contains { current in
                current.role == pending.role &&
                current.content == pending.content &&
                current.ingestionId == pending.ingestionId
            }
        }

        messages.append(contentsOf: missingMessages)
    }
}
