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
    expect(report.cjkLeakCount).toBe(0);
    expect(report.cjkLeakSamples).toEqual([]);
  });

  it("TC-D3-08 / NP-01: detects stray CJK/Hanzi leaks in VI/EN prose, caps samples at 5, avoids false positives on Chinese/Japanese, and keeps score null <40 words", () => {
    const leaked = [
      "Mưa rơi trên mái ngói cũ. Mỗi cây một毛病 riêng không ai sửa nổi suốt mùa mưa kéo dài.",
      "Người đàn ông搬家 ở cuối con hẻm nhỏ, giữ kín bí mật từ năm ngoái và chưa từng kể với ai.",
      "Cô lặng lẽ mở phong bì mực đỏ dưới ánh đèn vàng leo lét của gian phòng gỗ yên ắng.",
      "Ngoài hiên tiếng bước chân bỗng ngừng lại ngay trước bậc thềm đá đã phủ kín rêu xanh.",
    ].join("\n\n");
    const leakedReport = analyzeChapterHealth(leaked);
    expect(leakedReport.cjkLeakCount).toBe(2);
    expect(leakedReport.cjkLeakSamples).toHaveLength(2);
    expect(leakedReport.cjkLeakSamples[0]).toContain("毛病");
    expect(leakedReport.cjkLeakSamples[1]).toContain("搬家");
    expect(leakedReport.score).not.toBeNull();
    expect(leakedReport.score!).toBe(80); // 92 - 12 (no +4 bonus when CJK leaks > 0)

    // Short draft (<40 words) keeps score null while still surfacing cjkLeakCount
    const shortLeaked = analyzeChapterHealth("Mưa theo他 tràn vào phòng.");
    expect(shortLeaked.score).toBeNull();
    expect(shortLeaked.level).toBeNull();
    expect(shortLeaked.cjkLeakCount).toBe(1);
    expect(shortLeaked.cjkLeakSamples[0]).toContain("他");

    // >6 leaks caps samples at 5 and deduction at 25
    const manyLeaks = Array.from(
      { length: 8 },
      (_, idx) =>
        `Đoạn số ${idx + 1} có một cụm chữ lạ 测${idx} nằm giữa câu văn tiếng Việt bình thường.`
    ).join(" ");
    const manyReport = analyzeChapterHealth(manyLeaks);
    expect(manyReport.cjkLeakCount).toBe(8);
    expect(manyReport.cjkLeakSamples).toHaveLength(5);
    expect(manyReport.score).toBe(67); // 92 - 25 cap

    // Pure Chinese prose must never trigger false positives
    const chineseProse =
      "雨落在青瓦屋顶上，他静静地站在窗边，看着巷口那盏昏黄的路灯在夜风中轻轻摇晃。屋内的钟声突然停了下来，空气仿佛在这一瞬间凝固。";
    const zhReport = analyzeChapterHealth(chineseProse);
    expect(zhReport.cjkLeakCount).toBe(0);
    expect(zhReport.cjkLeakSamples).toEqual([]);
  });
});
