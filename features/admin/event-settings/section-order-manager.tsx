"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, Eye, EyeOff, GripVertical, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SECTION_LABELS, normalizeSectionConfig, type SectionConfigItem } from "@/lib/section-registry";
import { WEDDING_SECTION_KEYS } from "@/lib/wedding-sections";
import { updateSectionConfigAction } from "@/features/admin/event-settings/actions";

interface SectionOrderManagerProps {
  eventId: string;
  initialConfig: SectionConfigItem[] | null;
  /** A wedding-design event: only the sections its page has, show/hide saved on tap, no reordering (fixed order). */
  wedding?: boolean;
  /**
   * Fired on every reorder/show-hide toggle, before "Save Section
   * Order" is pressed — lets a parent (the live preview panel in
   * event-settings-form.tsx) reflect section order/visibility changes
   * immediately, the same way every other field in that form updates
   * the preview live without a save.
   */
  onChange?: (items: SectionConfigItem[]) => void;
}

function SortableRow({
  item,
  onToggleVisible,
}: {
  item: SectionConfigItem;
  onToggleVisible: (key: SectionConfigItem["key"]) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.key,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-3 rounded-lg border border-navy-950/10 bg-white px-3 py-2.5",
        isDragging && "opacity-50 shadow-md",
        !item.visible && "bg-navy-950/[0.02]",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="tap-target flex cursor-grab items-center justify-center text-navy-700/40 hover:text-navy-700 active:cursor-grabbing"
        aria-label={`Drag to reorder ${SECTION_LABELS[item.key]}`}
      >
        <GripVertical size={18} />
      </button>
      <span className={cn("flex-1 text-sm font-medium", item.visible ? "text-navy-950" : "text-navy-700/40")}>
        {SECTION_LABELS[item.key]}
      </span>
      <button
        type="button"
        onClick={() => onToggleVisible(item.key)}
        className={cn(
          "tap-target flex items-center justify-center rounded-full px-2 py-1 text-xs",
          item.visible ? "text-gold-600 hover:bg-gold-500/10" : "text-navy-700/40 hover:bg-navy-950/5",
        )}
      >
        {item.visible ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </li>
  );
}

/**
 * Drag-and-drop reorder + show/hide for homepage sections, backed by
 * events.section_config. Hero is deliberately not included here — see
 * lib/section-registry.ts for why it always renders first and can't be
 * hidden. Built on @dnd-kit (touch-friendly, unlike raw HTML5 drag
 * events) rather than a heavier page-builder library, since the only
 * things that vary are order and visibility, not section content.
 */
export function SectionOrderManager({ eventId, initialConfig, onChange, wedding = false }: SectionOrderManagerProps) {
  if (wedding) return <WeddingSectionSwitches eventId={eventId} initialConfig={initialConfig} />;
  return <SortableSectionList eventId={eventId} initialConfig={initialConfig} onChange={onChange} />;
}

/** Weddings: each switch saves on tap, and a hidden section says so. */
function WeddingSectionSwitches({ eventId, initialConfig }: Pick<SectionOrderManagerProps, "eventId" | "initialConfig">) {
  const [items, setItems] = useState<SectionConfigItem[]>(() => normalizeSectionConfig(initialConfig));
  const [saving, setSaving] = useState<SectionConfigItem["key"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: SectionConfigItem["key"]) {
    if (saving) return;
    const previous = items;
    const next = items.map((item) => (item.key === key ? { ...item, visible: !item.visible } : item));
    setItems(next);
    setSaving(key);
    setError(null);
    const result = await updateSectionConfigAction(eventId, next);
    setSaving(null);
    if (!result.success) {
      setItems(previous);
      setError(result.error);
    }
  }

  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {WEDDING_SECTION_KEYS.map((key) => {
          const visible = items.find((item) => item.key === key)?.visible ?? true;
          return (
            <li key={key} className={cn("rounded-xl border px-4 py-3 transition-colors",
              visible ? "border-navy-950/10 bg-white" : "border-dashed border-navy-950/20 bg-ivory-50")}>
              <div className="flex items-center gap-3">
                {visible ? <Eye size={16} className="shrink-0 text-gold-600" aria-hidden="true" /> : <EyeOff size={16} className="shrink-0 text-navy-700/40" aria-hidden="true" />}
                <span className={cn("flex-1 text-sm font-medium", visible ? "text-navy-950" : "text-navy-700/50")}>{SECTION_LABELS[key]}</span>
                {saving === key ? <Loader2 size={16} className="animate-spin text-navy-700/60" aria-hidden="true" /> : null}
                <button type="button" role="switch" aria-checked={visible} aria-label={SECTION_LABELS[key]}
                  onClick={() => toggle(key)} disabled={saving !== null}
                  className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60",
                    visible ? "bg-navy-950" : "bg-navy-950/20")}>
                  <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", visible ? "translate-x-5.5" : "translate-x-0.5")} />
                </button>
              </div>
              {!visible ? <p className="mt-1.5 pl-7 text-xs font-medium text-gold-600">This section is hidden</p> : null}
            </li>
          );
        })}
      </ul>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

function SortableSectionList({ eventId, initialConfig, onChange }: Pick<SectionOrderManagerProps, "eventId" | "initialConfig" | "onChange">) {
  const [items, setItems] = useState<SectionConfigItem[]>(() => normalizeSectionConfig(initialConfig));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onChange?.(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setItems((prev) => {
      const oldIndex = prev.findIndex((i) => i.key === active.id);
      const newIndex = prev.findIndex((i) => i.key === over.id);
      return arrayMove(prev, oldIndex, newIndex);
    });
    setSaved(false);
  }

  function toggleVisible(key: SectionConfigItem["key"]) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, visible: !i.visible } : i)));
    setSaved(false);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const result = await updateSectionConfigAction(eventId, items);
    setSaving(false);
    if (result.success) {
      setSaved(true);
    } else {
      setError(result.error);
    }
  }

  return (
    <div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={items.map((i) => i.key)} strategy={verticalListSortingStrategy}>
          <ul className="grid gap-2">
            {items.map((item) => (
              <SortableRow key={item.key} item={item} onToggleVisible={toggleVisible} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      <p className="mt-3 text-xs text-navy-700/50">
        Hero always shows first and can&rsquo;t be hidden. Drag the handle to
        reorder the rest, or tap the eye icon to hide a section entirely
        (e.g. hide Timeline until you&rsquo;ve added milestones).
      </p>

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}

      <div className="mt-4 flex items-center gap-3">
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" size={16} /> : "Save Section Order"}
        </Button>
        {saved ? (
          <span className="flex items-center gap-1 text-sm text-green-700">
            <Check size={14} /> Saved.
          </span>
        ) : null}
      </div>
    </div>
  );
}
