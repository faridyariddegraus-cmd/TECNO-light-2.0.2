import SwiftUI

@main
struct TecnoLightApp: App {
    @StateObject private var assistant = AssistantController()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(assistant)
        }
    }
}
