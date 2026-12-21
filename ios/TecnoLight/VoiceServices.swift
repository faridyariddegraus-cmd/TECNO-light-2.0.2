import Foundation
import Combine
import AVFoundation
import Speech

@MainActor
final class VoiceServices: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published var transcript = ""
    @Published var isListening = false
    @Published var isSpeaking = false
    @Published var errorMessage: String?
    @Published var availableVoices: [AVSpeechSynthesisVoice] = []

    var onFinalTranscript: ((String) -> Void)?
    var onSpeechFinished: (() -> Void)?
    private let synthesizer = AVSpeechSynthesizer()
    private let audioEngine = AVAudioEngine()
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "pt-BR"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var silenceTask: Task<Void, Never>?
    private var hasTap = false
    private var delivered = false
    private var generation = 0
    private var speechToken = 0
    private var activeSpeechToken: Int?
    private var completedSpeechToken: Int?
    private var silenceInterval: Duration = .milliseconds(1150)

    override init() {
        super.init()
        synthesizer.delegate = self
        availableVoices = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.lowercased().hasPrefix("pt")
        }
    }

    func requestPermissions() async -> Bool {
        let microphone = await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
        }
        let recognition = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
        }
        if !microphone || !recognition {
            errorMessage = "Autorize microfone e reconhecimento de fala nos Ajustes."
        }
        return microphone && recognition
    }

    func startListening() async {
        stopListening()
        guard await requestPermissions() else { return }
        guard recognizer?.isAvailable == true else {
            errorMessage = "Reconhecimento de fala indisponível."
            return
        }
        guard recognizer?.supportsOnDeviceRecognition == true else {
            errorMessage = "Reconhecimento local em português não disponível."
            return
        }
        stopSpeaking()
        errorMessage = nil
        transcript = ""
        delivered = false
        generation += 1
        let currentGeneration = generation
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
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                audioRequest.append(buffer)
            }
            hasTap = true
            audioEngine.prepare()
            try audioEngine.start()
            isListening = true
            recognitionTask = recognizer?.recognitionTask(with: audioRequest) { [weak self] result, error in
                Task { @MainActor [weak self] in
                    guard let self, self.generation == currentGeneration, !self.delivered else { return }
                    if let result {
                        let text = result.bestTranscription.formattedString
                        if text != self.transcript {
                            self.transcript = text
                            self.scheduleSilenceCompletion(generation: currentGeneration)
                        }
                        if result.isFinal { self.finishTurn() }
                    }
                    if let error, !self.delivered {
                        self.errorMessage = error.localizedDescription
                        self.stopListening()
                    }
                }
            }
        } catch {
            errorMessage = error.localizedDescription
            stopListening()
        }
    }

    private func scheduleSilenceCompletion(generation expected: Int) {
        silenceTask?.cancel()
        guard !transcript.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        silenceTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(1150))
            guard !Task.isCancelled else { return }
            guard let self, self.generation == expected, self.isListening else { return }
            self.finishTurn()
        }
    }

    func finishTurn() {
        guard isListening, !delivered else { return }
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        delivered = true
        stopListening()
        if !text.isEmpty { onFinalTranscript?(text) }
    }

    func stopListening() {
        generation += 1
        silenceTask?.cancel()
        silenceTask = nil
        if audioEngine.isRunning { audioEngine.stop() }
        if hasTap {
            audioEngine.inputNode.removeTap(onBus: 0)
            hasTap = false
        }
        request?.endAudio()
        recognitionTask?.cancel()
        recognitionTask = nil
        request = nil
        isListening = false
    }

    func speak(_ text: String, voiceIdentifier: String?, rate: Float) {
        stopSpeaking()
        speechToken += 1
        activeSpeechToken = speechToken
        completedSpeechToken = nil
        let utterance = AVSpeechUtterance(string: text)
        if let voiceIdentifier { utterance.voice = AVSpeechSynthesisVoice(identifier: voiceIdentifier) }
        if utterance.voice == nil { utterance.voice = AVSpeechSynthesisVoice(language: "pt-BR") }
        utterance.rate = rate
        synthesizer.speak(utterance)
    }

    func stopSpeaking() {
        activeSpeechToken = nil
        synthesizer.stopSpeaking(at: .immediate)
        isSpeaking = false
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = true }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            guard let token = self.activeSpeechToken, token != self.completedSpeechToken else { return }
            self.completedSpeechToken = token
            self.activeSpeechToken = nil
            self.isSpeaking = false
            self.onSpeechFinished?()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = false }
    }
}
