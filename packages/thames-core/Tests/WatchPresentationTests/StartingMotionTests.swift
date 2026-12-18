import Testing

import WatchPresentation

struct StartingMotionTests {
  private func frame(_ tap: Double?, live: Double? = nil, still: Bool = false)
    -> StartingMotion.Frame
  {
    StartingMotion.frame(sinceTap: tap, sinceLive: live, reduceMotion: still)
  }

  @Test func nothingStartingIsTheOrdinaryOrb() {
    #expect(frame(nil) == .rest)
    #expect(frame(nil, live: 0.1) == .rest)
  }

  @Test func theIdleOrbGivesWayToADimSphereAtTheTap() {
    let start = frame(0)
    #expect(start.sphereOpacity == 0)
    #expect(start.orbOpacity == 1)
    let settled = frame(StartingMotion.fadeInSeconds)
    #expect(settled.orbOpacity == 0)
    #expect(settled.sphereOpacity > 0.3 && settled.sphereOpacity < 0.5, "dim at first")
  }

  @Test func theSphereWarmsFromMutedToFoamAndThenHolds() {
    let early = frame(0.2).color
    let warm = frame(StartingMotion.warmSeconds).color
    #expect(early.red < warm.red && early.green < warm.green)
    #expect(warm == StartingMotion.listening)
    // Nothing is known about the microphone, so a long wait changes nothing.
    #expect(frame(1.5) == frame(1.5))
    #expect(frame(1.5).color == frame(4).color)
    #expect(frame(1.5).sphereOpacity == frame(4).sphereOpacity)
    #expect(frame(4).sphereOpacity == 1)
  }

  @Test func theSphereNeverJumpsAsItSpeedsUp() {
    var last = StartingMotion.spin(after: 0)
    var step = 0.0
    while step < 2 {
      step += 0.01
      let now = StartingMotion.spin(after: step)
      #expect(now > last, "always turning forward")
      #expect(now - last < 0.04, "no jump at \(step) s")
      last = now
    }
    let slow = StartingMotion.spin(after: 0.1) - StartingMotion.spin(after: 0.09)
    let fast = StartingMotion.spin(after: 1.5) - StartingMotion.spin(after: 1.49)
    #expect(fast > slow * 3, "about 0.8 then 3 radians a second")
  }

  @Test func goingLiveContractsTheSphereIntoTheListeningOrb() {
    let halfway = frame(2, live: StartingMotion.contractSeconds / 2)
    #expect(halfway.sphereRadius < 1 && halfway.sphereRadius > 1.0 / 3)
    #expect(halfway.orbOpacity > 0 && halfway.orbOpacity < 1)
    #expect(halfway.orbScale > 0.5 && halfway.orbScale < 1)
    let done = frame(2, live: StartingMotion.contractSeconds)
    #expect(done.sphereOpacity == 0)
    #expect(done.orbOpacity == 1)
    #expect(done.orbScale == 1)
  }

  @Test func reduceMotionStepsInsteadOfFading() {
    let starting = frame(0.05, still: true)
    #expect(starting.orbOpacity == 0)
    #expect(starting.sphereOpacity == 0.35, "there at once, dim and muted, and it stays that way")
    #expect(starting.color == StartingMotion.idle)
    #expect(frame(1.5, still: true) == frame(0.3, still: true))
    let live = frame(1.5, live: 0.01, still: true)
    #expect(live.sphereOpacity == 0)
    #expect(live.orbOpacity == 1 && live.orbScale == 1)
  }
}
