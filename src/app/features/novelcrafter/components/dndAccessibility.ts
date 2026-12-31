import type { Announcements, ScreenReaderInstructions, UniqueIdentifier } from "@dnd-kit/core";
import type { TranslationKey } from "@/lib/utils/translations";

type TranslateFn = (key: TranslationKey) => string;

export interface DndAccessibilityConfig {
  screenReaderInstructions: ScreenReaderInstructions;
  announcements: Announcements;
}

export function buildDndAccessibility(
  t: TranslateFn,
  resolveLabel: (id: UniqueIdentifier) => string
): DndAccessibilityConfig {
  return {
    screenReaderInstructions: {
      draggable: t("ncDndInstructions"),
    },
    announcements: {
      onDragStart({ active }) {
        return t("ncDndPickedUp").replace("{item}", resolveLabel(active.id));
      },
      onDragOver({ active, over }) {
        if (!over) return "";
        return t("ncDndMovedOver")
          .replace("{item}", resolveLabel(active.id))
          .replace("{over}", resolveLabel(over.id));
      },
      onDragEnd({ active, over }) {
        if (!over) {
          return t("ncDndCancelled").replace("{item}", resolveLabel(active.id));
        }
        return t("ncDndDropped")
          .replace("{item}", resolveLabel(active.id))
          .replace("{over}", resolveLabel(over.id));
      },
      onDragCancel({ active }) {
        return t("ncDndCancelled").replace("{item}", resolveLabel(active.id));
      },
    },
  };
}
