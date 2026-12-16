// /app/features/novelcrafter/components/storyBibleWorkspaceConfig.ts
import type {
  NovelcrafterPovOption,
  NovelcrafterStyleMode,
  NovelcrafterTenseOption,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";

export const STYLE_MODE_LABELS: Record<
  NovelcrafterStyleMode,
  { title: TranslationKey; desc: TranslationKey }
> = {
  featured: { title: "novelcrafterStyleFeatured", desc: "novelcrafterStyleFeaturedDesc" },
  match: { title: "novelcrafterStyleMatch", desc: "novelcrafterStyleMatchDesc" },
  custom: { title: "novelcrafterStyleCustom", desc: "novelcrafterStyleCustomDesc" },
};

export const POV_LABELS: Record<NovelcrafterPovOption, TranslationKey> = {
  first_person: "novelcrafterPovFirst",
  second_person: "novelcrafterPovSecond",
  third_person_limited: "novelcrafterPovThirdLimited",
  third_person_omniscient: "novelcrafterPovThirdOmniscient",
  third_person_objective: "novelcrafterPovThirdObjective",
};

export const TENSE_LABELS: Record<NovelcrafterTenseOption, TranslationKey> = {
  past: "novelcrafterTensePast",
  present: "novelcrafterTensePresent",
  future: "novelcrafterTenseFuture",
};

export const ALL_BIBLE_SECTIONS: ReadonlyArray<NovelcrafterBibleSectionId> = [
  "braindump",
  "genre",
  "style",
  "synopsis",
  "outline",
  "codex",
];

export const VISIBILITY_PROP_BY_SECTION: Record<NovelcrafterBibleSectionId, keyof StoryBible> = {
  braindump: "braindumpVisibleToAI",
  genre: "genreVisibleToAI",
  style: "styleVisibleToAI",
  synopsis: "synopsisVisibleToAI",
  outline: "outlineVisibleToAI",
  codex: "charactersVisibleToAI",
};

export const BIBLE_TEXTAREA_CLS =
  "w-full rounded-xl border border-(--line) bg-(--surface) px-4 py-3 text-[14px] leading-[1.65] text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y";

export function createAllBibleSectionsOpenState(
  open: boolean
): Record<NovelcrafterBibleSectionId, boolean> {
  return Object.fromEntries(ALL_BIBLE_SECTIONS.map((s) => [s, open])) as Record<
    NovelcrafterBibleSectionId,
    boolean
  >;
}
