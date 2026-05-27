import SwiftUI

struct AuthGateView: View {
    @EnvironmentObject private var auth: SupabaseAuthStore
    @State private var mode: Mode = .signIn
    @State private var email = ""
    @State private var password = ""

    enum Mode {
        case signIn
        case signUp
        case reset
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Email", text: $email)
                        .textContentType(.emailAddress)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                    if mode != .reset {
                        SecureField("Password", text: $password)
                            .textContentType(mode == .signUp ? .newPassword : .password)
                    }
                }

                if let lastError = auth.lastError {
                    Section {
                        Text(lastError)
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Button(primaryTitle) {
                        Task { await submit() }
                    }
                    .disabled(!canSubmit)

                    Button(mode == .signIn ? "Create account" : "Sign in instead") {
                        mode = mode == .signIn ? .signUp : .signIn
                    }

                    Button(mode == .reset ? "Back to sign in" : "Forgot password?") {
                        mode = mode == .reset ? .signIn : .reset
                    }
                }
            }
            .navigationTitle("YeneDesk")
        }
    }

    private var primaryTitle: String {
        switch mode {
        case .signIn: "Sign in"
        case .signUp: "Create account"
        case .reset: "Send reset email"
        }
    }

    private var canSubmit: Bool {
        let hasEmail = !email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let hasPassword = !password.isEmpty
        return hasEmail && (mode == .reset || hasPassword)
    }

    private func submit() async {
        let normalizedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        switch mode {
        case .signIn:
            await auth.signIn(email: normalizedEmail, password: password)
        case .signUp:
            await auth.signUp(email: normalizedEmail, password: password)
        case .reset:
            await auth.sendPasswordReset(email: normalizedEmail)
        }
    }
}
