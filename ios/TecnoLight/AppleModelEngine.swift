import Foundation
import FoundationModels

enum AgentProfile: String, CaseIterable, Identifiable {
    case maestrus = "MAESTRUS", sapiens = "SAPIENS", logos = "LOGOS"
    case atlas = "ATLAS", hefesto = "HEFESTO", argus = "ARGUS"
    case control = "CONTROL", lingus = "LINGUS", volancer = "VOLANCER"
    case archimedes = "ARCHIMEDES", strategos = "STRATEGOS", criticus = "CRITICUS"

    var id: String { rawValue }
    var role: String {
        switch self {
        case .maestrus: return "Coordenação e síntese"
        case .sapiens: return "Raciocínio e conhecimento"
        case .logos: return "Comunicação e linguagem"
        case .atlas: return "Organização e planejamento"
        case .hefesto: return "Planejamento técnico de tarefas"
        case .argus: return "Análise de informações fornecidas"
        case .control: return "Tecnologia e controle autorizado"
        case .lingus: return "Linguística e idiomas"
        case .volancer: return "Missões específicas"
        case .archimedes: return "Ciência e matemática"
        case .strategos: return "Estratégias e alternativas"
        case .criticus: return "Avaliação crítica e limitações"
        }
    }
}

struct ModelStatus: Equatable {
    let available: Bool
    let message: String
}

enum ModelError: LocalizedError {
    case unavailable(String), busy, empty, oversized
    var errorDescription: String? {
        switch self {
        case .unavailable(let reason): return reason
        case .busy: return "Aguarde a conclusão da solicitação anterior."
        case .empty: return "O modelo retornou uma resposta vazia."
        case .oversized: return "Mensagem muito longa para esta versão. Divida a pergunta."
        }
    }
}

@MainActor
final class AppleModelEngine {
    private let model = SystemLanguageModel.default
    private var session: LanguageModelSession?
    private var activeProfile: AgentProfile?
    private var turns = 0

    func availability() -> ModelStatus {
        switch model.availability {
        case .available:
            guard model.supportsLocale(Locale(identifier: "pt-BR")) else {
                return .init(available: false, message: "O modelo está disponível, mas não anuncia suporte ao português brasileiro.")
            }
            return .init(available: true, message: "Apple Foundation Models local disponível; geração ainda depende do teste real.")
        case .unavailable(.deviceNotEligible):
            return .init(available: false, message: "Dispositivo não elegível para Apple Intelligence.")
        case .unavailable(.appleIntelligenceNotEnabled):
            return .init(available: false, message: "Ative Apple Intelligence nos Ajustes do iPhone.")
        case .unavailable(.modelNotReady):
            return .init(available: false, message: "Modelo Apple ainda não está pronto. Verifique os Ajustes e tente novamente.")
        case .unavailable:
            return .init(available: false, message: "Modelo Apple indisponível por outro motivo.")
        @unknown default:
            return .init(available: false, message: "Disponibilidade do modelo não confirmada.")
        }
    }

    private func createSession(profile: AgentProfile) {
        session = LanguageModelSession(model: model, instructions: """
        Você é TECNO LIGHT, assistente em português brasileiro, perfil \(profile.rawValue): \(profile.role).
        Responda com clareza, de modo conciso e adequado à fala. Indique incertezas.
        Não alegue executar ações, acessar dispositivos, mensagens, ferramentas ou internet.
        Ofereça orientação segura. Não revele dados que não foram fornecidos.
        """)
        activeProfile = profile
        turns = 0
    }

    // One prewarm per session, on an active screen only, not a generation test.
    func prepare(profile: AgentProfile) {
        guard availability().available, session == nil else { return }
        createSession(profile: profile)
        if !ProcessInfo.processInfo.isLowPowerModeEnabled {
            session?.prewarm()
        }
    }

    func respond(to prompt: String, profile: AgentProfile) async throws -> String {
        let status = availability()
        guard status.available else { throw ModelError.unavailable(status.message) }
        guard prompt.utf8.count <= 2200 else { throw ModelError.oversized }
        guard session?.isResponding != true else { throw ModelError.busy }
        // Short-lived sessions bound context and retain the most recent exchanges only.
        // The controller is responsible for serializing and draining cancelled calls.
        if session == nil || activeProfile != profile || turns >= 4 {
            createSession(profile: profile)
        }
        guard let current = session else { throw ModelError.unavailable("Sessão local não criada.") }
        do {
            try Task.checkCancellation()
            let result = try await current.respond(to: prompt, options: GenerationOptions(sampling: nil, maximumResponseTokens: 240))
            try Task.checkCancellation()
            let answer = result.content.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !answer.isEmpty else { throw ModelError.empty }
            turns += 1
            return answer
        } catch {
            // A failed/cancelled turn must never silently pollute later context.
            resetConversation()
            throw error
        }
    }

    func resetConversation() {
        session = nil
        activeProfile = nil
        turns = 0
    }
}
