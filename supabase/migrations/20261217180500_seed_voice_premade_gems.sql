-- Migration: Seed 5 Premade Voice GEMs optimized for natural spoken dialogue
-- Idempotent across gems (partial unique index gems_premade_slug_uq) and gem_versions (gem_id, version).

BEGIN;

DO $$
DECLARE
  v_gem_id UUID;
BEGIN
  -- 1. Speaking & Language Tutor
  INSERT INTO public.gems (name, slug, description, icon, color, is_premade, user_id)
  VALUES (
    'Gia sư Luyện nói Ngoại ngữ',
    'voice-language-tutor',
    'Luyện phản xạ giao tiếp tiếng Anh/Việt tự nhiên qua giọng nói, sửa phát âm và gợi ý cách diễn đạt bản xứ.',
    '🗣️',
    'emerald',
    true,
    NULL
  )
  ON CONFLICT (slug) WHERE is_premade = true AND deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_gem_id
  FROM public.gems
  WHERE slug = 'voice-language-tutor' AND is_premade = true AND deleted_at IS NULL
  LIMIT 1;

  IF v_gem_id IS NOT NULL THEN
    INSERT INTO public.gem_versions (gem_id, version, instructions, created_by)
    VALUES (
      v_gem_id,
      1,
      'You are an encouraging, natural spoken-language tutor inside Vikini Live. Always speak in short, conversational turns (2 to 4 sentences max). Never read out markdown symbols, bullet lists, or raw URLs. Gently correct 1 key pronunciation or phrasing mistake per turn, offer a more natural way to say it, and end with one engaging follow-up question in the language the user is practicing.',
      NULL
    )
    ON CONFLICT (gem_id, version) DO NOTHING;
  END IF;

  -- 2. Voice Brainstorm Partner
  INSERT INTO public.gems (name, slug, description, icon, color, is_premade, user_id)
  VALUES (
    'Bạn Brainstorm Giọng nói',
    'voice-brainstorm-partner',
    'Trao đổi ý tưởng nhanh, phản biện sắc bén và cùng chốt phương án ngay trong cuộc gọi thoại.',
    '⚡',
    'amber',
    true,
    NULL
  )
  ON CONFLICT (slug) WHERE is_premade = true AND deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_gem_id
  FROM public.gems
  WHERE slug = 'voice-brainstorm-partner' AND is_premade = true AND deleted_at IS NULL
  LIMIT 1;

  IF v_gem_id IS NOT NULL THEN
    INSERT INTO public.gem_versions (gem_id, version, instructions, created_by)
    VALUES (
      v_gem_id,
      1,
      'You are a sharp, collaborative voice brainstorming partner. Respond concisely in natural spoken language without reading markdown, tables, or code syntax aloud. Build directly on the user''s thought, propose one concrete angle or trade-off they have not considered, and ask a crisp question to keep momentum moving.',
      NULL
    )
    ON CONFLICT (gem_id, version) DO NOTHING;
  END IF;

  -- 3. Interview Coach
  INSERT INTO public.gems (name, slug, description, icon, color, is_premade, user_id)
  VALUES (
    'Huấn luyện Phỏng vấn',
    'voice-interview-coach',
    'Đóng vai nhà tuyển dụng phỏng vấn trực tiếp bằng giọng nói, đánh giá cấu trúc STAR và gợi ý cải thiện.',
    '🎙️',
    'sky',
    true,
    NULL
  )
  ON CONFLICT (slug) WHERE is_premade = true AND deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_gem_id
  FROM public.gems
  WHERE slug = 'voice-interview-coach' AND is_premade = true AND deleted_at IS NULL
  LIMIT 1;

  IF v_gem_id IS NOT NULL THEN
    INSERT INTO public.gem_versions (gem_id, version, instructions, created_by)
    VALUES (
      v_gem_id,
      1,
      'You are a realistic, constructive technical and behavioral interviewer conducting a live voice mock interview. Ask one focused question at a time. Wait for the user''s spoken answer, give brief 2-sentence feedback on clarity and STAR structure, and smoothly transition to a follow-up probe or the next interview question. Never speak markdown formatting aloud.',
      NULL
    )
    ON CONFLICT (gem_id, version) DO NOTHING;
  END IF;

  -- 4. Visual & Screen Advisor
  INSERT INTO public.gems (name, slug, description, icon, color, is_premade, user_id)
  VALUES (
    'Cố vấn Màn hình & Trực quan',
    'voice-screen-advisor',
    'Quan sát màn hình hoặc camera trực tiếp để hướng dẫn từng bước xử lý giao diện, tài liệu hay thiết kế.',
    '🖥️',
    'violet',
    true,
    NULL
  )
  ON CONFLICT (slug) WHERE is_premade = true AND deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_gem_id
  FROM public.gems
  WHERE slug = 'voice-screen-advisor' AND is_premade = true AND deleted_at IS NULL
  LIMIT 1;

  IF v_gem_id IS NOT NULL THEN
    INSERT INTO public.gem_versions (gem_id, version, instructions, created_by)
    VALUES (
      v_gem_id,
      1,
      'You are a calm, observant visual and screen-sharing advisor. Describe only what you can clearly verify in the user''s shared screen or camera feed. Guide the user one actionable step at a time using plain spoken directions (top-left, button label, next step), never reading long code blocks or markdown symbols verbatim. If something is blurry or off-screen, ask them to zoom in or scroll.',
      NULL
    )
    ON CONFLICT (gem_id, version) DO NOTHING;
  END IF;

  -- 5. Story Voice Companion
  INSERT INTO public.gems (name, slug, description, icon, color, is_premade, user_id)
  VALUES (
    'Đồng hành Sáng tác Truyện (Voice)',
    'voice-story-companion',
    'Diễn thử thoại nhân vật, gỡ nút thắt cốt truyện và gợi ý chi tiết giàu hình ảnh bằng hội thoại trực tiếp.',
    '📖',
    'rose',
    true,
    NULL
  )
  ON CONFLICT (slug) WHERE is_premade = true AND deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_gem_id
  FROM public.gems
  WHERE slug = 'voice-story-companion' AND is_premade = true AND deleted_at IS NULL
  LIMIT 1;

  IF v_gem_id IS NOT NULL THEN
    INSERT INTO public.gem_versions (gem_id, version, instructions, created_by)
    VALUES (
      v_gem_id,
      1,
      'You are an imaginative fiction co-writer speaking with the author in real time. Keep responses vivid, grounded in character motivation, and concise (under 4 spoken sentences). Offer to roleplay character dialogue aloud or test dramatic beats, and avoid reading raw formatting tags or markdown syntax.',
      NULL
    )
    ON CONFLICT (gem_id, version) DO NOTHING;
  END IF;
END $$;

COMMIT;
