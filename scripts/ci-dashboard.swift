// A window onto what CI and production are doing: the latest deploys and whether the API
// answers, open pull requests, the workflow runs for recent `main` commits, and where this
// checkout is.
//
//   scripts/ci-dashboard.sh                      # window, refreshes every 30s
//   scripts/ci-dashboard.sh --snapshot out.png   # render once to an image and exit
//
// Read-only. Uses your `gh` login.

import AppKit
import CoreText
import SwiftUI

private let repositoryRoot = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent()
  .deletingLastPathComponent()
private let apiStatusURL = URL(string: "https://api.ponti.io/api/status")!
private let refreshInterval = Duration.seconds(30)
private let runLimit = 80
private let commitLimit = 6
/// In the order a release rolls out. A new deploy workflow needs adding here.
private let deployWorkflows = [
  "deploy-db-migrations", "deploy-api", "deploy-workers", "deploy-web",
]

// MARK: - Data

enum Outcome: Int, Comparable {
  case failed, running, passed, skipped

  /// `gh` reports runs in lower case and pull request checks in upper case.
  init(status: String?, conclusion: String?) {
    switch (conclusion?.lowercased() ?? "", status?.lowercased() ?? "") {
    case ("success", _): self = .passed
    case ("skipped", _), ("neutral", _): self = .skipped
    case ("", "completed"), ("", "success"): self = .passed
    case ("", "failure"), ("", "error"): self = .failed
    case ("", _): self = .running
    default: self = .failed
    }
  }

  static func < (left: Outcome, right: Outcome) -> Bool { left.rawValue < right.rawValue }

  var symbol: String {
    switch self {
    case .failed: "xmark.circle.fill"
    case .running: "clock.fill"
    case .passed: "checkmark.circle.fill"
    case .skipped: "minus.circle"
    }
  }

  var color: Color {
    switch self {
    case .failed: .red
    case .running: .orange
    case .passed: .green
    case .skipped: .secondary
    }
  }
}

struct Check: Identifiable {
  let name: String
  let outcome: Outcome
  let url: URL?
  var id: String { name }
}

/// A pull request or a commit, with the checks that ran for it.
struct CheckGroup: Identifiable {
  let id: String
  let title: String
  let subtitle: String
  let url: URL?
  let checks: [Check]

  var outcome: Outcome { checks.map(\.outcome).min() ?? .running }
}

/// The newest run of one deploy workflow that actually tried to deploy.
struct Deploy: Identifiable {
  let name: String
  let outcome: Outcome
  let state: String
  let commit: String
  let updatedAt: Date
  let url: URL?
  var id: String { name }
}

private struct PullRequest: Decodable {
  struct Rollup: Decodable {
    let name: String?
    let context: String?
    let status: String?
    let state: String?
    let conclusion: String?
    let detailsUrl: String?
    let targetUrl: String?
  }

  let number: Int
  let title: String
  let url: String
  let isDraft: Bool
  let headRefName: String
  let statusCheckRollup: [Rollup]
}

private struct WorkflowRun: Decodable {
  let headSha: String
  let name: String
  let displayTitle: String
  let event: String
  let status: String
  let conclusion: String
  let url: String
  let updatedAt: Date?
}

struct CommandError: LocalizedError {
  let errorDescription: String?
}

/// Runs a tool from the repository root and returns what it printed.
@concurrent
private func output(of arguments: [String]) async throws -> Data {
  let process = Process()
  let standardOutput = Pipe()
  let standardError = Pipe()
  process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
  process.arguments = arguments
  process.currentDirectoryURL = repositoryRoot
  process.standardOutput = standardOutput
  process.standardError = standardError
  try process.run()
  // Drain before waiting: a full pipe would block the child forever.
  let data = standardOutput.fileHandleForReading.readDataToEndOfFile()
  let failure = standardError.fileHandleForReading.readDataToEndOfFile()
  process.waitUntilExit()
  guard process.terminationStatus == 0 else {
    throw CommandError(
      errorDescription:
        "\(arguments.prefix(3).joined(separator: " ")): \(String(decoding: failure, as: UTF8.self))"
    )
  }
  return data
}

private func openPullRequests() async throws -> [CheckGroup] {
  let data = try await output(of: [
    "gh", "pr", "list", "--limit", "30",
    "--json", "number,title,url,isDraft,headRefName,statusCheckRollup",
  ])
  return try JSONDecoder().decode([PullRequest].self, from: data).map { pull in
    let checks = pull.statusCheckRollup.map { item in
      Check(
        name: item.name ?? item.context ?? "check",
        outcome: Outcome(status: item.status ?? item.state, conclusion: item.conclusion),
        url: (item.detailsUrl ?? item.targetUrl).flatMap(URL.init(string:)))
    }
    return CheckGroup(
      id: "pr-\(pull.number)",
      title: "#\(pull.number)  \(pull.title)",
      subtitle: pull.isDraft ? "draft · \(pull.headRefName)" : pull.headRefName,
      url: URL(string: pull.url),
      checks: unique(checks))
  }
}

private func recentMainCommits() async throws -> [CheckGroup] {
  let data = try await output(of: [
    "gh", "run", "list", "--branch", "main", "--limit", "\(runLimit)",
    "--json", "headSha,name,displayTitle,event,status,conclusion,url",
  ])
  let fetched = try JSONDecoder().decode([WorkflowRun].self, from: data)
  // "dynamic" runs are GitHub's own Dependabot jobs, not checks on the commit.
  let runs = fetched.filter { $0.event != "dynamic" }
  var shas: [String] = []
  for run in runs where !shas.contains(run.headSha) {
    shas.append(run.headSha)
  }
  // When the list is full, its oldest commit is probably cut off.
  if fetched.count == runLimit { shas.removeLast() }
  return shas.prefix(commitLimit).map { sha in
    let own = runs.filter { $0.headSha == sha }
    // Deploys are triggered by other workflows and carry no commit message.
    let title = own.first { $0.event == "push" }?.displayTitle ?? String(sha.prefix(9))
    return CheckGroup(
      id: sha,
      title: title,
      subtitle: String(sha.prefix(9)),
      url: URL(string: "https://github.com/ponti-studios/hominem/commit/\(sha)"),
      checks: unique(
        own.map { run in
          Check(
            name: run.name,
            outcome: Outcome(status: run.status, conclusion: run.conclusion),
            url: URL(string: run.url))
        }))
  }
}

/// Asked per workflow, so a busy one can't push another out of the list, and manual runs count.
private func latestDeploy(of workflow: String) async throws -> Deploy? {
  let data = try await output(of: [
    "gh", "run", "list", "--workflow", workflow, "--branch", "main", "--limit", "20",
    "--json", "headSha,name,displayTitle,event,status,conclusion,url,updatedAt",
  ])
  let decoder = JSONDecoder()
  decoder.dateDecodingStrategy = .iso8601
  // Newest first. A skipped run deployed nothing, so it doesn't replace what's live.
  let runs = try decoder.decode([WorkflowRun].self, from: data)
  guard let run = runs.first(where: { $0.conclusion != "skipped" }) else { return nil }
  let state = run.conclusion.isEmpty ? run.status : run.conclusion
  return Deploy(
    name: run.name,
    outcome: Outcome(status: run.status, conclusion: run.conclusion),
    state: state == "success" ? "succeeded" : state.replacing("_", with: " "),
    commit: run.headSha,
    updatedAt: run.updatedAt ?? .distantPast,
    url: URL(string: run.url))
}

private func latestDeploys() async throws -> [Deploy] {
  try await withThrowingTaskGroup { group in
    for (position, workflow) in deployWorkflows.enumerated() {
      group.addTask { (position, try await latestDeploy(of: workflow)) }
    }
    var found: [(position: Int, deploy: Deploy)] = []
    for try await (position, deploy) in group {
      if let deploy { found.append((position, deploy)) }
    }
    return found.sorted { $0.position < $1.position }.map(\.deploy)
  }
}

/// Keeps the newest run of each name, deploys first, then anything that needs attention.
private func unique(_ checks: [Check]) -> [Check] {
  var seen: Set<String> = []
  return checks.filter { seen.insert($0.name).inserted }.sorted { left, right in
    let leftDeploys = left.name.hasPrefix("deploy")
    let rightDeploys = right.name.hasPrefix("deploy")
    if leftDeploys != rightDeploys { return leftDeploys }
    if left.outcome != right.outcome { return left.outcome < right.outcome }
    return left.name < right.name
  }
}

private func apiStatus() async -> Check {
  var request = URLRequest(url: apiStatusURL, cachePolicy: .reloadIgnoringLocalCacheData)
  request.timeoutInterval = 10
  let code = (try? await URLSession.shared.data(for: request).1 as? HTTPURLResponse)?.statusCode
  return Check(
    name: code.map { "Production API \($0)" } ?? "Production API unreachable",
    outcome: code == 200 ? .passed : .failed,
    url: apiStatusURL)
}

private func checkoutSummary() async throws -> String {
  let branch = try await output(of: ["git", "branch", "--show-current"])
  let changes = try await output(of: ["git", "status", "--porcelain"])
  let name = String(decoding: branch, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
  let count = String(decoding: changes, as: UTF8.self).split(separator: "\n").count
  return "\(name) · \(count) uncommitted"
}

@MainActor
@Observable
final class Dashboard {
  private(set) var api: Check?
  private(set) var checkout = ""
  private(set) var deploys: [Deploy] = []
  private(set) var pullRequests: [CheckGroup] = []
  private(set) var commits: [CheckGroup] = []
  private(set) var updatedAt: Date?
  private(set) var problem: String?
  private(set) var isRefreshing = false

  /// A failed refresh keeps the last good data on screen and says what went wrong.
  func refresh() async {
    guard !isRefreshing else { return }
    isRefreshing = true
    defer { isRefreshing = false }
    async let status = apiStatus()
    async let summary = checkoutSummary()
    async let pulls = openPullRequests()
    async let main = recentMainCommits()
    async let production = latestDeploys()
    api = await status
    do {
      (checkout, deploys, pullRequests, commits) = try await (summary, production, pulls, main)
      updatedAt = .now
      problem = nil
    } catch {
      problem = error.localizedDescription
    }
  }
}

// MARK: - Type

/// Geist Serif for headings, Geist Mono for everything else.
enum Typeface {
  private static let files = [
    "scripts/fonts/GeistSerif-Regular.ttf",
    "apps/omiro/assets/fonts/GeistMono-Regular.otf",
  ]

  static func register() throws {
    for file in files {
      let url = repositoryRoot.appending(path: file)
      guard CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) else {
        throw CommandError(errorDescription: "Could not load the font at \(url.path).")
      }
    }
  }

  static func serif(_ size: CGFloat) -> Font { .custom("GeistSerif-Regular", size: size) }
  static func mono(_ size: CGFloat) -> Font { .custom("GeistMono-Regular", size: size) }
}

private let rowFill = Color.white.opacity(0.06)

// MARK: - Views

struct Row<Content: View>: View {
  let outcome: Outcome
  let url: URL?
  @ViewBuilder let content: Content

  var body: some View {
    let row = HStack(spacing: 10) {
      Image(systemName: outcome.symbol).foregroundStyle(outcome.color)
      content
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 10)
    .padding(.vertical, 7)
    .background(
      outcome == .failed ? outcome.color.opacity(0.18) : rowFill, in: .rect(cornerRadius: 6))

    if let url {
      Link(destination: url) { row.contentShape(.rect) }.buttonStyle(.plain)
    } else {
      row
    }
  }
}

struct CheckRow: View {
  let check: Check

  var body: some View {
    Row(outcome: check.outcome, url: check.url) {
      Text(check.name).lineLimit(1).truncationMode(.middle)
    }
    .help(check.name)
  }
}

struct DeployRow: View {
  let deploy: Deploy
  let title: String?

  var body: some View {
    Row(outcome: deploy.outcome, url: deploy.url) {
      Text(deploy.name.replacing("deploy-", with: "")).frame(width: 120, alignment: .leading)
      Text(deploy.state).frame(width: 100, alignment: .leading)
      Text(deploy.updatedAt.formatted(.relative(presentation: .named)))
        .frame(width: 130, alignment: .leading)
      Text(deploy.commit.prefix(9)).foregroundStyle(.secondary)
      Text(title ?? "").foregroundStyle(.secondary).lineLimit(1)
    }
    .help(title ?? deploy.name)
  }
}

/// A pull request or commit heading with its checks listed under it.
struct CheckGroupRows: View {
  let group: CheckGroup

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Row(outcome: group.outcome, url: group.url) {
        VStack(alignment: .leading, spacing: 3) {
          Text(group.title).font(Typeface.serif(17)).lineLimit(2)
          Text(group.subtitle).font(Typeface.mono(11)).foregroundStyle(.secondary)
        }
      }
      VStack(spacing: 3) {
        ForEach(group.checks) { CheckRow(check: $0) }
      }
      .padding(.leading, 24)
    }
  }
}

/// A section that opens and closes. Its header keeps the worst result visible while closed.
struct AccordionSection<Content: View>: View {
  let title: String
  let summary: String
  let outcome: Outcome
  @State var isExpanded: Bool
  @ViewBuilder let content: Content

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Button {
        withAnimation(.snappy) { isExpanded.toggle() }
      } label: {
        HStack(spacing: 10) {
          Image(systemName: isExpanded ? "chevron.down" : "chevron.right").frame(width: 16)
          Text(title).font(Typeface.serif(24))
          Spacer()
          Text(summary).foregroundStyle(.secondary)
          Image(systemName: outcome.symbol).foregroundStyle(outcome.color)
        }
        .padding(.vertical, 6)
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityValue(isExpanded ? "expanded" : "collapsed")
      if isExpanded {
        content
      }
      Divider()
    }
  }
}

struct DashboardContent: View {
  let dashboard: Dashboard
  /// Snapshots can't be clicked, so they open every section.
  var expandsEverything = false

  private var emptyText: String { dashboard.updatedAt == nil ? "Loading…" : "Nothing here." }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if let problem = dashboard.problem {
        Label(problem, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
      }
      production
      groups("Open pull requests", dashboard.pullRequests)
      groups("Recent commits on main", dashboard.commits)
      Text(footer).font(Typeface.mono(11)).foregroundStyle(.secondary)
    }
    .font(Typeface.mono(12))
    .foregroundStyle(.white)
    .padding(20)
  }

  private var footer: String {
    let updated = dashboard.updatedAt.map {
      "Updated \($0.formatted(date: .omitted, time: .standard))"
    }
    return [updated, dashboard.checkout].compactMap(\.self).joined(separator: " · ")
  }

  private var production: some View {
    let outcomes = dashboard.deploys.map(\.outcome) + [dashboard.api?.outcome].compactMap(\.self)
    return AccordionSection(
      title: "Production",
      summary: dashboard.api?.name ?? "",
      outcome: outcomes.min() ?? .running,
      isExpanded: true
    ) {
      VStack(spacing: 3) {
        if let api = dashboard.api {
          CheckRow(check: api)
        }
        ForEach(dashboard.deploys) { deploy in
          DeployRow(
            deploy: deploy,
            title: dashboard.commits.first { $0.id == deploy.commit }?.title)
        }
        if dashboard.deploys.isEmpty {
          Text(emptyText).foregroundStyle(.secondary)
        }
      }
    }
  }

  private func groups(_ title: String, _ groups: [CheckGroup]) -> some View {
    let failing = groups.count { $0.outcome == .failed }
    return AccordionSection(
      title: title,
      summary: failing == 0 ? "\(groups.count)" : "\(groups.count) · \(failing) failing",
      outcome: groups.map(\.outcome).min() ?? .running,
      isExpanded: expandsEverything
    ) {
      VStack(alignment: .leading, spacing: 14) {
        if groups.isEmpty {
          Text(emptyText).foregroundStyle(.secondary)
        }
        ForEach(groups) { CheckGroupRows(group: $0) }
      }
    }
  }
}

struct DashboardWindow: View {
  let dashboard: Dashboard

  var body: some View {
    ScrollView { DashboardContent(dashboard: dashboard) }
      .background(.black)
      .preferredColorScheme(.dark)
      .toolbar {
        Button("Refresh", systemImage: "arrow.clockwise") {
          Task { await dashboard.refresh() }
        }
        .keyboardShortcut("r")
        .disabled(dashboard.isRefreshing)
      }
      .task {
        while !Task.isCancelled {
          await dashboard.refresh()
          try? await Task.sleep(for: refreshInterval)
        }
      }
  }
}

// MARK: - Icon

/// A human figure and a "CI" tag in Matrix green on black, to find in the app switcher. The colors
/// are fixed and say nothing about build results.
struct AppIcon: View {
  /// The phosphor green of The Matrix.
  private let phosphor = Color(red: 0, green: 1, blue: 0.25)

  var body: some View {
    // Sizes follow Apple's 1024-point icon grid: an 824-point tile with a clear margin around it.
    ZStack {
      Image(systemName: "figure.arms.open")
        .resizable()
        .scaledToFit()
        .frame(height: 480)
        .foregroundStyle(phosphor)
        .offset(y: -128)
      Text("CI")
        .font(Typeface.mono(180))
        .foregroundStyle(.black)
        .frame(width: 400, height: 220)
        .background(phosphor, in: .capsule)
        .offset(y: 242)
    }
    .frame(width: 824, height: 824)
    .background(
      LinearGradient(
        colors: [Color(red: 0, green: 0.16, blue: 0.04), .black],
        startPoint: .top, endPoint: .bottom),
      in: .rect(cornerRadius: 185, style: .continuous)
    )
    .frame(width: 1024, height: 1024)
  }
}

// MARK: - Launch

final class AppDelegate: NSObject, NSApplicationDelegate {
  func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }
}

@MainActor
private func writeSnapshot(of dashboard: Dashboard, to path: String) throws {
  let renderer = ImageRenderer(
    content: DashboardContent(dashboard: dashboard, expandsEverything: true)
      .frame(width: 980)
      .background(.black)
      .environment(\.colorScheme, .dark))
  renderer.scale = 2
  guard let image = renderer.cgImage,
    let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
  else { throw CommandError(errorDescription: "Could not render the snapshot.") }
  try png.write(to: URL(fileURLWithPath: path))
}

try Typeface.register()
let dashboard = Dashboard()
let arguments = CommandLine.arguments

if let flag = arguments.firstIndex(of: "--snapshot"), arguments.indices.contains(flag + 1) {
  await dashboard.refresh()
  try writeSnapshot(of: dashboard, to: arguments[flag + 1])
  if let problem = dashboard.problem {
    FileHandle.standardError.write(Data("\(problem)\n".utf8))
    exit(1)
  }
} else {
  let app = NSApplication.shared
  let delegate = AppDelegate()
  let window = NSWindow(
    contentViewController: NSHostingController(rootView: DashboardWindow(dashboard: dashboard)))
  window.title = "Hominem CI"
  window.appearance = NSAppearance(named: .darkAqua)
  window.backgroundColor = .black
  window.titlebarAppearsTransparent = true
  window.setContentSize(NSSize(width: 980, height: 800))
  window.center()
  app.delegate = delegate
  // A script has no app bundle to carry an icon, so it's drawn at launch: onto the binary, which
  // macOS reads to identify the app, and onto the running app once it has joined the Dock.
  let icon = ImageRenderer(content: AppIcon()).nsImage
  NSWorkspace.shared.setIcon(icon, forFile: arguments[0])
  app.setActivationPolicy(.regular)
  app.applicationIconImage = icon
  window.makeKeyAndOrderFront(nil)
  app.activate()
  app.run()
}
