import Foundation
import FoundationModels

@MainActor
final class AppleModelEngine {
    private var session: LanguageModelSession?

    func availability() -> (Bool, String) {
        switch SystemLanguageModel.default.availability {
        case .available:
            return (true, "Modelo Apple disponível neste dispositivo")
        case .unavailable(.deviceNotEligible):
            return (false, "Dispositivo incompatível com Apple Intelligence")
        case .unavailable(.appleIntelligenceNotEnabled):
            return (false, "Ative Apple Intelligence nos Ajustes")
        case .unavailable(.modelNotReady):
            return (false, "O modelo Apple ainda não está pronto")
        @unknown default:
            return (false, "Disponibilidade desconhecida")
        }
    }

    func respond(to prompt: String) async throws -> String {
        if session == nil {
            session = LanguageModelSession(instructions: """
            Você é TECNO LIGHT, um assistente pessoal em português brasileiro.
            Responda de modo claro, natural e conciso, adequado a uma conversa falada.
            Não invente acesso a ferramentas, dispositivos, mensagens ou dados.
            Quando não souber, diga claramente.
            """)
        }
        let result = try await session!.respond(to: prompt)
        return result.content
    }

    func resetConversation() {
        session = nil
    }
}
