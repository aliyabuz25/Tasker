import AppIntents
import SwiftUI
import WidgetKit

// MARK: data

struct Job: Codable, Identifiable, Hashable {
    var id: String, title: String, icon: String? = nil, due_at: String? = nil, all_day: Bool? = nil, urgent: Bool? = nil
    var due: Date? { due_at.flatMap(day.read) }
}
struct Seen: Codable {
    var tasks: [Job] = [], done: [String]? = [], months: [String]? = nil, week: [String]? = nil, text: [String: String] = [:]
    func t(_ k: String) -> String { text[k] ?? "" }
}
enum day {
    static let zone = TimeZone(identifier: "Asia/Baku")!   // Tasker keeps every time in Baku
    static var calendar: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = zone; c.firstWeekday = 2; return c }
    private static let long: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f }()
    private static let short = ISO8601DateFormatter()
    static func read(_ s: String) -> Date? { long.date(from: s) ?? short.date(from: s) }
    static func text(_ d: Date, _ format: String) -> String { let f = DateFormatter(); f.timeZone = zone; f.dateFormat = format; return f.string(from: d) }
}

enum Desk {
    static func seen() -> Seen? {
        guard let s = Shared.widget else { return nil }
        return try? JSONDecoder().decode(Seen.self, from: Data(s.utf8))
    }
    static func keep(_ s: Seen) { if let d = try? JSONEncoder().encode(s) { Shared.widget = String(decoding: d, as: UTF8.self) } }

    private struct Row: Decodable { var id: String, title: String, icon: String?, due_at: String?, all_day: Bool?, priority: String?, status: String, completed_at: String? }
    /// The tasks from the server; without a network the ones the app saw last.
    static func fresh() async -> Seen? {
        guard var s = seen() else { return nil }
        if let d = try? await Shared.call("GET", "/tasks"), let rows = try? JSONDecoder().decode([Row].self, from: d) {
            s.tasks = rows.filter { ["todo", "in_progress", "review"].contains($0.status) }.map { Job(id: $0.id, title: $0.title, icon: $0.icon, due_at: $0.due_at, all_day: $0.all_day, urgent: $0.priority == "urgent") }
            s.done = Array(rows.filter { $0.status == "done" }.compactMap(\.completed_at).suffix(200))
            keep(s)
        }
        return s
    }
}

struct DoneIntent: AppIntent {
    static var title: LocalizedStringResource = "Tasker: done"
    static var isDiscoverable = false
    @Parameter(title: "id") var id: String
    init() {}
    init(_ id: String) { self.id = id }
    func perform() async throws -> some IntentResult {
        _ = try await Shared.call("PATCH", "/tasks/\(id)", ["status": "done"])
        if var s = Desk.seen() {
            s.tasks.removeAll { $0.id == id }
            s.done = (s.done ?? []) + [ISO8601DateFormatter().string(from: Date())]
            Desk.keep(s)
        }
        return .result()
    }
}

/// The day and month looked at in the widget. After a few minutes it is today again.
enum Pick {
    static let stays: TimeInterval = 300
    static func set(_ d: Date) { UserDefaults.standard.set([d.timeIntervalSince1970, Date().timeIntervalSince1970], forKey: "pick") }
    static var now: (day: Date, until: Date)? {
        guard let p = UserDefaults.standard.array(forKey: "pick") as? [Double], p.count == 2 else { return nil }
        let until = Date(timeIntervalSince1970: p[1] + stays)
        return until > Date() ? (Date(timeIntervalSince1970: p[0]), until) : nil
    }
}
struct PickIntent: AppIntent {
    static var title: LocalizedStringResource = "Tasker: day"
    static var isDiscoverable = false
    @Parameter(title: "day") var at: Double
    init() {}
    init(_ d: Date) { at = d.timeIntervalSince1970 }
    func perform() async throws -> some IntentResult { Pick.set(Date(timeIntervalSince1970: at)); return .result() }
}

struct Entry: TimelineEntry {
    var date: Date, seen: Seen?, picked: Date? = nil
    /// The day whose tasks are listed.
    var shown: Date { picked ?? date }
    /// Six weeks at most, from the Monday on or before the first of the month.
    var weeks: [[Date]] {
        let c = day.calendar, first = c.date(from: c.dateComponents([.year, .month], from: shown))!
        let lead = (c.component(.weekday, from: first) + 5) % 7, days = c.range(of: .day, in: .month, for: first)!.count
        let start = c.date(byAdding: .day, value: -lead, to: first)!
        return (0..<((lead + days + 6) / 7)).map { w in (0..<7).map { c.date(byAdding: .day, value: w * 7 + $0, to: start)! } }
    }
    func month(_ step: Int) -> Date {
        let c = day.calendar, first = c.date(from: c.dateComponents([.year, .month], from: shown))!, to = c.date(byAdding: .month, value: step, to: first)!
        return c.isDate(to, equalTo: date, toGranularity: .month) ? date : to
    }
    var monthName: String {
        let i = day.calendar.component(.month, from: shown) - 1
        if let m = seen?.months, m.count == 12 { return m[i].prefix(1).uppercased() + m[i].dropFirst() }
        return day.calendar.standaloneMonthSymbols[i]
    }
    var weekNames: [String] {
        if let w = seen?.week, w.count == 7 { return w.map { $0.hasSuffix(".") && $0.filter { $0 == "." }.count == 1 ? String($0.dropLast()) : $0 } }
        let s = day.calendar.shortStandaloneWeekdaySymbols
        return Array(s[1...]) + [s[0]]
    }
    func jobs(on d: Date) -> [Job] { sorted.filter { day.calendar.isDate($0.due!, inSameDayAs: d) } }
    /// The list next to the calendar: the picked day, or what is late, today and coming.
    var agenda: [Job] { picked.map { jobs(on: $0) } ?? list }
    var late: [Job] { sorted.filter { $0.due! < date && !($0.all_day == true && isToday($0)) } }
    var today: [Job] { sorted.filter { isToday($0) && !late.contains($0) } }
    var coming: [Job] { sorted.filter { $0.due! > date && !isToday($0) } }
    var list: [Job] { late + today + coming }
    var next: Job? { today.first ?? coming.first ?? late.last }
    var doneToday: Int { (seen?.done ?? []).compactMap(day.read).filter { day.calendar.isDate($0, inSameDayAs: date) }.count }
    var openToday: Int { late.count + today.count }
    private var sorted: [Job] { (seen?.tasks ?? []).filter { $0.due != nil }.sorted { $0.due! < $1.due! } }
    func isToday(_ j: Job) -> Bool { day.calendar.isDate(j.due!, inSameDayAs: date) }
    func when(_ j: Job) -> String {
        if picked != nil { return j.all_day == true ? seen?.t("all_day") ?? "" : day.text(j.due!, "HH:mm") }   // the date is the title of the list
        if j.all_day == true { return isToday(j) ? seen?.t("all_day") ?? "" : day.text(j.due!, "dd.MM") }
        return isToday(j) ? day.text(j.due!, "HH:mm") : day.text(j.due!, "dd.MM HH:mm")
    }
    static let sample = Entry(date: Date(), seen: Seen(tasks: [
        Job(id: "1", title: "Müştəri görüşü", icon: "👥", due_at: ISO8601DateFormatter().string(from: Date().addingTimeInterval(3600))),
        Job(id: "2", title: "Hesabat", icon: "📊", due_at: ISO8601DateFormatter().string(from: Date().addingTimeInterval(7200)))],
        text: ["today": "Bu gün", "late": "Gecikir", "next": "Növbəti", "free": "Bu gün iş qalmayıb", "ask": "Tasker AI-yə yaz", "speak": "Danış"]))
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { .sample }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(context.isPreview && Desk.seen() == nil ? .sample : Entry(date: Date(), seen: Desk.seen())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let seen = await Desk.fresh(), now = Date()
            // a new picture whenever a task becomes late, at midnight, and from the server every half hour
            let pick = Pick.now
            var turns = (seen?.tasks ?? []).compactMap(\.due).filter { $0 > now && $0 < now.addingTimeInterval(1800) }.sorted().prefix(8).map { $0.addingTimeInterval(1) }
            if let midnight = day.calendar.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0, second: 1), matchingPolicy: .nextTime), midnight < now.addingTimeInterval(1800) { turns.append(midnight) }
            if let pick { turns.append(pick.until) }
            completion(Timeline(entries: ([now] + turns.sorted()).map { at in Entry(date: at, seen: seen, picked: pick.flatMap { at < $0.until && !day.calendar.isDate($0.day, inSameDayAs: at) ? $0.day : nil }) }, policy: .after(now.addingTimeInterval(1800))))
        }
    }
}

// MARK: look

private func pair(_ light: UInt32, _ dark: UInt32) -> Color {
    func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
    return Color(UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
}
extension Color {
    static let sheet = pair(0xfffdf9, 0x161616), lilac = pair(0xe2d9ff, 0x2a2440), lilacDeep = pair(0x7a57e4, 0x9a86f5), today = pair(0x7a57e4, 0x7a57e4), ink = pair(0x23212b, 0xf2f2f2), ink2 = pair(0x5d5869, 0xb3b3b3), rose = pair(0xa82147, 0xffa1b8)
}

struct JobRow: View {
    var job: Job, entry: Entry, tight = false
    var body: some View {
        HStack(spacing: 9) {
            Button(intent: DoneIntent(job.id)) {
                Circle().strokeBorder(Color.lilacDeep.opacity(0.7), lineWidth: 1.8).frame(width: 20, height: 20).contentShape(Rectangle())
            }.buttonStyle(.plain)
            Link(destination: URL(string: "tasker://task/\(job.id)")!) {
                if tight {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(job.title).font(.system(size: 12.5, weight: .semibold, design: .rounded)).foregroundStyle(Color.ink).lineLimit(1)
                        Text(entry.when(job)).font(.system(size: 10.5, weight: .medium).monospacedDigit()).foregroundStyle(entry.late.contains(job) ? Color.rose : Color.ink2).lineLimit(1)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                } else { HStack(spacing: 5) {
                    if let i = job.icon { Text(i).font(.system(size: 13)) }
                    Text(job.title).font(.system(size: 13.5, weight: .semibold, design: .rounded)).foregroundStyle(Color.ink).lineLimit(1)
                    Spacer(minLength: 4)
                    Text(entry.when(job)).font(.system(size: 11.5, weight: .medium).monospacedDigit()).foregroundStyle(entry.late.contains(job) ? Color.rose : Color.ink2).lineLimit(1).fixedSize()
                } }
            }
        }
    }
}

/// One month: today is filled, the picked day has a ring, a dot means there is work (red when it is late).
struct MonthView: View {
    var entry: Entry, tappable = true, size: CGFloat = 11
    var body: some View {
        let dots = Dictionary(grouping: (entry.seen?.tasks ?? []).compactMap { j in j.due.map { (day.calendar.startOfDay(for: $0), j) } }, by: \.0).mapValues { $0.map(\.1) }
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(Array(entry.weekNames.enumerated()), id: \.offset) { i, n in
                    Text(n).font(.system(size: size - 2.5, weight: .semibold)).foregroundStyle(Color.ink2.opacity(i > 4 ? 0.65 : 1)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity)
                }
            }.padding(.bottom, 1)
            ForEach(entry.weeks, id: \.first) { week in
                HStack(spacing: 0) {
                    ForEach(week, id: \.self) { d in
                        if tappable { Button(intent: PickIntent(d)) { cell(d, dots[d] ?? []) }.buttonStyle(.plain) } else { cell(d, dots[d] ?? []) }
                    }
                }
            }
        }
    }
    private func cell(_ d: Date, _ jobs: [Job]) -> some View {
        let c = day.calendar, now = c.isDate(d, inSameDayAs: entry.date), picked = entry.picked.map { c.isDate(d, inSameDayAs: $0) } ?? false
        let inside = c.isDate(d, equalTo: entry.shown, toGranularity: .month), late = jobs.contains { entry.late.contains($0) }
        return VStack(spacing: 0.5) {
            Text("\(c.component(.day, from: d))").font(.system(size: size, weight: now || picked ? .bold : .medium, design: .rounded).monospacedDigit())
                .foregroundStyle(now ? Color.white : Color.ink.opacity(inside ? 1 : 0.3)).lineLimit(1).fixedSize()
            HStack(spacing: 1.5) {
                ForEach(0..<min(jobs.count, 3), id: \.self) { _ in Circle().fill(now ? Color.white : late ? Color.rose : Color.lilacDeep).frame(width: 3, height: 3) }
            }.frame(height: 3).opacity(inside ? 1 : 0.4)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            if now { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Color.today) }
            else if picked { RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(Color.lilacDeep, lineWidth: 1.5) }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(c.component(.day, from: d)) \(entry.monthName)").accessibilityValue(jobs.map(\.title).joined(separator: ", "))
    }
}

struct TodayView: View {
    @Environment(\.widgetFamily) var family
    var entry: Entry
    var body: some View {
        Group {
            if let seen = entry.seen {
                switch family {
                case .accessoryInline: Text(entry.next.map { "\(entry.when($0)) \($0.title)" } ?? seen.t("free"))
                case .accessoryCircular:
                    Gauge(value: Double(entry.doneToday), in: 0...Double(max(entry.doneToday + entry.openToday, 1))) { Image(systemName: "checkmark") } currentValueLabel: { Text("\(entry.openToday)").font(.system(.title2, design: .rounded).bold()) }
                        .gaugeStyle(.accessoryCircularCapacity)
                case .accessoryRectangular:
                    VStack(alignment: .leading, spacing: 1) {
                        if let n = entry.next {
                            Text(entry.when(n)).font(.caption.monospacedDigit().bold()).widgetAccentable()
                            Text(n.title).font(.headline).lineLimit(2)
                        } else { Text(seen.t("free")).font(.headline) }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                case .systemSmall: small(seen)
                default: wide(seen)
                }
            } else {
                Text(Locale.current.language.languageCode?.identifier == "tr" ? "Tasker’ı açıp giriş yapın" : "Tasker-i açıb daxil olun").font(.system(size: 13, weight: .semibold, design: .rounded)).foregroundStyle(Color.ink2).multilineTextAlignment(.center)
            }
        }
        .containerBackground(for: .widget) { LinearGradient(colors: [.sheet, .lilac.opacity(0.55)], startPoint: .topLeading, endPoint: .bottomTrailing) }
        .widgetURL(URL(string: family == .accessoryRectangular || family == .accessoryInline ? entry.next.map { "tasker://task/\($0.id)" } ?? "tasker://day" : "tasker://day"))
    }
    private func small(_ seen: Seen) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(entry.monthName).font(.system(size: 13, weight: .bold, design: .rounded)).foregroundStyle(Color.lilacDeep).lineLimit(1)
                Spacer(minLength: 4)
                if entry.openToday > 0 { Text("\(entry.openToday)").font(.system(size: 11, weight: .bold)).foregroundStyle(entry.late.isEmpty ? Color.lilacDeep : Color.rose).padding(.horizontal, 6).background(Color.lilac, in: Capsule()) }
            }
            MonthView(entry: entry, tappable: false, size: 10.5)   // the whole small widget is one link
        }.padding(-3)
    }
    private func head(_ size: CGFloat) -> some View {
        HStack(spacing: 2) {
            Text(entry.monthName).font(.system(size: size, weight: .bold, design: .rounded)).foregroundStyle(Color.lilacDeep).lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 2)
            turn("chevron.left", -1)
            turn("chevron.right", 1)
        }
    }
    private func turn(_ icon: String, _ step: Int) -> some View {
        Button(intent: PickIntent(entry.month(step))) { Image(systemName: icon).font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink2).frame(width: 26, height: 20).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
    private func title(_ seen: Seen) -> String {
        guard let p = entry.picked else { return seen.t("today") }
        let c = day.calendar
        return "\(c.component(.day, from: p)) \(entry.monthName), \(entry.weekNames[(c.component(.weekday, from: p) + 5) % 7])"
    }
    private func agenda(_ seen: Seen, _ rows: Int) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 5) {
                Text(title(seen)).font(.system(size: 13, weight: .bold, design: .rounded)).foregroundStyle(Color.ink).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 2)
                Link(destination: URL(string: "tasker://voice")!) { Image(systemName: "mic.fill").font(.system(size: 12)).foregroundStyle(.white).frame(width: 28, height: 22).background(Color.today, in: Capsule()) }
            }
            if entry.agenda.isEmpty { Text(entry.picked == nil ? seen.t("free") : seen.text["none"] ?? "—").font(.system(size: 12.5, weight: .medium)).foregroundStyle(Color.ink2) }
            ForEach(entry.agenda.prefix(rows)) { JobRow(job: $0, entry: entry, tight: family == .systemMedium) }
            Spacer(minLength: 0)
        }
    }
    @ViewBuilder private func wide(_ seen: Seen) -> some View {
        if family == .systemMedium {
            HStack(spacing: 14) {
                VStack(spacing: 2) { head(13); MonthView(entry: entry, size: 10.5) }.frame(maxWidth: .infinity)
                agenda(seen, 3).frame(maxWidth: .infinity)
            }.padding(-3)
        } else {
            VStack(spacing: 10) {
                VStack(spacing: 4) { head(17); MonthView(entry: entry, size: 14) }.frame(maxHeight: .infinity)
                Divider()
                agenda(seen, 4).frame(height: 128)
            }
        }
    }
}

struct AskView: View {
    @Environment(\.widgetFamily) var family
    var entry: Entry
    var body: some View {
        Group {
            if family == .accessoryCircular { ZStack { AccessoryWidgetBackground(); Image(systemName: "mic.fill").font(.title2) } }
            else {
                VStack(alignment: .leading) {
                    Image(systemName: "mic.fill").font(.system(size: 22)).foregroundStyle(.white).frame(width: 50, height: 50).background(Color.lilacDeep, in: Circle())
                    Spacer()
                    Text("Tasker AI").font(.system(size: 12, weight: .medium)).foregroundStyle(Color.ink2)
                    Text(entry.seen?.t("speak") ?? "Tasker").font(.system(size: 18, weight: .bold, design: .rounded)).foregroundStyle(Color.ink)
                }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }
        }
        .containerBackground(for: .widget) { LinearGradient(colors: [.lilac, .sheet], startPoint: .topLeading, endPoint: .bottomTrailing) }
        .widgetURL(URL(string: "tasker://voice"))
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "today", provider: Provider()) { TodayView(entry: $0) }
            .configurationDisplayName("Tasker").description("Təqvim / Takvim / Calendar")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryInline, .accessoryCircular, .accessoryRectangular])
    }
}
struct AskWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ask", provider: Provider()) { AskView(entry: $0) }
            .configurationDisplayName("Tasker AI").description("🎤").supportedFamilies([.systemSmall, .accessoryCircular])
    }
}

@main
struct TaskerWidgetBundle: WidgetBundle {
    var body: some Widget { TodayWidget(); AskWidget() }
}
