import Testing
import WatchPresentation

struct CheckingDotsTests {
  @Test func blueIsTheDefaultAndAnUnknownSettingFallsBackToIt() {
    #expect(CheckingStyle(saved: nil) == .blue)
    #expect(CheckingStyle(saved: "pink") == .blue)
    #expect(CheckingStyle(saved: "rainbow") == .rainbow)
  }

  @Test func blueIsOneColourEverywhere() {
    let top = CheckingDots.color(style: .blue, height: 0, drift: 0)
    let bottom = CheckingDots.color(style: .blue, height: 1, drift: 0.7)
    #expect(top == bottom)
  }

  @Test func theRainbowIsTheSixStripesInOrderTopToBottom() {
    let heights = [0.05, 0.2, 0.37, 0.53, 0.7, 0.95]
    let colors = heights.map { CheckingDots.color(style: .rainbow, height: $0, drift: 0) }
    #expect(colors == CheckingDots.stripes)
  }

  @Test func driftSlidesTheStripesDownAndWraps() {
    // Drifting by one stripe puts the red stripe where the orange one was.
    let drifted = CheckingDots.color(style: .rainbow, height: 0.2, drift: 1.0 / 6)
    #expect(drifted == CheckingDots.stripes[0])
    // At the top, the stripe that left the bottom comes back in.
    let wrapped = CheckingDots.color(style: .rainbow, height: 0.05, drift: 0.2)
    #expect(wrapped == CheckingDots.stripes[5])
  }

  @Test func ageIsSaidInTheLargestUnitThatFits() {
    let now = 100_000_000.0
    #expect(LastSeen.label(revision: nil, now: now) == nil)
    #expect(LastSeen.label(revision: now - 20_000, now: now) == "Last seen just now")
    #expect(LastSeen.label(revision: now - 12 * 60_000, now: now) == "Last seen 12 min")
    #expect(LastSeen.label(revision: now - 3 * 3_600_000, now: now) == "Last seen 3 h")
    #expect(LastSeen.label(revision: now - 50 * 3_600_000, now: now) == "Last seen 2 d")
  }
}
