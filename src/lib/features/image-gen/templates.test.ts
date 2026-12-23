import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { IMAGE_TEMPLATES, TEMPLATE_PREVIEW_DIMENSIONS } from "./templates";

describe("Image Generation Templates (TC-IMG-01)", () => {
  it("should contain exactly 18 curated templates", () => {
    expect(Array.isArray(IMAGE_TEMPLATES)).toBe(true);
    expect(IMAGE_TEMPLATES.length).toBe(18);
  });

  it("should have valid bilingual structure and required fields for each template", () => {
    for (const template of IMAGE_TEMPLATES) {
      expect(template.id, "template id is required").toBeTruthy();
      expect(typeof template.id).toBe("string");

      // Name bilingual
      expect(template.name).toBeDefined();
      expect(template.name.en, `name.en is required for ${template.id}`).toBeTruthy();
      expect(template.name.vi, `name.vi is required for ${template.id}`).toBeTruthy();

      // Description bilingual
      expect(template.description).toBeDefined();
      expect(template.description.en, `description.en is required for ${template.id}`).toBeTruthy();
      expect(template.description.vi, `description.vi is required for ${template.id}`).toBeTruthy();

      // Prompt and properties
      expect(template.prompt, `prompt is required for ${template.id}`).toBeTruthy();
      expect(template.prompt.trim().length).toBeGreaterThan(10);
      expect(template.previewUrl, `previewUrl is required for ${template.id}`).toBeTruthy();
      expect(typeof template.requiresPhoto).toBe("boolean");
      expect(template.style, `style is required for ${template.id}`).toBeTruthy();
    }
  });

  it("should have unique IDs across all templates", () => {
    const ids = IMAGE_TEMPLATES.map((t) => t.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(18);
  });

  it("should have exact IDs for the first 6 featured templates shown by default", () => {
    const firstSixIds = IMAGE_TEMPLATES.slice(0, 6).map((t) => t.id);
    expect(firstSixIds).toEqual(["anime", "cinematic", "clay", "neon", "headshot", "watercolor"]);
  });

  it("should use clear, unambiguous Vietnamese names and descriptions for anime, bronze, and marble", () => {
    const byId = new Map(IMAGE_TEMPLATES.map((t) => [t.id, t]));
    expect(byId.get("anime")?.description.vi).toBe("Chuyển ảnh sang phong cách anime");
    expect(byId.get("bronze")?.name.vi).toBe("Tượng đồng");
    expect(byId.get("marble")?.name.vi).toBe("Đá cẩm thạch");
    expect(byId.get("bronze")?.name.vi).not.toBe("Đồng");
    expect(byId.get("marble")?.name.vi).not.toBe("Cẩm thạch");
  });

  it("TC-OPT-01 & TC-OPT-02: uses optimized WebP assets on disk with no leftover PNGs", () => {
    expect(TEMPLATE_PREVIEW_DIMENSIONS).toEqual({ width: 512, height: 384 });

    const seenUrls = new Set<string>();
    let totalBytes = 0;

    for (const template of IMAGE_TEMPLATES) {
      expect(template.previewUrl).toMatch(/^\/templates\/[a-z0-9_]+\.webp$/);
      expect(seenUrls.has(template.previewUrl)).toBe(false);
      seenUrls.add(template.previewUrl);

      const filePath = path.resolve(process.cwd(), "public", template.previewUrl.slice(1));
      expect(fs.existsSync(filePath), `${filePath} must exist`).toBe(true);

      const buf = fs.readFileSync(filePath);
      expect(buf.byteLength).toBeGreaterThan(0);
      expect(buf.byteLength).toBeLessThanOrEqual(100 * 1024);
      expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
      totalBytes += buf.byteLength;
    }

    expect(totalBytes).toBeLessThanOrEqual(1024 * 1024);

    const templatesDir = path.resolve(process.cwd(), "public/templates");
    const leftoverPngs = fs.readdirSync(templatesDir).filter((f) => f.endsWith(".png"));
    expect(leftoverPngs).toEqual([]);

    // Also verify compressed provider icon gemini.png
    const geminiPath = path.resolve(process.cwd(), "public/assets/providers/gemini.png");
    expect(fs.existsSync(geminiPath)).toBe(true);
    const geminiBuf = fs.readFileSync(geminiPath);
    expect(geminiBuf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(geminiBuf.byteLength).toBeLessThan(30 * 1024);
  });
});
