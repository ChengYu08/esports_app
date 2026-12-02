struct CarrierAuthResponseTests {
  private func expect(_ result: CarrierAuthResponse, _ expected: CarrierAuthResponse) {
    precondition(result == expected, "返回码解析结果不符合预期：\(result)")
  }
  func testAuthorizationToken() {
    expect(CarrierAuthResponse.parse(["resultCode": "600000", "token": "token"]), .authorized("token"))
  }

  func testPresentationIsNotCompletion() {
    expect(CarrierAuthResponse.parse(["resultCode": "600001"]), .presented)
  }

  func testSwitchAndExitRemainDistinct() {
    expect(CarrierAuthResponse.parse(["resultCode": "700001"]), .cancelled("USER_SWITCHED"))
    for code in ["700000", "700010", "700011", "700020"] {
      expect(CarrierAuthResponse.parse(["resultCode": code]), .cancelled("USER_EXITED"))
    }
  }

  func testProtocolInteractionsKeepPageOpen() {
    for code in ["700002", "700003", "700004", "700005", "700006", "700007", "700008", "700009"] {
      expect(CarrierAuthResponse.parse(["resultCode": code]), .intermediate(code))
    }
  }

  func testKnownFailuresCompleteRequest() {
    for code in ["600002", "600011", "600015", "700099"] {
      expect(CarrierAuthResponse.parse(["resultCode": code]), .failed)
    }
  }

  func testUnknownCallbacksDoNotClosePage() {
    expect(CarrierAuthResponse.parse([:]), .intermediate("unknown"))
    expect(CarrierAuthResponse.parse(["resultCode": "800001"]), .intermediate("800001"))
    expect(CarrierAuthResponse.parse(["resultCode": "600000", "token": ""]), .intermediate("600000"))
  }

}

@main
struct CarrierAuthResponseTestRunner {
  static func main() {
    let tests = CarrierAuthResponseTests()
    tests.testAuthorizationToken()
    tests.testPresentationIsNotCompletion()
    tests.testSwitchAndExitRemainDistinct()
    tests.testProtocolInteractionsKeepPageOpen()
    tests.testKnownFailuresCompleteRequest()
    tests.testUnknownCallbacksDoNotClosePage()
    print("6 项 iOS 原生返回码回归测试通过")
  }
}
