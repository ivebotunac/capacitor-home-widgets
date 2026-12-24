// Part of the plugin, and copied into the widget target by capacitor-home-widgets; edits to the copy are overwritten.
import Foundation
import WidgetKit

enum HomeWidgets {
    /// Something a person can choose for a widget, from `choices` in the snapshot.
    struct Choice: Decodable, Hashable {
        let id: String
        let title: String
    }

    /// A tap that waits for the app.
    struct Action {
        let id: String
        let name: String
        let data: [String: Any]
        let at: String
    }

    enum Problem: LocalizedError {
        case noAppGroup
        case notJSON

        var errorDescription: String? {
            switch self {
            case .noAppGroup: return "No App Group. Run: npx capacitor-home-widgets doctor"
            case .notJSON: return "The data of an action must be JSON"
            }
        }
    }

    static let limit = 200
    static let group = Bundle.main.object(forInfoDictionaryKey: "HomeWidgetsAppGroup") as? String
    static let container = group.flatMap {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0)
    }

    /// The snapshot the app wrote, or nil without one or when it does not decode.
    static func snapshot<Snapshot: Decodable>(_ type: Snapshot.Type = Snapshot.self, in folder: URL? = container) -> Snapshot? {
        guard let folder, let data = try? Data(contentsOf: file(in: folder)) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    /// What the snapshot offers to choose from for a widget of this kind.
    static func choices(_ kind: String, in folder: URL? = container) -> [Choice] {
        struct Offer: Decodable {
            let choices: [String: [Choice]]
        }
        return snapshot(Offer.self, in: folder)?.choices[kind] ?? []
    }

    /// Now, then every coming midnight and given hour: timeline entries that turn with no app running.
    static func dates(from now: Date = Date(), hours: [Int] = [], days: Int = 4, calendar: Calendar = .current) -> [Date] {
        var dates = [now]
        for offset in 0..<days {
            guard let day = calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: now)) else { continue }
            for hour in Set(hours + [0]).sorted() {
                if let date = calendar.date(bySettingHour: hour, minute: 0, second: 0, of: day), date > now {
                    dates.append(date)
                }
            }
        }
        return dates
    }

    /// Keeps a tap until the app takes it. Call it from the AppIntent of a button.
    static func record(_ name: String, _ data: [String: Any] = [:], in folder: URL? = container) throws {
        guard let folder else { throw Problem.noAppGroup }
        guard JSONSerialization.isValidJSONObject(data) else { throw Problem.notJSON }
        let now = Date()
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        format.timeZone = .current
        let body = try JSONSerialization.data(withJSONObject: ["name": name, "data": data, "at": format.string(from: now)])
        // One file per tap and no lock: iOS kills an app suspended while it holds one in the App Group
        let actions = actionsFolder(in: folder)
        try FileManager.default.createDirectory(at: actions, withIntermediateDirectories: true)
        // Never before a tap that already waits, so the order holds when the clock is set back
        let last = try ids(in: folder).last.flatMap { Int64($0.prefix(17)) } ?? 0
        let moment = max(Int64(now.timeIntervalSince1970 * 1_000_000), last + 1)
        let id = String(format: "%017lld-", moment) + UUID().uuidString
        let part = actions.appendingPathComponent(id + ".part")
        try body.write(to: part, options: [.completeFileProtectionUntilFirstUserAuthentication])
        try FileManager.default.moveItem(at: part, to: actionFile(id, in: folder))
        for old in try ids(in: folder).dropLast(limit) { try delete(old, in: folder) }
        if let actionNotification {
            CFNotificationCenterPostNotification(
                CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(actionNotification), nil, nil, true)
        }
        // By itself the system redraws only the widget that was tapped
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// The taps the app has not taken yet, oldest first.
    static func actions() -> [Action] {
        guard let container else { return [] }
        return (try? readActions(in: container)) ?? []
    }

    static func readActions(in folder: URL) throws -> [Action] {
        dropLeftovers(in: folder)
        return try ids(in: folder).compactMap { id in
            // Taken since the folder was listed, or locked away until the phone's first unlock
            guard let body = try? Data(contentsOf: actionFile(id, in: folder)) else { return nil }
            guard let action = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any],
                  let name = action["name"] as? String,
                  let data = action["data"] as? [String: Any],
                  let at = action["at"] as? String
            else {
                // Damaged, and it will never read better
                try delete(id, in: folder)
                return nil
            }
            return Action(id: id, name: name, data: data, at: at)
        }
    }

    static func removeActions(_ taken: [String], in folder: URL) throws {
        for id in try ids(in: folder) where taken.contains(id) { try delete(id, in: folder) }
    }

    /// Drops the snapshot and the taps that wait.
    static func clear(in folder: URL) throws {
        if FileManager.default.fileExists(atPath: file(in: folder).path) {
            try FileManager.default.removeItem(at: file(in: folder))
        }
        for id in try ids(in: folder) { try delete(id, in: folder) }
    }

    static func file(in folder: URL) -> URL {
        folder.appendingPathComponent("home-widgets.json")
    }

    /// Tells a running app, in its own process, that a tap waits.
    static let actionNotification = group.map { "\($0).home-widgets.action" as CFString }

    private static func actionsFolder(in folder: URL) -> URL {
        folder.appendingPathComponent("home-widgets-actions", isDirectory: true)
    }

    private static func actionFile(_ id: String, in folder: URL) -> URL {
        actionsFolder(in: folder).appendingPathComponent(id + ".json")
    }

    private static func ids(in folder: URL) throws -> [String] {
        let actions = actionsFolder(in: folder)
        guard FileManager.default.fileExists(atPath: actions.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(atPath: actions.path)
            .filter { $0.hasSuffix(".json") }
            .map { String($0.dropLast(5)) }
            .sorted()
    }

    /// What a process killed in the middle of a write left behind; a younger one may still be written.
    private static func dropLeftovers(in folder: URL) {
        let files = try? FileManager.default.contentsOfDirectory(at: actionsFolder(in: folder), includingPropertiesForKeys: nil)
        // The age is in the name: Apple wants a declared reason from every app that reads a file's date
        let hourAgo = Int64(Date(timeIntervalSinceNow: -3600).timeIntervalSince1970 * 1_000_000)
        for file in files ?? [] where file.pathExtension == "part" {
            if let written = Int64(file.lastPathComponent.prefix(17)), written < hourAgo {
                try? FileManager.default.removeItem(at: file)
            }
        }
    }

    private static func delete(_ id: String, in folder: URL) throws {
        do {
            try FileManager.default.removeItem(at: actionFile(id, in: folder))
        } catch CocoaError.fileNoSuchFile {
            // The other process was first
        }
    }
}
