// What the makers show on screen before payment: a half-size copy of the drawing with a watermark across it.
// The full-size drawing stays on a canvas that is never put on the page, so "Save image" and screenshots
// only ever get the marked preview.
export const PREVIEW_WIDTH = 540;
export const PREVIEW_HEIGHT = 960;
const MARK = "EveryMoment · Preview";
let markLayer = null;
function watermark() {
    if (markLayer) return markLayer;
    const c = document.createElement("canvas");
    c.width = PREVIEW_WIDTH;
    c.height = PREVIEW_HEIGHT;
    const x = c.getContext("2d");
    x.translate(PREVIEW_WIDTH / 2, PREVIEW_HEIGHT / 2);
    x.rotate(-Math.PI / 6);
    x.font = "600 30px Poppins, Arial, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineWidth = 3;
    x.lineJoin = "round";
    // white letters with a dark edge: readable on ivory cards and on black ones
    x.strokeStyle = "rgba(30, 16, 40, 0.22)";
    x.fillStyle = "rgba(255, 255, 255, 0.42)";
    for (let row = -4; row <= 4; row++)
        for (let col = -1; col <= 1; col++) {
            const px = col * 430 + (row % 2 ? 215 : 0), py = row * 150;
            x.strokeText(MARK, px, py);
            x.fillText(MARK, px, py);
        }
    markLayer = c;
    return c;
}
/** Copies the drawing onto the visible canvas; marked = with the watermark. */
export function paintPreview(canvas, source, marked) {
    if (!canvas) return;
    if (canvas.width !== PREVIEW_WIDTH) { canvas.width = PREVIEW_WIDTH; canvas.height = PREVIEW_HEIGHT; }
    const x = canvas.getContext("2d");
    x.drawImage(source, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
    if (marked) x.drawImage(watermark(), 0, 0);
}
/** No right-click or long-press menu, and no dragging the picture out. */
export const noSave = { onContextMenu: (e) => e.preventDefault(), onDragStart: (e) => e.preventDefault() };
