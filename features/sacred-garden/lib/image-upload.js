// Reads a picture chosen on the user's device and shrinks it, so the invitation stays light.
// Returns a JPEG data URL (white background, so transparent PNGs don't turn black), or one that keeps a see-through
// background (transparent: for the design's flowers and ornaments).
export function readImage(file, maxSide = 1600, transparent = false) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext("2d");
      if (!transparent) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(transparent ? canvas.toDataURL("image/webp", 0.9) : canvas.toDataURL("image/jpeg", 0.85)); // a browser without WebP gives a PNG
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This image could not be read. Try a JPG or PNG."));
    };
    img.src = url;
  });
}
