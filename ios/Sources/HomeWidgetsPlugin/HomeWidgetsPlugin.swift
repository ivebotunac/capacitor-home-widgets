import Foundation
import Capacitor
import WidgetKit

@objc(HomeWidgetsPlugin)
public class HomeWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HomeWidgetsPlugin"
    public let jsName = "HomeWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getWidgetCount", returnType: CAPPluginReturnPromise)
    ]

    // A file and not UserDefaults: it needs no privacy manifest reason and a widget never reads it stale
    private var file: URL? {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "HomeWidgetsAppGroup") as? String else { return nil }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("home-widgets.json")
    }

    private let missing = "No App Group. Run: npx capacitor-home-widgets doctor"

    @objc func write(_ call: CAPPluginCall) {
        guard let file else { return call.reject(missing) }
        guard let snapshot = call.getObject("snapshot") else { return call.reject("snapshot must be an object") }
        do {
            let data = try JSONSerialization.data(withJSONObject: snapshot)
            // Readable on a locked phone after its first unlock, so a redraw still finds it
            try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        } catch {
            return call.reject("Could not write the snapshot", nil, error)
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let file else { return call.reject(missing) }
        let snapshot = (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) }
        call.resolve(["snapshot": (snapshot as? [String: Any]) ?? NSNull()])
    }

    @objc func clear(_ call: CAPPluginCall) {
        guard let file else { return call.reject(missing) }
        do {
            if FileManager.default.fileExists(atPath: file.path) {
                try FileManager.default.removeItem(at: file)
            }
        } catch {
            return call.reject("Could not clear the snapshot", nil, error)
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func getWidgetCount(_ call: CAPPluginCall) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            switch result {
            case .success(let widgets): call.resolve(["count": widgets.count])
            case .failure(let error): call.reject("Could not count the widgets", nil, error)
            }
        }
    }
}
