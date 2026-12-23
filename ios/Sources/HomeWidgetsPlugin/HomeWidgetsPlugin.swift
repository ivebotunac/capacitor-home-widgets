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
        CAPPluginMethod(name: "getActions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeActions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getWidgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPin", returnType: CAPPluginReturnPromise)
    ]

    private let center = CFNotificationCenterGetDarwinNotifyCenter()

    override public func load() {
        guard let name = HomeWidgets.actionNotification else { return }
        CFNotificationCenterAddObserver(
            center, Unmanaged.passUnretained(self).toOpaque(),
            { _, observer, _, _, _ in
                guard let observer else { return }
                Unmanaged<HomeWidgetsPlugin>.fromOpaque(observer).takeUnretainedValue()
                    .notifyListeners("action", data: [:])
            }, name, nil, .deliverImmediately)
    }

    deinit {
        CFNotificationCenterRemoveEveryObserver(center, Unmanaged.passUnretained(self).toOpaque())
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let snapshot = call.getObject("snapshot") else { return call.reject("snapshot must be an object") }
        inContainer(call, "Could not write the snapshot") { folder in
            let data = try JSONSerialization.data(withJSONObject: snapshot)
            // A file and not UserDefaults: it needs no privacy manifest reason and a widget never reads it stale.
            // Readable on a locked phone after its first unlock, so a redraw still finds it
            try data.write(to: HomeWidgets.file(in: folder), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        inContainer(call, "Could not read the snapshot") { folder in
            let snapshot = (try? Data(contentsOf: HomeWidgets.file(in: folder))).flatMap { try? JSONSerialization.jsonObject(with: $0) }
            call.resolve(["snapshot": (snapshot as? [String: Any]) ?? NSNull()])
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        inContainer(call, "Could not clear the snapshot") { folder in
            try HomeWidgets.clear(in: folder)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        }
    }

    @objc func getActions(_ call: CAPPluginCall) {
        inContainer(call, "Could not read the actions") { folder in
            let actions = try HomeWidgets.readActions(in: folder)
            call.resolve(["actions": actions.map { ["id": $0.id, "name": $0.name, "data": $0.data, "at": $0.at] }])
        }
    }

    @objc func removeActions(_ call: CAPPluginCall) {
        guard let ids = call.getArray("ids") as? [String] else { return call.reject("ids must be an array of strings") }
        inContainer(call, "Could not remove the actions") { folder in
            try HomeWidgets.removeActions(ids, in: folder)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        }
    }

    @objc func getWidgets(_ call: CAPPluginCall) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            switch result {
            case .success(let widgets):
                call.resolve(["widgets": widgets.map { ["kind": $0.kind, "size": $0.family.description] }])
            case .failure(let error): call.reject("Could not read the widgets", nil, error)
            }
        }
    }

    @objc func requestPin(_ call: CAPPluginCall) {
        call.resolve(["requested": false])
    }

    private func inContainer(_ call: CAPPluginCall, _ failure: String, _ work: (URL) throws -> Void) {
        guard let folder = HomeWidgets.container else { return call.reject(HomeWidgets.Problem.noAppGroup.localizedDescription) }
        do {
            try work(folder)
        } catch {
            call.reject(failure, nil, error)
        }
    }
}
