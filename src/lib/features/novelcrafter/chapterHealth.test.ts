// /lib/features/novelcrafter/chapterHealth.test.ts
import { describe, expect, it } from "vitest";
import { analyzeChapterHealth } from "./chapterHealth";

describe("chapterHealth", () => {
  it("returns null score for very short drafts (<40 words)", () => {
    const res = analyzeChapterHealth("Mưa rơi nhẹ ngoài sân.");
    expect(res.score).toBeNull();
    expect(res.level).toBeNull();
    expect(res.clicheCount).toBe(0);
  });

  it("detects VI/EN AI-slop clichés, dialogue ratio, and repeated paragraph openers", () => {
    const prose = [
      "Anh bước vào phòng. Tim đập thình thịch khi nhìn thấy chiếc đồng hồ cũ. Một cảm giác kỳ lạ tràn qua vai.",
      "Anh bước vào bếp. Không khí trở nên căng thẳng giữa hai người đang im lặng nhìn tách trà nguội lạnh trên bàn.",
      "“Anh vẫn giữ lá thư đó sao?” cô hỏi khẽ, tay không rời khỏi quai cốc sứ đã sứt mẻ từ mùa mưa năm ngoái.",
      "Mưa ngoài hiên rơi dày thêm từng đợt, đập lộp bộp xuống mái tôn cũ kỹ khiến câu chuyện bị ngắt quãng giữa chừng.",
    ].join("\n\n");

    const report = analyzeChapterHealth(prose);
    expect(report.wordCount).toBeGreaterThanOrEqual(40);
    expect(report.clicheCount).toBe(3);
    expect(report.repeatedOpenersCount).toBe(1);
    expect(report.dialoguePct).toBe(25);
    expect(report.score).not.toBeNull();
    expect(report.score!).toBeLessThan(80);
  });

  it("scores clean balanced prose strongly", () => {
    const clean = [
      "Mưa quất xéo qua khe cửa gỗ cũ, kéo theo mùi đất ẩm từ cuối ngõ. Lâm đặt chiếc đồng hồ chết xuống mặt bàn.",
      "“Còn giữ ảnh hôm đó không?” chủ quán hỏi, mắt vẫn cúi xuống ấm trà đang sôi lăn tăn.",
      "Lâm mở ví, rút ra nửa tấm phim đã sờn mép. Chiếc kim giây trên bàn bỗng nhích nhẹ qua vạch số ba.",
      "Tiếng bước chân ngoài mái hiên chợt dừng lại. Một bóng người đứng khuất sau màn mưa trắng xóa.",
    ].join("\n\n");
    const report = analyzeChapterHealth(clean);
    expect(report.clicheCount).toBe(0);
    expect(report.repeatedOpenersCount).toBe(0);
    expect(report.level).toBe("strong");
    expect(report.score!).toBeGreaterThanOrEqual(85);
  });
});
