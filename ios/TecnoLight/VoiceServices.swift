import Foundation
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
    private let speech = AVSpeechSynthesizer()
    private let audioEngine = AVAudioEngine()
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "pt-BR"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var finalDelivered = false

    override init() {
        super.init()
        speech.delegate = self
        availableVoices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("pt") }
    }

    func requestPermissions() async -> Bool {
        let mic = await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { granted in
                continuation.resume(returning: granted)
            }
        }
        let speechPermission = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status == .authorized)
            }
        }
        if !mic || !speechPermission { errorMessage = "Autorize microfone e reconhecimento de fala nos Ajustes." }
        return mic && speechPermission
    }

    func startListening() async {
        stopListening()
        guard await requestPermissions() else { return }
        guard recognizer?.isAvailable == true else {
            errorMessage = "Reconhecimento de fala indisponível no momento."
            return
        }
        speech.stopSpeaking(at: .immediate)
        transcript = ""
        finalDelivered = false
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP])
            try session.setActive(true)
            let req = SFSpeechAudioBufferRecognitionRequest()
            req.shouldReportPartialResults = true
            req.requiresOnDeviceRecognition = true
            guard recognizer?.supportsOnDeviceRecognition == true else {
                errorMessage = "Reconhecimento offline em português não disponível neste dispositivo."
                return
            }
            request = req
            let input = audioEngine.inputNode
            let format = input.outputFormat(forBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                req.append(buffer)
            }
            audioEngine.prepare()
            try audioEngine.start()
            isListening = true
            task = recognizer?.recognitionTask(with: req) { [weak self] result, error in
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    if let result {
                        self.transcript = result.bestTranscription.formattedString
                        if result.isFinal && !self.finalDelivered {
                            self.finalDelivered = true
                            let text = self.transcript
                            self.stopListening()
                            if !text.isEmpty { self.onFinalTranscript?(text) }
                        }
                    }
                    if let error, !self.finalDelivered {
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

    func finishTurn() {
        guard isListening else { return }
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        finalDelivered = true
        stopListening()
        if !text.isEmpty { onFinalTranscript?(text) }
    }

    func stopListening() {
        if audioEngine.isRunning { audioEngine.stop() }
        audioEngine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        task = nil
        request = nil
        isListening = false
    }

    func speak(_ text: String, voiceIdentifier: String?, rate: Float) {
        speech.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        if let voiceIdentifier { utterance.voice = AVSpeechSynthesisVoice(identifier: voiceIdentifier) }
        if utterance.voice == nil { utterance.voice = AVSpeechSynthesisVoice(language: "pt-BR") }
        utterance.rate = rate
        speech.speak(utterance)
    }

    func stopSpeaking() {
        speech.stopSpeaking(at: .immediate)
        isSpeaking = false
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = true }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = false }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = false }
    }
}
