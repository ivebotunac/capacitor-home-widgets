// Stands in for the system's WidgetKit in this test, and counts
public class WidgetCenter {
    public static let shared = WidgetCenter()
    public var reloads = 0
    public func reloadAllTimelines() { reloads += 1 }
}
