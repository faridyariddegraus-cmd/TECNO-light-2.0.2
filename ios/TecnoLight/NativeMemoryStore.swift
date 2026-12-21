import Foundation

// NMENOS native: explicit opt-in, bounded text-only memory. Never stores audio.
struct RememberedTurn: Codable, Identifiable {
    let id: UUID
    let date: Date
    let agent: String
    let user: String
    let answer: String

    init(agent: String, user: String, answer: String) {
        self.id = UUID()
        self.date = Date()
        self.agent = agent
        self.user = String(user.prefix(240))
        self.answer = String(answer.prefix(360))
    }
}

struct NativeMemoryStore {
    private let manager = FileManager.default
    private let maximumEntries = 12
    private let retention: TimeInterval = 7 * 24 * 60 * 60

    private func location(create: Bool) throws -> URL {
        let parent = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: create)
        var dir = parent.appendingPathComponent("TecnoPrivateMemory", isDirectory: true)
        if create {
            try manager.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try dir.setResourceValues(values)
        }
        return dir.appendingPathComponent("turns-v1.json", isDirectory: false)
    }

    func retained(_ entries: [RememberedTurn], now: Date = Date()) -> [RememberedTurn] {
        Array(entries.filter { $0.date <= now && now.timeIntervalSince($0.date) <= retention }.sorted { $0.date > $1.date }.prefix(maximumEntries))
    }

    func read() throws -> [RememberedTurn] {
        let url = try location(create: true)
        guard manager.fileExists(atPath: url.path) else { return [] }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 100_000 else { throw CocoaError(.fileReadCorruptFile) }
        let decoded = try JSONDecoder().decode([RememberedTurn].self, from: Data(contentsOf: url))
        let entries = retained(decoded)
        if entries.count != decoded.count { try write(entries) }
        return entries
    }

    func write(_ entries: [RememberedTurn]) throws {
        let url = try location(create: true)
        let data = try JSONEncoder().encode(retained(entries))
        // iOS Data Protection; inaccessible while locked, no automatic cloud backup.
        try data.write(to: url, options: [.atomic, .completeFileProtection])
    }

    func clear() throws {
        let url = try location(create: true)
        if manager.fileExists(atPath: url.path) { try manager.removeItem(at: url) }
    }
}
