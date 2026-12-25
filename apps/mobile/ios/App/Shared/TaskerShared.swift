import Foundation
import Security

/// What the app and its widgets share: the session and what the app saw last. All of it is in the shared keychain,
/// so it is encrypted, stays on this phone and needs no app group.
enum Shared {
    private static let group = Bundle.main.object(forInfoDictionaryKey: "TaskerGroup") as? String ?? ""

    private static func item(_ name: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "tasker", kSecAttrAccount as String: name, kSecAttrAccessGroup as String: group]
    }
    private static func read(_ name: String) -> String? {
        var q = item(name), out: AnyObject?
        q[kSecReturnData as String] = true
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    private static func write(_ name: String, _ value: String?) {
        guard let value, !value.isEmpty else { SecItemDelete(item(name) as CFDictionary); return }
        let set: [String: Any] = [kSecValueData as String: Data(value.utf8), kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]   // a widget draws on the locked screen
        if SecItemUpdate(item(name) as CFDictionary, set as CFDictionary) == errSecItemNotFound {
            let made = SecItemAdd(item(name).merging(set) { $1 } as CFDictionary, nil)
            if made != errSecSuccess { NSLog("Tasker: keychain %@ %d", name, made) }
        }
    }
    static var token: String? { get { read("token") } set { write("token", newValue) } }
    static var widget: String? { get { read("widget") } set { write("widget", newValue) } }
    static var api: String { get { read("api") ?? "https://tasker.octotech.az" } set { write("api", newValue) } }

    static func call(_ method: String, _ path: String, _ body: [String: Any]? = nil) async throws -> Data {
        guard let token, let url = URL(string: api + path) else { throw URLError(.userAuthenticationRequired) }
        var r = URLRequest(url: url, timeoutInterval: 10)
        r.httpMethod = method
        r.setValue("Bearer " + token, forHTTPHeaderField: "authorization")
        if let body {
            r.setValue("application/json", forHTTPHeaderField: "content-type")
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, res) = try await URLSession.shared.data(for: r)
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }
}
