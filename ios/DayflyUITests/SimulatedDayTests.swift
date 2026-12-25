import XCTest

/// Taps through a whole simulated day the way a person would: four clips, last look, film, Photos, share sheet.
final class SimulatedDayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() { continueAfterFailure = false }

  private func button(_ label: String) -> XCUIElement {
    app.webViews.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", label, label + " a clip.")).firstMatch
  }

  private func tap(_ label: String, within seconds: TimeInterval = 30, file: StaticString = #filePath, line: UInt = #line) {
    let found = button(label)
    XCTAssertTrue(found.waitForExistence(timeout: seconds), "No button called \(label)", file: file, line: line)
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true AND hittable == true"), object: found)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: seconds), .completed, "\(label) cannot be tapped", file: file, line: line)
    found.tap()
  }

  private func shot(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }

  func testWholeDay() {
    app.launchArguments = ["-sim"]
    app.launch()
    XCTAssertTrue(button("Next moment").waitForExistence(timeout: 60), "The simulated day did not open")
    shot("1-camera")

    for clip in 1...4 {
      if clip > 1 { tap("Next moment"); sleep(2) }
      tap("Record")
      tap("Keep", within: 60) // countdown, five seconds of recording, then the preview
      sleep(2)
      shot("2-kept-\(clip)")
    }

    tap("Skip to evening")
    sleep(2)
    shot("3-evening")
    tap("Review my day")
    sleep(2)
    shot("4-last-look")
    tap("Make my film")
    tap("Make the film")
    sleep(2)
    shot("5-making")
    XCTAssertTrue(button("Save").waitForExistence(timeout: 240), "The film was not made")
    sleep(2)
    shot("6-film")

    tap("Save")
    let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let allow = system.alerts.buttons.matching(NSPredicate(format: "label == 'Allow' OR label == 'OK' OR label BEGINSWITH 'Allow '")).firstMatch
    if allow.waitForExistence(timeout: 15) { shot("7-photos-permission"); allow.tap() }
    let saved = app.webViews.staticTexts["Saved to Photos"]
    XCTAssertTrue(saved.waitForExistence(timeout: 30), "The film was not saved to Photos")
    shot("8-saved")

    tap("Share")
    sleep(6)
    shot("9-share")
  }
}
