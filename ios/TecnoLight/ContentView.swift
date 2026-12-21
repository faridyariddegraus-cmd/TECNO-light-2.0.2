import SwiftUI
import AVFoundation
import UIKit

@MainActor
struct ContentView: View {
    @ObservedObject var assistant: AssistantController
    @ObservedObject var voice: VoiceServices
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var typedText = ""
    @State private var animate = false

    private var operationActive: Bool {
        assistant.isProcessing || assistant.automaticListening || voice.isListening || voice.isSpeaking || voice.isStarting
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    orb
                    Text(assistant.status)
                        .font(.subheadline.weight(.semibold))
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.cyan)
                        .accessibilityLabel("Estado: " + assistant.status)

                    HStack {
                        Button(voice.isSpeaking ? "Interromper e falar" : "Conversar", systemImage: "mic.fill") {
                            Task { await assistant.startListening(transcriptionOnly: false, continuous: true) }
                        }
                        .buttonStyle(.borderedProminent)
                        // A speaking response is interruptible with this button.
                        // Refresh availability on tap rather than trapping the
                        // user behind a disabled button when the model is loading.
                        .disabled(assistant.isProcessing || voice.isStarting || voice.isListening)
                        Button("Parar", systemImage: "stop.fill") { assistant.stop() }
                            .buttonStyle(.bordered)
                            .disabled(!operationActive)
                    }
                    HStack {
                        Button("Transcrever", systemImage: "waveform") {
                            Task { await assistant.startListening(transcriptionOnly: true) }
                        }
                        .disabled(operationActive)
                        Button("Concluir fala") { voice.finishTurn() }
                            .disabled(!voice.isListening || voice.isFinalizing)
                    }
                    .buttonStyle(.bordered)
                    Text("Conversar reabre a escuta após cada resposta. Diga “parar” ou toque em Parar para encerrar. Toque em Interromper e falar para cortar a voz.")
                        .font(.caption).foregroundStyle(.secondary)
                    if voice.permissionNeedsSettings {
                        Button("Abrir Ajustes do TECNO", systemImage: "gearshape") {
                            guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
                            UIApplication.shared.open(url)
                        }
                        .buttonStyle(.bordered)
                    }
                    if !assistant.voiceNotice.isEmpty {
                        Text(assistant.voiceNotice).font(.caption).foregroundStyle(.orange)
                    }
                    Button("Ouvir teste de voz", systemImage: "speaker.wave.2") { assistant.previewVoice() }
                        .buttonStyle(.bordered)
                        .disabled(operationActive)

                    VStack(alignment: .leading, spacing: 12) {
                        Text("Mensagem").font(.headline)
                        TextField("Digite uma mensagem", text: $typedText, axis: .vertical)
                            .textFieldStyle(.roundedBorder)
                            .lineLimit(2...5)
                        Button("Enviar mensagem", systemImage: "arrow.up.circle") {
                            assistant.submit(typedText)
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(assistant.isProcessing || typedText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        if !voice.transcript.isEmpty {
                            Text("Transcrição ao vivo").font(.caption.bold())
                            Text(voice.transcript).textSelection(.enabled)
                            Button("Usar transcrição na mensagem") { typedText = voice.transcript }
                                .disabled(voice.isListening)
                        }
                        if !assistant.lastUserText.isEmpty {
                            Text("Última entrada").font(.caption.bold())
                            Text(assistant.lastUserText).textSelection(.enabled)
                        }
                        if !assistant.response.isEmpty {
                            Text("TECNO").font(.headline).foregroundStyle(.cyan)
                            if !assistant.responseSource.isEmpty {
                                Text(assistant.responseSource).font(.caption).foregroundStyle(.secondary)
                            }
                            Text(assistant.response).textSelection(.enabled)
                            HStack {
                                Button("Ouvir novamente", systemImage: "speaker.wave.2") {
                                    assistant.previewVoice(assistant.response)
                                }
                                .disabled(operationActive)
                                Button("Copiar", systemImage: "doc.on.doc") {
                                    UIPasteboard.general.string = assistant.response
                                }
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
                    .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 16))

                    DisclosureGroup("Inteligência e agentes") {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Apple Foundation Models · local").font(.headline)
                            Text(assistant.modelStatus.message).font(.subheadline)
                            if assistant.modelTestPassed {
                                Label("Geração local confirmada nesta sessão", systemImage: "checkmark.circle.fill")
                                    .foregroundStyle(.green)
                            }
                            Button("Verificar disponibilidade") { assistant.refreshAvailability() }
                                .disabled(operationActive)
                            Button("Autoteste da IA") { assistant.testModel() }
                                .disabled(operationActive || !assistant.modelStatus.available)
                            Picker("Perfil consultivo", selection: Binding(get: { assistant.selectedAgent }, set: { assistant.setAgent($0) })) {
                                ForEach(AgentProfile.allCases) { agent in
                                    Text(agent.rawValue).tag(agent)
                                }
                            }
                            .disabled(operationActive)
                            Text(assistant.selectedAgent.role)
                            Text("Os perfis compartilham o modelo Apple e mantêm contextos separados. Não executam ações externas.")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding()
                    .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 16))

                    DisclosureGroup("Voz e diagnóstico") {
                        VStack(alignment: .leading, spacing: 12) {
                            Picker("Voz em português", selection: Binding(get: { assistant.selectedVoice }, set: { assistant.setVoice($0) })) {
                                Text("ORIÓN · perfil local").tag("")
                                ForEach(voice.availableVoices, id: \.identifier) { voice in
                                    Text("\(voice.name) — \(voice.language)").tag(voice.identifier)
                                }
                            }
                            .disabled(operationActive)
                            Slider(value: Binding(get: { Double(assistant.voiceRate) }, set: { assistant.setRate(Float($0)) }), in: 0.4...0.6) {
                                Text("Velocidade da fala")
                            }
                            .disabled(operationActive)
                            Toggle("Falar respostas", isOn: $assistant.speakAnswers)
                                .disabled(operationActive)
                            Text(voice.orionDescription).font(.caption).foregroundStyle(.secondary)
                            Button("Ouvir amostra") { assistant.previewVoice() }
                                .disabled(operationActive)
                            Button("Atualizar vozes") { assistant.refreshVoiceSelection() }
                                .disabled(operationActive)
                            Text("Vozes em português detectadas: \(voice.availableVoices.count)")
                            Text("Reconhecimento local: \(voice.localRecognitionAvailable ? "detectado" : "indisponível ou não confirmado")")
                            if let error = voice.errorMessage { Text(error).foregroundStyle(.orange) }
                            Text("Reconhecimento exclusivamente local. A síntese usa vozes do sistema instaladas; valide o som e o modo avião no aparelho.")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding()
                    .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 16))

                    DisclosureGroup("Memória local · NMENOS") {
                        VStack(alignment: .leading, spacing: 12) {
                            Toggle("Guardar contexto de conversa", isOn: Binding(get: { assistant.rememberConversations }, set: { assistant.setRememberConversations($0) }))
                                .disabled(operationActive)
                            Text("Opcional. Até 12 trechos de conversas por 7 dias, protegidos pelo iOS e sem backup automático. Nenhum áudio é armazenado.")
                                .font(.caption).foregroundStyle(.secondary)
                            if !assistant.memoryNotice.isEmpty {
                                Text(assistant.memoryNotice).font(.caption).foregroundStyle(.orange)
                            }
                            ForEach(assistant.memoryEntries) { entry in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(entry.agent + " · " + entry.date.formatted(date: .abbreviated, time: .shortened)).font(.caption).foregroundStyle(.secondary)
                                    Text(entry.user).font(.subheadline.bold())
                                    Text(entry.answer).font(.caption)
                                    Button("Excluir trecho", role: .destructive) { assistant.removeMemory(entry.id) }
                                        .disabled(operationActive || !assistant.rememberConversations)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                Divider()
                            }
                            Button("Apagar memória gravada", role: .destructive) { assistant.clearMemory() }
                                .disabled(operationActive)
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding()
                    .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 16))

                    Button("Nova conversa", role: .destructive) {
                        assistant.reset()
                        typedText = ""
                    }
                    .buttonStyle(.bordered)
                    Text("Nova conversa limpa o contexto da sessão. A memória gravada, se ativada, pode ser apagada no painel NMENOS. Não há sincronização nem acesso a aplicativos externos.")
                        .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                .padding()
                .frame(maxWidth: 650)
                .frame(maxWidth: .infinity)
            }
            .background(Color(red: 0.025, green: 0.08, blue: 0.12))
            .navigationTitle("TECNO LIGHT · iOS")
        }
        .preferredColorScheme(.dark)
        .tint(.cyan)
        .onAppear { assistant.prepareOnOpen(); animate = true }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { assistant.prepareOnOpen() }
            else if phase == .background { assistant.stop() }
        }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            // Apple Intelligence may still be downloading on launch.
            // Recheck while active only; do not generate or open the mic.
            while !assistant.modelStatus.available && !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(4)) }
                catch { break }
                guard !Task.isCancelled, scenePhase == .active else { break }
                if !operationActive { assistant.prepareOnOpen() }
            }
        }
    }

    private var orb: some View {
        ZStack {
            Circle().stroke(.cyan.opacity(0.2), lineWidth: 1).frame(width: 190, height: 190)
            Circle().stroke(.cyan.opacity(0.35), style: StrokeStyle(lineWidth: 1, dash: [6, 10]))
                .frame(width: 172, height: 172)
                .rotationEffect(.degrees(animate && operationActive && !reduceMotion ? 360 : 0))
                .animation(operationActive && !reduceMotion ? .linear(duration: 12).repeatForever(autoreverses: false) : .default, value: operationActive)
            Circle().fill(RadialGradient(colors: [.white, .cyan, Color(red: 0.03, green: 0.27, blue: 0.39)], center: .topLeading, startRadius: 2, endRadius: 145))
                .frame(width: 142, height: 142)
                .shadow(color: .cyan.opacity(operationActive ? 0.75 : 0.35), radius: operationActive ? 28 : 12)
                .scaleEffect(operationActive && !reduceMotion ? 1.07 : 1)
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.6), value: operationActive)
        }
        .accessibilityHidden(true)
    }
}
