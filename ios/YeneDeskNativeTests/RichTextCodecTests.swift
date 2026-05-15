import XCTest
@testable import YeneDeskNative

final class RichTextCodecTests: XCTestCase {
    func testHTMLConversionEscapesInput() {
        let html = RichTextCodec.html(fromPlainText: "One & two\n<script>")
        XCTAssertTrue(html.contains("One &amp; two"))
        XCTAssertTrue(html.contains("&lt;script&gt;"))
    }

    func testPlainTextDecodesCommonEntities() {
        let text = RichTextCodec.plainText(fromHTML: "<p>One &amp; two</p><p>Next&nbsp;line</p>")
        XCTAssertTrue(text.contains("One & two"))
        XCTAssertTrue(text.contains("Next line"))
    }
}
