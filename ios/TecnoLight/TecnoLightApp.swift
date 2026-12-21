import SwiftUI

@main
@MainActor
struct TecnoLightApp: App {
    @StateObject private var assistant = AssistantController()

    var body: some Scene {
        WindowGroup {
            ContentView(assistant: assistant, voice: assistant.voice)
        }
    }
}
