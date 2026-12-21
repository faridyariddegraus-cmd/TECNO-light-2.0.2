import Foundation
import Combine
import AVFoundation
import Speech

@MainActor
final class VoiceServices: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published private(set) var transcript = ""
    @Published private(set) var isListening = false
    @Published private(set) var isStarting = false
    @Published private(set) var isFinalizing = false
    @Published private(set) var isSpeaking = false
    @Published private(set) var errorMessage: String?
    @Published private(set) var availableVoices: [AVSpeechSynthesisVoice] = []

    var onFinalTranscript: ((String) -> Void)?
    var onSpeechFinished: (() -> Void)?
    var onSpeechStarted: (() -> Void)?
    var onFailure: ((String) -> Void)?
    var onFinalizing: (() -> Void)?
    var onInterruption: ((String) -> Void)?
    private let synthesizer = AVSpeechSynthesizer()
    private let audioEngine = AVAudioEngine()
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "pt-BR"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var silenceTask: Task<Void, Never>?
    private var listenTimeout: Task<Void, Never>?
    private var finalizationTimeout: Task<Void, Never>?
    private var speechTimeout: Task<Void, Never>?
    private var speechStartTimeout: Task<Void, Never>?
    private var audioSessionActive = false
    private var hasTap = false
    private var generation = 0
    private var activeUtterance: AVSpeechUtterance?

    override init() {
        super.init()
        synthesizer.delegate = self
        synthesizer.usesApplicationAudioSession = true
        NotificationCenter.default.addObserver(self, selector: #selector(audioInterrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(audioRouteChanged(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
        refreshVoices()
    }

    var localRecognitionAvailable: Bool {
        recognizer?.isAvailable == true && recognizer?.supportsOnDeviceRecognition == true
    }

    var permissionNeedsSettings: Bool {
        AVAudioApplication.shared.recordPermission == .denied ||
        SFSpeechRecognizer.authorizationStatus() == .denied
    }

    func refreshVoices() {
        // Some device/OS combinations expose the language default without
        // listing it in speechVoices(). Try that actual system voice as a fallback.
        var voices = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.lowercased().hasPrefix("pt")
        }
        if let defaultVoice = AVSpeechSynthesisVoice(language: "pt-BR"),
           !voices.contains(where: { $0.identifier == defaultVoice.identifier }) {
            voices.append(defaultVoice)
        }
        availableVoices = voices.sorted { a, b in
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
        let match = voice.gender == .male ? "voz masculina" : "alternativa sem correspondência masculina"
        let quality: String
        switch voice.quality {
        case .premium: quality = "premium"
        case .enhanced: quality = "aprimorada"
        default: quality = "padrão"
        }
        return "ORIÓN local: \(voice.name) · \(voice.language) · \(match) · \(quality). Voz do sistema; ouça a amostra para verificar a qualidade."
    }

    private func permissions(for token: Int) async -> Bool {
        let microphone: Bool
        switch AVAudioApplication.shared.recordPermission {
        case .granted: microphone = true
        case .denied: microphone = false
        case .undetermined:
            microphone = await withCheckedContinuation { continuation in
                AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
            }
        @unknown default: microphone = false
        }
        guard token == generation, !Task.isCancelled else { return false }
        guard microphone else { fail("Microfone não autorizado. Permita o acesso nos Ajustes do TECNO."); return false }
        let recognition: Bool
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: recognition = true
        case .notDetermined:
            recognition = await withCheckedContinuation { continuation in
                SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
            }
        case .denied, .restricted: recognition = false
        @unknown default: recognition = false
        }
        guard token == generation, !Task.isCancelled else { return false }
        guard recognition else { fail("Reconhecimento de fala não autorizado. Permita o acesso nos Ajustes do TECNO."); return false }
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
            audioSessionActive = true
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
                    if let text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, text != self.transcript {
                        self.transcript = text
                        if !self.isFinalizing { self.scheduleSilenceCompletion(token: token) }
                    }
                    if final {
                        self.completeTurn(token: token)
                    } else if let message {
                        // A finalization error can happen after the audio has
                        // ended: retain the best available transcript instead
                        // of discarding the statement. Live errors are explicit.
                        if self.isFinalizing && !self.transcript.isEmpty {
                            self.completeTurn(token: token)
                        } else {
                            self.stopListening()
                            self.fail("Reconhecimento: " + message)
                        }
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
            try? await Task.sleep(for: .milliseconds(2000))
            guard !Task.isCancelled, let self, self.generation == token, self.isListening else { return }
            self.finishTurn()
        }
    }

    // Close the microphone cleanly but give Speech a short window to deliver
    // its final transcription. Previously cancel() discarded that final result.
    func finishTurn() {
        guard isListening, !isFinalizing else { return }
        let token = generation
        isFinalizing = true
        onFinalizing?()
        silenceTask?.cancel(); silenceTask = nil
        listenTimeout?.cancel(); listenTimeout = nil
        stopCapture()
        request?.endAudio()
        finalizationTimeout = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(1200))
            guard !Task.isCancelled else { return }
            self?.completeTurn(token: token)
        }
    }

    private func completeTurn(token: Int) {
        guard generation == token, isListening else { return }
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        stopListening()
        guard !text.isEmpty else { fail("Nenhuma fala detectada. Toque em Conversar para tentar de novo."); return }
        onFinalTranscript?(text)
    }

    private func stopCapture() {
        if audioEngine.isRunning { audioEngine.stop() }
        if hasTap { audioEngine.inputNode.removeTap(onBus: 0); hasTap = false }
    }

    func stopListening() {
        generation += 1
        silenceTask?.cancel(); silenceTask = nil
        listenTimeout?.cancel(); listenTimeout = nil
        finalizationTimeout?.cancel(); finalizationTimeout = nil
        stopCapture()
        if !isFinalizing { request?.endAudio() }
        recognitionTask?.cancel(); recognitionTask = nil
        request = nil
        isStarting = false
        isFinalizing = false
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
        let explicitVoice = availableVoices.first { $0.identifier == voiceIdentifier }
        let chosen = orion ? orionVoice : (explicitVoice ?? orionVoice)
        guard let chosen else {
            fail("Nenhuma voz em português está disponível. Verifique as vozes do sistema.")
            return false
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .spokenAudio)
            try session.setActive(true)
            audioSessionActive = true
        } catch {
            deactivateAudio()
            fail("Saída de áudio: " + error.localizedDescription)
            return false
        }
        let utterance = AVSpeechUtterance(string: String(trimmed.prefix(2200)))
        utterance.voice = chosen
        utterance.rate = min(max(rate, 0.4), 0.6)
        if orion || explicitVoice == nil { utterance.pitchMultiplier = 0.88 }
        activeUtterance = utterance
        isSpeaking = true
        synthesizer.speak(utterance)
        speechStartTimeout = Task { [weak self] in
            try? await Task.sleep(for: .seconds(7))
            guard !Task.isCancelled, let self, self.activeUtterance === utterance else { return }
            self.stopSpeaking()
            self.fail("O sistema não iniciou a voz. Confira volume, saída de áudio ou outra voz nos Ajustes.")
        }
        speechTimeout = Task { [weak self] in
            try? await Task.sleep(for: .seconds(90))
            guard !Task.isCancelled, let self, self.activeUtterance === utterance else { return }
            self.stopSpeaking()
            self.fail("A síntese não confirmou a conclusão. A resposta continua disponível em texto.")
        }
        return true
    }

    func stopSpeaking() {
        speechStartTimeout?.cancel(); speechStartTimeout = nil
        speechTimeout?.cancel(); speechTimeout = nil
        activeUtterance = nil
        synthesizer.stopSpeaking(at: .immediate)
        isSpeaking = false
        if !isListening { deactivateAudio() }
    }

    func clearTranscript() { transcript = "" }

    private func deactivateAudio() {
        guard audioSessionActive else { return }
        audioSessionActive = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func fail(_ message: String) {
        errorMessage = message
        onFailure?(message)
    }

    // A call, alert, or disconnected headset must not silently resume the mic
    // or move a private spoken answer to the loudspeaker.
    @objc nonisolated private func audioInterrupted(_ notification: Notification) {
        guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
        Task { @MainActor [weak self] in
            self?.interruptAudio("Áudio interrompido pelo sistema. Toque em Conversar quando puder continuar.")
        }
    }

    @objc nonisolated private func audioRouteChanged(_ notification: Notification) {
        guard let raw = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable else { return }
        Task { @MainActor [weak self] in
            self?.interruptAudio("A saída de áudio foi desconectada. Toque em Conversar para continuar.")
        }
    }

    private func interruptAudio(_ message: String) {
        guard isStarting || isListening || isSpeaking || isFinalizing else { return }
        stopListening()
        stopSpeaking()
        errorMessage = message
        onInterruption?(message)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.activeUtterance === utterance else { return }
            self.speechStartTimeout?.cancel(); self.speechStartTimeout = nil
            self.isSpeaking = true
            self.onSpeechStarted?()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.activeUtterance === utterance else { return }
            self.speechStartTimeout?.cancel(); self.speechStartTimeout = nil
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
            self.speechStartTimeout?.cancel(); self.speechStartTimeout = nil
            self.speechTimeout?.cancel(); self.speechTimeout = nil
            self.activeUtterance = nil
            self.isSpeaking = false
            self.deactivateAudio()
            self.fail("Síntese interrompida pelo sistema.")
        }
    }
}
