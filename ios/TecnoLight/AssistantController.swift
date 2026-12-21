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
    @Published private(set) var rememberConversations = UserDefaults.standard.bool(forKey: "tecno.memory.enabled")
    @Published private(set) var memoryEntries: [RememberedTurn] = []
    @Published private(set) var memoryNotice = ""
    @Published private(set) var responseSource = ""
    private let memory = NativeMemoryStore()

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
        if rememberConversations {
            do {
                memoryEntries = try memory.read()
                apple.restoreContext(memoryEntries, profile: selectedAgent)
            } catch {
                memoryNotice = "Memória local indisponível. Nenhuma informação foi restaurada."
            }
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
        guard profile != selectedAgent else { return }
        selectedAgent = profile
        apple.resetConversation()
        if rememberConversations { apple.restoreContext(memoryEntries, profile: profile) }
        status = "Perfil \(profile.rawValue) ativo; contexto separado"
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
        let command = text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "pt-BR")).trimmingCharacters(in: .punctuationCharacters.union(.whitespacesAndNewlines))
        if ["parar", "pare", "encerre a conversa", "parar conversa"].contains(command) {
            stop()
            return
        }
        automaticListening = continueConversation && speakAnswers
        lastUserText = text
        voice.stopListening()
        voice.stopSpeaking()
        refreshAvailability()
        if let local = localResponse(text) {
            responseSource = "Ferramenta local · sem IA generativa"
            deliverAnswer(local)
            return
        }
        guard modelStatus.available else {
            automaticListening = false
            responseSource = "Diagnóstico local"
            deliverAnswer(modelStatus.message + " Horário e data continuam funcionando.")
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
        responseSource = ""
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
                self.responseSource = "Apple Foundation Models · no dispositivo"
                self.modelTestPassed = true
                if isTest {
                    self.apple.resetConversation()
                    if self.rememberConversations { self.apple.restoreContext(self.memoryEntries, profile: self.selectedAgent) }
                    self.status = "Autoteste local gerou uma resposta real"
                } else {
                    self.remember(prompt: prompt, answer: answer, profile: profile)
                    self.deliverAnswer(answer)
                }
            } catch {
                guard !Task.isCancelled, currentTurn == self.turnID else { return }
                self.automaticListening = false
                self.responseSource = "Diagnóstico local"
                if isTest {
                    self.status = "Geração local: " + error.localizedDescription
                } else {
                    self.deliverAnswer("Não consegui concluir a resposta com a IA local. " + error.localizedDescription)
                }
            }
        }
    }

    private func deliverAnswer(_ answer: String) {
        response = answer
        if speakAnswers {
            refreshVoiceSelection()
            status = "Preparando voz"
            if !voice.speak(answer, voiceIdentifier: selectedVoice.isEmpty ? nil : selectedVoice, rate: voiceRate) {
                automaticListening = false
                status = voice.errorMessage ?? "Resposta em texto; voz indisponível"
            }
        } else {
            status = "Resposta pronta"
        }
    }

    private func localResponse(_ text: String) -> String? {
        // Exact narrow intents only. Do not label deterministic answers as model output.
        let key = text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "pt-BR"))
            .trimmingCharacters(in: .punctuationCharacters.union(.whitespacesAndNewlines))
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "pt-BR")
        if ["que horas sao", "qual e a hora", "qual a hora", "me diga as horas", "horario atual"].contains(key) {
            formatter.timeStyle = .short
            return "Agora são \(formatter.string(from: Date()))."
        }
        if ["que dia e hoje", "qual a data de hoje", "qual e a data de hoje", "qual a data", "data de hoje"].contains(key) {
            formatter.dateStyle = .full
            return "Hoje é \(formatter.string(from: Date()))."
        }
        return nil
    }

    private func remember(prompt: String, answer: String, profile: AgentProfile) {
        guard rememberConversations else { return }
        let next = memory.retained([RememberedTurn(agent: profile.rawValue, user: prompt, answer: answer)] + memoryEntries)
        do {
            try memory.write(next)
            memoryEntries = next
            memoryNotice = ""
        } catch {
            memoryNotice = "Não foi possível salvar este contexto localmente."
        }
    }

    func setRememberConversations(_ enabled: Bool) {
        guard !isProcessing, !voice.isListening, !voice.isStarting, !voice.isSpeaking else { return }
        if enabled {
            do {
                memoryEntries = try memory.read()
                rememberConversations = true
                UserDefaults.standard.set(true, forKey: "tecno.memory.enabled")
                memoryNotice = ""
                apple.restoreContext(memoryEntries, profile: selectedAgent)
            } catch {
                memoryNotice = "Não foi possível abrir a memória protegida."
            }
        } else {
            rememberConversations = false
            UserDefaults.standard.set(false, forKey: "tecno.memory.enabled")
            apple.resetConversation()
            clearMemory()
        }
    }

    func clearMemory() {
        guard !isProcessing, !voice.isListening, !voice.isStarting, !voice.isSpeaking else { return }
        do {
            try memory.clear()
            memoryEntries = []
            apple.resetConversation()
            memoryNotice = "Memória gravada apagada."
        } catch {
            memoryNotice = "Não foi possível apagar o arquivo protegido. Tente novamente com o aparelho desbloqueado."
        }
    }

    func removeMemory(_ id: UUID) {
        guard rememberConversations, !isProcessing, !voice.isListening, !voice.isStarting, !voice.isSpeaking else { return }
        let next = memoryEntries.filter { $0.id != id }
        do {
            try memory.write(next)
            memoryEntries = next
            apple.restoreContext(memoryEntries, profile: selectedAgent)
            memoryNotice = ""
        } catch {
            memoryNotice = "Não foi possível excluir a entrada."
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
        responseSource = ""
        lastUserText = ""
        voice.clearTranscript()
        if generation == nil { status = "Conversa de sessão reiniciada" }
    }
}
