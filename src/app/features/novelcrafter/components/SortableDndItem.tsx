// /app/features/novelcrafter/components/SortableDndItem.tsx
"use client";

import React, { useLayoutEffect, useRef } from "react";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

export interface SortableRenderHandle {
  setNodeRef: (node: HTMLElement | null) => void;
  setActivatorNodeRef: (node: HTMLElement | null) => void;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  isDragging: boolean;
}

export interface SortableDndItemProps {
  id: string;
  data?: Record<string, unknown>;
  disabled?: boolean;
  children: (handle: SortableRenderHandle) => React.ReactNode;
}

/** Sortable wrapper applying transform/transition imperatively on ref so JSX remains style-prop free. */
export default function SortableDndItem({
  id,
  data,
  disabled = false,
  children,
}: SortableDndItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef: dndSetNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, data, disabled });

  const domRef = useRef<HTMLElement | null>(null);

  const setNodeRef = (node: HTMLElement | null) => {
    domRef.current = node;
    dndSetNodeRef(node);
  };

  useLayoutEffect(() => {
    const el = domRef.current;
    if (!el) return;
    el.style.transform = CSS.Transform.toString(transform) ?? "";
    el.style.transition = transition ?? "";
  }, [transform, transition]);

  return (
    <>
      {children({
        setNodeRef,
        setActivatorNodeRef,
        attributes,
        listeners,
        isDragging,
      })}
    </>
  );
}
