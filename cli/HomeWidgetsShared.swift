// Copied into the widget target by capacitor-home-widgets; edits here are overwritten.
import Foundation

enum HomeWidgets {
    /// The snapshot the app wrote, or nil without one or when it does not decode.
    static func snapshot<Snapshot: Decodable>(_ type: Snapshot.Type = Snapshot.self) -> Snapshot? {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "HomeWidgetsAppGroup") as? String,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
              let data = try? Data(contentsOf: container.appendingPathComponent("home-widgets.json"))
        else { return nil }
        return try? JSONDecoder().decode(type, from: data)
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
}
