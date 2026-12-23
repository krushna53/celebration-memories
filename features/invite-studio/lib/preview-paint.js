// What the makers show on screen before payment: a half-size copy of the drawing.
// The full-size drawing stays on a canvas that is never put on the page, so "Save image" and screenshots
// only ever get the small preview.
export const PREVIEW_WIDTH = 540;
export const PREVIEW_HEIGHT = 960;
/** Copies the drawing onto the visible canvas. */
export function paintPreview(canvas, source) {
    if (!canvas) return;
    if (canvas.width !== PREVIEW_WIDTH) { canvas.width = PREVIEW_WIDTH; canvas.height = PREVIEW_HEIGHT; }
    canvas.getContext("2d").drawImage(source, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
}
/** No right-click or long-press menu, and no dragging the picture out. */
export const noSave = { onContextMenu: (e) => e.preventDefault(), onDragStart: (e) => e.preventDefault() };
