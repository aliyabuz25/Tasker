import AVFoundation
import Capacitor
import Speech
import WidgetKit

/// Speech, session and widgets for the web interface (apps/web/lib/native.ts).
@objc(TaskerPhonePlugin)
public class TaskerPhonePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TaskerPhonePlugin"
    public let jsName = "TaskerPhone"
    public let pluginMethods: [CAPPluginMethod] = ["session", "saveSession", "saveWidget", "listen", "endListening", "openSettings"]
        .map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let ear = Ear()

    @objc func session(_ call: CAPPluginCall) { call.resolve(["token": Shared.token ?? ""]) }
    @objc func saveSession(_ call: CAPPluginCall) {
        Shared.token = call.getString("token")
        if let api = call.getString("api"), api.hasPrefix("http") { Shared.api = api }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
    @objc func saveWidget(_ call: CAPPluginCall) {
        let json = call.getString("json") ?? ""
        if (Shared.widget ?? "") != json {
            Shared.widget = json
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) }
        call.resolve()
    }

    @objc func listen(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "az-AZ", words = call.getArray("words", String.self) ?? []
        SFSpeechRecognizer.requestAuthorization { speech in
            AVAudioApplicationCompat.askMicrophone { mic in
                DispatchQueue.main.async {
                    guard speech == .authorized, mic else { return call.reject("denied", "denied") }
                    do {
                        try self.ear.start(lang: lang, words: words,
                            heard: { parts, final in self.notifyListeners("speech", data: ["parts": parts, "final": final]) },
                            loud: { self.notifyListeners("level", data: ["level": $0]) },
                            ended: { error in self.notifyListeners("speechEnd", data: error.map { ["error": $0] } ?? [:]) })
                        call.resolve()
                    } catch Ear.Trouble.language { call.reject("language", "language") } catch { call.reject("audio-capture", "audio") }
                }
            }
        }
    }
    @objc func endListening(_ call: CAPPluginCall) {
        let keep = call.getBool("keep") ?? false
        DispatchQueue.main.async {
            self.ear.stop(keep: keep) { url in
                guard let url, let d = try? Data(contentsOf: url), d.count > 200, d.count < 8_000_000 else { return call.resolve() }
                call.resolve(["audio": d.base64EncodedString(), "mime": "audio/mp4"])
            }
        }
    }
}

enum AVAudioApplicationCompat {
    static func askMicrophone(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17, *) { AVAudioApplication.requestRecordPermission(completionHandler: done) }
        else { AVAudioSession.sharedInstance().requestRecordPermission(done) }
    }
}

/// One listening: Apple's recogniser writes along while the same sound is recorded, so the server can hear it a second time.
/// Everything runs on the main queue except the microphone tap.
final class Ear {
    enum Trouble: Error { case language, audio }
    private var engine: AVAudioEngine?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?
    private var file: AVAudioFile?
    private var url: URL?
    private let lock = NSLock()
    private var done: [[String]] = []        // finished stretches, each with its other hearings
    private var now: [String] = []
    private var heard: (([[String]], Bool) -> Void)?
    private var ended: ((String?) -> Void)?
    private var waiting: ((URL?) -> Void)?
    private var round = 0
    private var began = Date()
    private var quick = 0                    // stretches in a row that ended at once with nothing heard
    private var words: [String] = []
    private var interruption: NSObjectProtocol?

    /// Apple has no Azerbaijani: Turkish hears it best, and the server and the AI put the words right.
    private func recogniser(for lang: String) -> SFSpeechRecognizer? {
        SFSpeechRecognizer(locale: Locale(identifier: lang)) ?? (lang.hasPrefix("az") ? SFSpeechRecognizer(locale: Locale(identifier: "tr-TR")) : nil)
    }

    func start(lang: String, words: [String], heard: @escaping ([[String]], Bool) -> Void, loud: @escaping (Double) -> Void, ended: @escaping (String?) -> Void) throws {
        close()
        guard let r = recogniser(for: lang) else { throw Trouble.language }
        guard r.isAvailable else { throw Trouble.audio }
        recognizer = r
        self.words = Array(words.prefix(100)); self.heard = heard; self.ended = ended
        done = []; now = []; quick = 0
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true, options: .notifyOthersOnDeactivation)
        let engine = AVAudioEngine(), input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw Trouble.audio }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("voice-\(UUID().uuidString).m4a")
        file = try? AVAudioFile(forWriting: url, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: format.sampleRate, AVNumberOfChannelsKey: format.channelCount, AVEncoderBitRateKey: 64_000],
                                commonFormat: format.commonFormat, interleaved: format.isInterleaved)
        self.url = url
        listenOn()
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
            guard let self else { return }
            self.lock.lock()
            self.request?.append(buffer)
            try? self.file?.write(from: buffer)
            self.lock.unlock()
            if let level = Self.level(buffer) { loud(level) }
        }
        self.engine = engine
        engine.prepare()
        do { try engine.start() } catch { close(); throw Trouble.audio }
        // a phone call takes the microphone: what was said until then stays
        interruption = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            if n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { self?.finish(nil) }
        }
    }

    /// 0 for quiet, 1 for a loud voice
    private static func level(_ b: AVAudioPCMBuffer) -> Double? {
        guard let x = b.floatChannelData?[0], b.frameLength > 0 else { return nil }
        var sum: Float = 0
        for i in 0..<Int(b.frameLength) { sum += x[i] * x[i] }
        let db = 10 * log10(Double(sum / Float(b.frameLength)) + 1e-9)
        return (min(1, max(0, (db + 62) / 36)) * 100).rounded() / 100
    }

    /// The recogniser ends a stretch by itself after a pause or a minute; the next one starts at once and the text goes on.
    private func listenOn() {
        round += 1
        began = Date()
        let mine = round
        let q = SFSpeechAudioBufferRecognitionRequest()
        q.shouldReportPartialResults = true
        q.addsPunctuation = true
        q.taskHint = .dictation
        q.contextualStrings = words
        lock.lock(); request = q; lock.unlock()
        task = recognizer?.recognitionTask(with: q) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self, mine == self.round else { return }
                if let result {
                    let alts = ([result.bestTranscription] + result.transcriptions).map(\.formattedString).filter { !$0.isEmpty }
                    var list: [String] = []
                    for a in alts where !list.contains(a) && list.count < 5 { list.append(a) }
                    // after a pause Apple may begin again with an empty text: the words before it are kept
                    if let old = self.now.first, let new = list.first, new.count * 2 < old.count, !old.lowercased().hasPrefix(new.lowercased().prefix(6)) { self.done.append(self.now) }
                    if !list.isEmpty { self.now = list }
                    self.tell(false)
                }
                if error != nil || result?.isFinal == true { self.stretchOver() }
            }
        }
    }
    private func tell(_ final: Bool) {
        let all = done + (now.isEmpty ? [] : [now])
        if !all.isEmpty { heard?(all, final) }
    }
    private func stretchOver() {
        quick = now.isEmpty && Date().timeIntervalSince(began) < 1 ? quick + 1 : 0
        if !now.isEmpty { done.append(now); now = [] }
        if waiting != nil { finish(nil) }
        else if quick >= 5 { finish("network") }   // dictation is off or there is no connection: say so instead of trying for ever
        else if engine?.isRunning == true {
            let mine = round
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { if self.round == mine, self.engine?.isRunning == true, self.waiting == nil { self.listenOn() } }
        }
    }

    func stop(keep: Bool, then: @escaping (URL?) -> Void) {
        guard engine != nil else { return then(nil) }
        if !keep { heard = nil; ended = nil; close(); return then(nil) }
        waiting = then
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        lock.lock(); file = nil; request?.endAudio(); lock.unlock()   // closing the file writes its end
        // the last words arrive within a moment
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) { [weak self] in if self?.waiting != nil { self?.finish(nil) } }
    }
    private func finish(_ error: String?) {
        if !now.isEmpty { done.append(now); now = [] }
        tell(true)
        let answer = waiting, end = ended, sound = url
        waiting = nil; url = nil
        close()
        answer?(sound)
        if let sound { try? FileManager.default.removeItem(at: sound) }
        end?(error)
    }
    private func close() {
        round += 1
        if let interruption { NotificationCenter.default.removeObserver(interruption) }
        interruption = nil
        task?.cancel(); task = nil
        if let engine { engine.stop(); engine.inputNode.removeTap(onBus: 0) }
        let was = engine != nil
        engine = nil
        lock.lock(); request = nil; file = nil; lock.unlock()
        if let url { try? FileManager.default.removeItem(at: url) }
        url = nil; heard = nil; ended = nil
        if was {   // Tasker AI's voice is loud again, and other music goes on
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            try? AVAudioSession.sharedInstance().setCategory(.playback)
        }
    }
}
