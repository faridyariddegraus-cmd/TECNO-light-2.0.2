import Foundation
import Combine
import AVFoundation

@MainActor
final class AssistantController: ObservableObject {
    @Published private(set) var selectedAgent: AgentProfile = .maestrus
    @Published private(set) var selectedVoice = UserDefaults.standard.string(forKey: "tecno.voice") ?? ""
    @Published private(set) var voiceRate: Float = {
        let value = UserDefaults.standard.object(forKey: "tecno.rate") as? Float ?? AVSpeechUtteranceDefaultSpeechRate
        return min(max(value, 0.4), 0.6)
    }()
    @Published private(set) var response = ""
    @Published private(set) var status = "Verificando modelo local"
    @Published private(set) var modelStatus = ModelStatus(available: false, message: "Ainda não verificado")
    @Published private(set) var modelTestPassed = false
    @Published private(set) var lastUserText = ""
    @Published private(set) var isProcessing = false
    @Published private(set) var voiceNotice = ""
    @Published private(set) var automaticListening = false
    @Published var speakAnswers = true

    let voice = VoiceServices()
    private let apple = AppleModelEngine()
    private var generation: Task<Void, Never>?
    private var turnID = 0
    private var transcriptOnly = false

    init() {
        voice.onFinalTranscript = { [weak self] text in
            guard let self else { return }
            self.lastUserText = text
            if self.transcriptOnly {
                self.status = "Transcrição local concluída"
                self.transcriptOnly = false
            } else {
                self.submit(text, continueConversation: self.automaticListening)
            }
        }
        voice.onFinalizing = { [weak self] in self?.status = "Concluindo sua fala" }
        voice.onSpeechStarted = { [weak self] in self?.status = "Falando" }
        voice.onSpeechFinished = { [weak self] in
            guard let self else { return }
            self.status = "Fala concluída"
            if self.automaticListening {
                let expected = self.turnID
                Task { [weak self] in
                    // Stop/background/another turn may happen before this task
                    // is scheduled. Never reactivate a mic from a stale callback.
                    guard let self, self.turnID == expected, self.automaticListening,
                          !self.isProcessing, !self.voice.isSpeaking else { return }
                    await self.startListening(transcriptionOnly: false, continuous: true)
                }
            }
        }
        voice.onInterruption = { [weak self] message in
            guard let self else { return }
            self.stop()
            self.status = message
        }
        voice.onFailure = { [weak self] message in
            self?.automaticListening = false
            self?.status = message
        }
        refreshAvailability()
    }

    func refreshAvailability() {
        modelStatus = apple.availability()
        if !modelStatus.available { modelTestPassed = false }
        refreshVoiceSelection()
        if !isProcessing && !voice.isListening && !voice.isSpeaking && !voice.isStarting {
            status = modelStatus.available ? "Modelo local detectado" : "Motor local indisponível"
        }
    }

    func prepareOnOpen() {
        refreshAvailability()
        guard generation == nil, !voice.isListening, !voice.isStarting, !voice.isSpeaking, modelStatus.available else { return }
        apple.prepare(profile: selectedAgent)
        status = "Motor Apple detectado; pronto para receber solicitação local"
    }

    func setAgent(_ profile: AgentProfile) {
        guard !isProcessing, !voice.isListening, !voice.isStarting, !voice.isSpeaking else { return }
        selectedAgent = profile
        apple.resetConversation()
        status = "Perfil \(profile.rawValue) ativo; contexto anterior reiniciado"
    }

    func refreshVoiceSelection() {
        voice.refreshVoices()
        if !selectedVoice.isEmpty && !voice.availableVoices.contains(where: { $0.identifier == selectedVoice }) {
            selectedVoice = ""
            UserDefaults.standard.set("", forKey: "tecno.voice")
            voiceNotice = "A voz escolhida ficou indisponível; usando a alternativa ORIÓN do sistema."
        }
    }

    func setVoice(_ identifier: String) {
        guard identifier.isEmpty || voice.availableVoices.contains(where: { $0.identifier == identifier }) else { return }
        selectedVoice = identifier
        voiceNotice = ""
        UserDefaults.standard.set(identifier, forKey: "tecno.voice")
    }

    func setRate(_ value: Float) {
        voiceRate = min(max(value, 0.4), 0.6)
        UserDefaults.standard.set(voiceRate, forKey: "tecno.rate")
    }

    func startListening(transcriptionOnly: Bool, continuous: Bool = false) async {
        // Explicit tap may interrupt synthesized speech; no simultaneous
        // microphone pickup, so the assistant cannot transcribe itself.
        guard generation == nil, !isProcessing, !voice.isListening, !voice.isStarting else { return }
        if voice.isSpeaking { voice.stopSpeaking() }
        transcriptOnly = transcriptionOnly
        automaticListening = continuous && !transcriptionOnly && speakAnswers
        if !transcriptionOnly {
            refreshAvailability()
            guard modelStatus.available else {
                automaticListening = false
                status = modelStatus.message
                return
            }
        }
        turnID += 1
        let expected = turnID
        status = "Preparando microfone local"
        await voice.startListening()
        guard expected == turnID else { return }
        if voice.isListening {
            status = "Ouvindo (local)"
        } else {
            automaticListening = false
            status = voice.errorMessage ?? "Microfone não iniciado"
        }
    }

    func previewVoice(_ text: String = "Olá. Sou o TECNO LIGHT. Este é um teste de voz do sistema.") {
        guard !isProcessing else { return }
        automaticListening = false
        turnID += 1
        refreshVoiceSelection()
        status = "Preparando teste de voz"
        _ = voice.speak(text, voiceIdentifier: selectedVoice.isEmpty ? nil : selectedVoice, rate: voiceRate)
    }

    func submit(_ raw: String, continueConversation: Bool = false) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { status = "Digite ou transcreva uma mensagem."; return }
        guard generation == nil else { status = "Aguarde a conclusão da solicitação."; return }
        automaticListening = continueConversation && speakAnswers
        lastUserText = text
        voice.stopListening()
        voice.stopSpeaking()
        refreshAvailability()
        guard modelStatus.available else {
            automaticListening = false
            status = modelStatus.message
            return
        }
        let profile = selectedAgent
        launchRequest(prompt: text, profile: profile, isTest: false)
    }

    func testModel() {
        guard generation == nil else { return }
        automaticListening = false
        voice.stopListening()
        voice.stopSpeaking()
        apple.resetConversation()
        refreshAvailability()
        modelTestPassed = false
        guard modelStatus.available else { status = modelStatus.message; return }
        launchRequest(prompt: "Responda em português com a palavra pronto.", profile: .maestrus, isTest: true)
    }

    private func launchRequest(prompt: String, profile: AgentProfile, isTest: Bool) {
        turnID += 1
        let currentTurn = turnID
        isProcessing = true
        response = ""
        status = isTest ? "Testando IA local..." : "Processando com \(profile.rawValue)..."
        generation = Task { [weak self] in
            guard let self else { return }
            defer {
                // Keep the slot reserved until the actual call returns, even after stop().
                self.isProcessing = false
                self.generation = nil
                if currentTurn != self.turnID {
                    self.apple.discardSession()
                    self.status = "Interrompido"
                }
            }
            do {
                let answer = try await self.apple.respond(to: prompt, profile: profile)
                guard !Task.isCancelled, currentTurn == self.turnID else { return }
                self.response = answer
                self.modelTestPassed = true
                if isTest {
                    self.apple.resetConversation()
                    self.status = "Autoteste local gerou uma resposta real"
                } else if self.speakAnswers {
                    self.refreshVoiceSelection()
                    self.status = "Preparando voz"
                    if !self.voice.speak(answer, voiceIdentifier: self.selectedVoice.isEmpty ? nil : self.selectedVoice, rate: self.voiceRate) {
                        self.automaticListening = false
                        self.status = self.voice.errorMessage ?? "Resposta em texto; voz indisponível"
                    }
                } else {
                    self.status = "Resposta pronta"
                }
            } catch {
                guard !Task.isCancelled, currentTurn == self.turnID else { return }
                self.automaticListening = false
                self.status = "Geração local: " + error.localizedDescription
            }
        }
    }

    func stop() {
        automaticListening = false
        transcriptOnly = false
        turnID += 1
        generation?.cancel()
        voice.stopListening()
        voice.stopSpeaking()
        status = generation == nil ? "Interrompido" : "Cancelando; aguarde o motor encerrar..."
    }

    func reset() {
        stop()
        apple.resetConversation()
        response = ""
        lastUserText = ""
        voice.clearTranscript()
        if generation == nil { status = "Conversa de sessão reiniciada" }
    }
}
