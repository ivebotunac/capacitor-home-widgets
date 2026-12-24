import Foundation
import WidgetKit

func check(_ condition: Bool, _ what: String, line: UInt = #line) {
    guard !condition else { return }
    print("line \(line): \(what)")
    exit(1)
}

let arguments = CommandLine.arguments
let folder = URL(fileURLWithPath: arguments[1])
let names = { try HomeWidgets.readActions(in: folder).map(\.name) }

// The other process: 150 taps while this one takes them
if arguments.count > 2 {
    for number in 0..<150 {
        try HomeWidgets.record(arguments[2] + String(number), in: folder)
        usleep(1000)
    }
    exit(0)
}

check(try names() == [], "nothing waits at first")
let actions = folder.appendingPathComponent("home-widgets-actions")
// Files inherit its class, so a tap written without one of its own shows below
try FileManager.default.createDirectory(at: actions, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
try HomeWidgets.record("a", ["n": 1], in: folder)
check(WidgetCenter.shared.reloads == 1, "a tap redraws every widget of the app")
let first = try HomeWidgets.readActions(in: folder)[0]
let format = ISO8601DateFormatter()
format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
check(first.name == "a" && first.data["n"] as? Int == 1, "a tap is read back whole")
check(abs(format.date(from: first.at)?.timeIntervalSinceNow ?? 99) < 5, "at is the moment of the tap")
try HomeWidgets.record("b", in: folder)
try HomeWidgets.record("c", in: folder)
try HomeWidgets.removeActions([first.id, "unknown", "../a"], in: folder)
check(try names() == ["b", "c"], "only the named ones are removed")

// A tap from a clock that was ahead stays before the next one. Unprotected, so this also runs on a locked Mac
try Data(#"{"name":"ahead","data":{},"at":""}"#.utf8).write(to: actions.appendingPathComponent("09000000000000000-x.json"), options: .noFileProtection)
try HomeWidgets.record("d", in: folder)
check(try names() == ["b", "c", "ahead", "d"], "the order holds when the clock is set back")

let now = Int64(Date().timeIntervalSince1970 * 1_000_000)
for file in try FileManager.default.contentsOfDirectory(atPath: actions.path) where !file.hasPrefix("09") {
    let attributes = try FileManager.default.attributesOfItem(atPath: actions.appendingPathComponent(file).path)
    check(attributes[.protectionKey] as? FileProtectionType == .completeUntilFirstUserAuthentication, "a locked phone reads a tap")
}

let old = actions.appendingPathComponent(String(format: "%017lld-x.part", now - 7_200_000_000))
let young = actions.appendingPathComponent(String(format: "%017lld-x.part", now))
let damaged = actions.appendingPathComponent("00000000000000001-x.json")
for file in [old, young, damaged] { try Data("{".utf8).write(to: file, options: .noFileProtection) }
check(try names().count == 4, "a damaged one is skipped")
check(![old, damaged].contains { FileManager.default.fileExists(atPath: $0.path) }, "a damaged one and an old leftover go")
check(FileManager.default.fileExists(atPath: young.path), "one that may still be written stays")

try Data(#"{"choices":{"Leaf":[{"id":"a","title":"A"}]}}"#.utf8).write(to: HomeWidgets.file(in: folder))
check(HomeWidgets.choices("Leaf", in: folder).map(\.id) == ["a"], "a choice offered is found")
check(HomeWidgets.choices("Other", in: folder).isEmpty, "a kind without choices has none")
try HomeWidgets.clear(in: folder)
check(try names() == [], "clear drops what waits")
check(HomeWidgets.choices("Leaf", in: folder).isEmpty, "a choice that is gone is not offered")

for number in 0..<203 { try HomeWidgets.record(String(number), in: folder) }
let waiting = try names()
check(waiting.count == 200 && waiting.first == "3" && waiting.last == "202", "the oldest go past the limit")
try HomeWidgets.clear(in: folder)

let writers = try ["a", "b"].map { try Process.run(URL(fileURLWithPath: arguments[0]), arguments: [folder.path, $0]) }
var seen = Set<String>()
var running = true
while running {
    running = writers.contains(where: \.isRunning)
    let taken = try HomeWidgets.readActions(in: folder)
    for action in taken { check(seen.insert(action.name).inserted, "\(action.name) came twice") }
    try HomeWidgets.removeActions(taken.map(\.id), in: folder)
}
check(writers.allSatisfy { $0.terminationStatus == 0 }, "both processes ended well")
check(seen.count == 300, "nothing is lost between two processes, \(seen.count) of 300")
print("all checks passed")
