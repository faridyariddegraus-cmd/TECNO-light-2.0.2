import SwiftUI
import AVFoundation

struct ContentView: View {
    @EnvironmentObject private var assistant: AssistantController
    @State private var typedText = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 22) {
                    Circle()
                        .fill(RadialGradient(colors: [.cyan.opacity(0.9), .blue.opacity(0.7), .black], center: .topLeading, startRadius: 5, endRadius: 120))
                        .frame(width: 160, height: 160)
                        .shadow(color: .cyan.opacity(0.5), radius: assistant.voice.isListening ? 32 : 16)
                        .scaleEffect(assistant.voice.isListening ? 1.06 : 1)
                        .animation(.easeInOut(duration: 0.7), value: assistant.voice.isListening)
                        .accessibilityLabel("Orbe de status do TECNO")
                    Text(assistant.status).font(.headline)
                    VStack(alignment: .leading) {
                        Text("Motor de inteligência").font(.headline)
                        Picker("Motor de IA", selection: $assistant.selectedEngine) {
                            ForEach(assistant.engines, id: \.id) { engine in
                                Text(engine.name + (engine.available ? "" : " (indisponível)"))
                                    .tag(engine.id)
                                    .disabled(!engine.available)
                            }
                        }
                        .pickerStyle(.menu)
                        ForEach(assistant.engines, id: \.id) { engine in
                            Text("\(engine.name): \(engine.reason)").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    VStack(alignment: .leading) {
                        Text("Voz do TECNO").font(.headline)
                        Picker("Voz", selection: Binding(get: { assistant.selectedVoice }, set: { assistant.setVoice($0) })) {
                            Text("Padrão do sistema").tag("")
                            ForEach(assistant.voice.availableVoices, id: \.identifier) { voice in
                                Text("\(voice.name) — \(voice.language)").tag(voice.identifier)
                            }
                        }
                        Slider(value: Binding(get: { Double(assistant.voiceRate) }, set: { assistant.setRate(Float($0)) }), in: 0.4...0.6)
                        Button("Ouvir amostra") {
                            assistant.voice.speak("Olá. Sou o TECNO LIGHT. Como posso ajudar?", voiceIdentifier: assistant.selectedVoice.isEmpty ? nil : assistant.selectedVoice, rate: assistant.voiceRate)
                        }
                    }
                    HStack {
                        Button("Iniciar conversa contínua") { Task { await assistant.startConversation() } }
                            .buttonStyle(.borderedProminent)
                        Button("Concluir fala") { assistant.voice.finishTurn() }
                            .buttonStyle(.bordered)
                        Button("Parar") { assistant.stop() }
                            .buttonStyle(.bordered)
                    }
                    Button("Interromper resposta e falar") { Task { await assistant.interruptAndListen() } }
                        .buttonStyle(.borderedProminent)
                    Text(assistant.automaticListening ? "Modo contínuo ativo: a escuta reinicia depois da resposta falada." : "Modo contínuo desligado.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    TextField("Ou digite uma mensagem", text: $typedText)
                        .textFieldStyle(.roundedBorder)
                        .onSubmit {
                            assistant.submit(typedText)
                            typedText = ""
                        }
                    if !assistant.voice.transcript.isEmpty {
                        Text("Você: \(assistant.voice.transcript)").frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if !assistant.response.isEmpty {
                        Text("TECNO: \(assistant.response)").frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if let error = assistant.voice.errorMessage {
                        Text(error).foregroundStyle(.orange)
                    }
                    Button("Nova conversa") { assistant.reset() }
                }
                .padding()
            }
            .navigationTitle("TECNO LIGHT 2.0.2")
        }
        .preferredColorScheme(.dark)
    }
}
