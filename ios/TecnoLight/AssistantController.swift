import Foundation
import Combine
import AVFoundation

@MainActor
final class AssistantController: ObservableObject {
    @Published var selectedEngine = "apple"
    @Published var selectedVoice = UserDefaults.standard.string(forKey: "tecno.voice") ?? ""
    @Published var voiceRate = UserDefaults.standard.object(forKey: "tecno.rate") as? Float ?? AVSpeechUtteranceDefaultSpeechRate
    @Published var response = ""
    @Published var status = "Pronto"
    @Published var lastUserText = ""
    @Published var isProcessing = false
    @Published var automaticListening = false

    let voice = VoiceServices()
    private let apple = AppleModelEngine()
    private var generation: Task<Void, Never>?

    init() {
        voice.onFinalTranscript = { [weak self] text in
            self?.submit(text)
        }
    }

    var engines: [(id: String, name: String, available: Bool, reason: String)] {
        let availability = apple.availability()
        return [
            ("apple", "Apple Intelligence (local)", availability.0, availability.1),
            ("embedded", "Modelo local adicional", false, "Nenhum modelo adicional instalado"),
            ("external", "APIs externas", false, "Desativadas nesta versão")
        ]
    }

    func setVoice(_ identifier: String) {
        selectedVoice = identifier
        UserDefaults.standard.set(identifier, forKey: "tecno.voice")
    }

    func setRate(_ value: Float) {
        voiceRate = value
        UserDefaults.standard.set(value, forKey: "tecno.rate")
    }

    func startListening() async {
        guard !isProcessing else { return }
        status = "Ouvindo"
        await voice.startListening()
        if !voice.isListening { status = voice.errorMessage ?? "Microfone indisponível" }
    }

    func submit(_ text: String) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        guard !isProcessing else { return }
        lastUserText = text
        voice.stopListening()
        voice.stopSpeaking()
        isProcessing = true
        status = "Pensando"
        generation = Task {
            defer { isProcessing = false; generation = nil }
            guard selectedEngine == "apple", apple.availability().0 else {
                status = "Motor selecionado indisponível"
                return
            }
            do {
                let answer = try await apple.respond(to: text)
                guard !Task.isCancelled else { return }
                response = answer
                status = "Respondendo"
                voice.speak(answer, voiceIdentifier: selectedVoice.isEmpty ? nil : selectedVoice, rate: voiceRate)
            } catch {
                if !Task.isCancelled { status = "Erro: \(error.localizedDescription)" }
            }
        }
    }

    func stop() {
        generation?.cancel()
        generation = nil
        isProcessing = false
        voice.stopListening()
        voice.stopSpeaking()
        status = "Interrompido"
    }

    func reset() {
        stop()
        apple.resetConversation()
        response = ""
        lastUserText = ""
        status = "Conversa reiniciada"
    }
}
