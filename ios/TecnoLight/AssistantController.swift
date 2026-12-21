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
    private var turnID = 0

    init() {
        voice.onFinalTranscript = { [weak self] text in self?.submit(text) }
        voice.onSpeechFinished = { [weak self] in
            guard let self, self.automaticListening else { return }
            Task { await self.startListening() }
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

    func startConversation() async {
        automaticListening = true
        await startListening()
        if !voice.isListening { automaticListening = false }
    }

    func startListening() async {
        guard !isProcessing else { return }
        status = "Ouvindo"
        await voice.startListening()
        if !voice.isListening { status = voice.errorMessage ?? "Microfone indisponível" }
    }

    // Interrupção por botão: cancela resposta e reabre a escuta.
    // Não promete barge-in acústico simultâneo, que requer AEC/VAD próprios.
    func interruptAndListen() async {
        turnID += 1
        generation?.cancel()
        generation = nil
        isProcessing = false
        voice.stopSpeaking()
        automaticListening = true
        await startListening()
    }

    func submit(_ text: String) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        guard !isProcessing else { return }
        lastUserText = text
        voice.stopListening()
        voice.stopSpeaking()
        isProcessing = true
        status = "Pensando"
        turnID += 1
        let currentTurn = turnID
        generation = Task {
            defer {
                if currentTurn == turnID {
                    isProcessing = false
                    generation = nil
                }
            }
            guard selectedEngine == "apple", apple.availability().0 else {
                status = "Motor selecionado indisponível"
                automaticListening = false
                return
            }
            do {
                let answer = try await apple.respond(to: text)
                guard !Task.isCancelled, currentTurn == turnID else { return }
                response = answer
                status = "Respondendo"
                voice.speak(answer, voiceIdentifier: selectedVoice.isEmpty ? nil : selectedVoice, rate: voiceRate)
            } catch {
                if !Task.isCancelled, currentTurn == turnID {
                    status = "Erro: \(error.localizedDescription)"
                    automaticListening = false
                }
            }
        }
    }

    func stop() {
        automaticListening = false
        turnID += 1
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
