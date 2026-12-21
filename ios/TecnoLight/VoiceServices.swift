import Foundation
import Combine
import AVFoundation
import Speech

@MainActor
final class VoiceServices: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published private(set) var transcript = ""
    @Published private(set) var isListening = false
    @Published private(set) var isStarting = false
    @Published private(set) var isSpeaking = false
    @Published private(set) var errorMessage: String?
    @Published private(set) var availableVoices: [AVSpeechSynthesisVoice] = []

    var onFinalTranscript: ((String) -> Void)?
    var onSpeechFinished: (() -> Void)?
    var onFailure: ((String) -> Void)?
    private let synthesizer = AVSpeechSynthesizer()
    private let audioEngine = AVAudioEngine()
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "pt-BR"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var silenceTask: Task<Void, Never>?
    private var listenTimeout: Task<Void, Never>?
    private var speechTimeout: Task<Void, Never>?
    private var hasTap = false
    private var generation = 0
    private var activeUtterance: AVSpeechUtterance?

    override init() {
        super.init()
        synthesizer.delegate = self
        refreshVoices()
    }

    var localRecognitionAvailable: Bool {
        recognizer?.isAvailable == true && recognizer?.supportsOnDeviceRecognition == true
    }

    func refreshVoices() {
        availableVoices = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.lowercased().hasPrefix("pt")
        }.sorted { a, b in
            if a.language == b.language { return a.name < b.name }
            return a.language == "pt-BR"
        }
    }

    // ORIÓN is a local profile. AVSpeechSynthesisVoice exposes gender and
    // quality; never claim that the Fish Speech model has been installed.
    var orionVoice: AVSpeechSynthesisVoice? {
        let preferred = availableVoices.filter { $0.gender == .male }
        let choices = preferred.isEmpty ? availableVoices : preferred
        return choices.sorted { a, b in
            if (a.language == "pt-BR") != (b.language == "pt-BR") { return a.language == "pt-BR" }
            if a.quality.rawValue != b.quality.rawValue { return a.quality.rawValue > b.quality.rawValue }
            return a.name < b.name
        }.first
    }

    var orionDescription: String {
        guard let voice = orionVoice else { return "ORIÓN local: nenhuma voz portuguesa disponível." }
        let match = voice.gender == .male ? "aproximação masculina" : "alternativa sem correspondência masculina"
        return "ORIÓN local: \(voice.name) · \(voice.language) · \(match). Não é Fish Speech."
    }

    private func permissions(for token: Int) async -> Bool {
        let microphone = await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
        }
        guard token == generation, !Task.isCancelled else { return false }
        guard microphone else { fail("Microfone não autorizado. Verifique os Ajustes."); return false }
        let recognition = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
        }
        guard token == generation, !Task.isCancelled else { return false }
        guard recognition else { fail("Reconhecimento de fala não autorizado. Verifique os Ajustes."); return false }
        return true
    }

    func startListening() async {
        stopListening()
        stopSpeaking()
        errorMessage = nil
        transcript = ""
        let token = generation
        isStarting = true
        defer { if generation == token { isStarting = false } }
        guard await permissions(for: token), generation == token, !Task.isCancelled else { return }
        guard localRecognitionAvailable else {
            fail("Reconhecimento local em português indisponível neste dispositivo. Nenhum áudio foi enviado pela internet.")
            return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP])
            try session.setActive(true)
            let audioRequest = SFSpeechAudioBufferRecognitionRequest()
            audioRequest.shouldReportPartialResults = true
            audioRequest.requiresOnDeviceRecognition = true
            request = audioRequest
            let input = audioEngine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                stopListening()
                fail("Nenhuma entrada de áudio utilizável foi encontrada.")
                return
            }
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                audioRequest.append(buffer)
            }
            hasTap = true
            audioEngine.prepare()
            try audioEngine.start()
            guard let recognizer else {
                stopListening()
                fail("Reconhecedor indisponível.")
                return
            }
            isListening = true
            recognitionTask = recognizer.recognitionTask(with: audioRequest) { [weak self] result, error in
                // Copy only values before crossing the actor boundary.
                let text = result?.bestTranscription.formattedString
                let final = result?.isFinal ?? false
                let message = error?.localizedDescription
                Task { @MainActor [weak self] in
                    guard let self, self.generation == token, self.isListening else { return }
                    if let text, text != self.transcript {
                        self.transcript = text
                        self.scheduleSilenceCompletion(token: token)
                    }
                    if final {
                        self.finishTurn()
                    } else if let message {
                        self.stopListening()
                        self.fail("Reconhecimento: " + message)
                    }
                }
            }
            listenTimeout = Task { [weak self] in
                try? await Task.sleep(for: .seconds(50))
                guard !Task.isCancelled, let self, self.generation == token else { return }
                self.finishTurn()
            }
        } catch {
            stopListening()
            fail("Microfone: " + error.localizedDescription)
        }
    }

    private func scheduleSilenceCompletion(token: Int) {
        silenceTask?.cancel()
        guard !transcript.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        // Pause inferred from stability of recognition, not acoustic VAD.
        silenceTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(1800))
            guard !Task.isCancelled, let self, self.generation == token, self.isListening else { return }
            self.finishTurn()
        }
    }

    func finishTurn() {
        guard isListening else { return }
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        stopListening()
        guard !text.isEmpty else { fail("Nenhuma fala detectada."); return }
        onFinalTranscript?(text)
    }

    func stopListening() {
        generation += 1
        silenceTask?.cancel(); silenceTask = nil
        listenTimeout?.cancel(); listenTimeout = nil
        if audioEngine.isRunning { audioEngine.stop() }
        if hasTap { audioEngine.inputNode.removeTap(onBus: 0); hasTap = false }
        request?.endAudio()
        recognitionTask?.cancel(); recognitionTask = nil
        request = nil
        isStarting = false
        isListening = false
        if !isSpeaking { deactivateAudio() }
    }

    @discardableResult
    func speak(_ text: String, voiceIdentifier: String?, rate: Float) -> Bool {
        stopListening()
        stopSpeaking()
        errorMessage = nil
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { fail("Não há texto para falar."); return false }
        refreshVoices()
        let orion = voiceIdentifier == nil || voiceIdentifier?.isEmpty == true
        let chosen = orion ? orionVoice : availableVoices.first { $0.identifier == voiceIdentifier }
        guard let chosen else {
            fail("Nenhuma voz em português está disponível. Verifique as vozes do sistema.")
            return false
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .spokenAudio)
            try session.setActive(true)
        } catch {
            deactivateAudio()
            fail("Saída de áudio: " + error.localizedDescription)
            return false
        }
        let utterance = AVSpeechUtterance(string: String(trimmed.prefix(2200)))
        utterance.voice = chosen
        utterance.rate = min(max(rate, 0.4), 0.6)
        if orion { utterance.pitchMultiplier = 0.88 }
        activeUtterance = utterance
        isSpeaking = true
        synthesizer.speak(utterance)
        speechTimeout = Task { [weak self] in
            try? await Task.sleep(for: .seconds(90))
            guard !Task.isCancelled, let self, self.activeUtterance === utterance else { return }
            self.stopSpeaking()
            self.fail("A síntese não confirmou a conclusão. A resposta continua disponível em texto.")
        }
        return true
    }

    func stopSpeaking() {
        speechTimeout?.cancel(); speechTimeout = nil
        activeUtterance = nil
        synthesizer.stopSpeaking(at: .immediate)
        isSpeaking = false
        if !isListening { deactivateAudio() }
    }

    func clearTranscript() { transcript = "" }

    private func deactivateAudio() {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func fail(_ message: String) {
        errorMessage = message
        onFailure?(message)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.activeUtterance === utterance else { return }
            self.isSpeaking = true
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.activeUtterance === utterance else { return }
            self.speechTimeout?.cancel(); self.speechTimeout = nil
            self.activeUtterance = nil
            self.isSpeaking = false
            self.deactivateAudio()
            self.onSpeechFinished?()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.activeUtterance === utterance else { return }
            self.speechTimeout?.cancel(); self.speechTimeout = nil
            self.activeUtterance = nil
            self.isSpeaking = false
            self.deactivateAudio()
            self.fail("Síntese interrompida pelo sistema.")
        }
    }
}
