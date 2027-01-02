import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * The live 3D card of "Royal Palace 3D": a maroon and gold gatefold card held shut by a wax seal, standing in front of
 * the palace film's last frame. Loaded only when that opening plays (palace-3d-card.tsx), so no other page carries three.js.
 * Everything with words on it (the seal, the inside page) is drawn here, so each couple gets their own card for free.
 */
export interface PalaceCardWords { first: string; second: string; line?: string; date?: string; seal: string }
export interface PalaceCardScene {
  /** The card rises into view. */
  enter(): void;
  /** The seal swings away with the right-hand flap. */
  open(): void;
  dispose(): void;
}

const ART = "/punjabi-wedding/palace-3d";
const W = 2, H = 3, DEPTH = 0.022;
const PAGE = { width: 1024, height: 1536 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

function loadPicture(name: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = () => reject(new Error(`The card's ${name} picture could not be loaded.`));
    picture.src = `${ART}/${name}.webp`;
  });
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot draw the card.");
  return { canvas, context };
}

/**
 * Where a photographed page is gold foil, as one picture three.js can read three ways:
 * red = raised (bump), green = roughness, blue = metal.
 */
function foilMap(source: CanvasRenderingContext2D, paper: "maroon" | "ivory") {
  const { width, height } = source.canvas;
  const pixels = source.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    const gold = paper === "maroon" ? smooth((g - 70) / 70) : smooth(((r - b) / Math.max(r, 1) - 0.26) / 0.2);
    data[i] = 60 + gold * 195;
    data[i + 1] = Math.round((0.86 - gold * 0.56) * 255);
    data[i + 2] = Math.round(gold * 235);
    data[i + 3] = 255;
  }
  const { canvas, context } = canvasOf(width, height);
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** Warms the photographed foil: the camera saw pale highlights, and the 3D light adds its own. */
function warmFoil(page: CanvasRenderingContext2D) {
  const { width, height } = page.canvas;
  const pixels = page.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const gold = smooth((data[i + 1]! - 70) / 70);
    if (!gold) continue;
    const light = Math.min(1, (data[i]! + data[i + 1]! + data[i + 2]!) / 640);
    data[i] = data[i]! * (1 - gold) + 236 * light * gold;
    data[i + 1] = data[i + 1]! * (1 - gold) + 172 * light * gold;
    data[i + 2] = data[i + 2]! * (1 - gold) + 74 * light * gold;
  }
  page.putImageData(pixels, 0, 0);
}

/** One line of words, made smaller until it fits. */
function fitText(context: CanvasRenderingContext2D, text: string, y: number, size: number, font: (px: number) => string, maxWidth: number, weight = 0) {
  let px = size;
  context.font = font(px);
  while (px > 24 && context.measureText(text).width > maxWidth) context.font = font((px -= 3));
  context.fillText(text, PAGE.width / 2, y);
  if (weight) {
    context.lineWidth = weight;
    context.strokeStyle = context.fillStyle;
    context.strokeText(text, PAGE.width / 2, y);
  }
}

function drawInside(paper: HTMLImageElement, words: PalaceCardWords, fonts: { script: string; serif: string }) {
  const { canvas, context } = canvasOf(PAGE.width, PAGE.height);
  context.drawImage(paper, 0, 0, PAGE.width, PAGE.height);
  const gold = context.createLinearGradient(0, 380, PAGE.width, 1080);
  gold.addColorStop(0, "#6f4710");
  gold.addColorStop(0.5, "#99661c");
  gold.addColorStop(1, "#6b430e");
  context.textAlign = "center";
  context.textBaseline = "middle";
  const serif = (px: number) => `500 ${px}px ${fonts.serif}`, script = (px: number) => `400 ${px}px ${fonts.script}`;
  const room = PAGE.width * 0.66;
  context.fillStyle = "#6d2530";
  if (words.line) {
    // at most three short lines above the names
    const lines: string[] = [];
    context.font = serif(42);
    for (const word of words.line.split(/\s+/)) {
      const last = lines[lines.length - 1];
      if (last !== undefined && context.measureText(`${last} ${word}`).width < room) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (lines.length <= 3) lines.forEach((line, index) => fitText(context, line, 360 + index * 54, 42, serif, room));
  }
  context.fillStyle = gold;
  if (words.second) {
    fitText(context, words.first, 650, 170, script, room, 2.5);
    fitText(context, "&", 800, 90, script, room, 2);
    fitText(context, words.second, 950, 170, script, room, 2.5);
  } else fitText(context, words.first, 800, 170, script, room, 2.5);
  if (words.date) {
    context.fillStyle = "#6d2530";
    fitText(context, words.date, 1160, 50, serif, room);
  }
  return { canvas, context };
}

function sealTextures(seal: string, font: string) {
  const size = 512;
  const colour = canvasOf(size, size), relief = canvasOf(size, size);
  colour.context.fillStyle = "#8d5a1f";
  colour.context.fillRect(0, 0, size, size);
  relief.context.fillStyle = "#777";
  relief.context.fillRect(0, 0, size, size);
  for (const [context, ink] of [[colour.context, "#c98f3c"], [relief.context, "#fff"]] as const) {
    context.strokeStyle = context.fillStyle = ink;
    context.lineWidth = 9;
    context.beginPath();
    context.arc(size / 2, size / 2, size * 0.345, 0, Math.PI * 2);
    context.stroke();
    context.textAlign = "center";
    context.textBaseline = "middle";
    let px = 170;
    context.font = `600 ${px}px ${font}`;
    while (px > 40 && context.measureText(seal).width > size * 0.52) context.font = `600 ${(px -= 6)}px ${font}`;
    context.fillText(seal, size / 2, size / 2 + 6);
  }
  // soft edges, like a stamp pressed into warm wax
  const soft = canvasOf(size, size);
  soft.context.filter = "blur(2.5px)";
  soft.context.drawImage(relief.canvas, 0, 0);
  return { colour: colour.canvas, relief: soft.canvas };
}

function waxShape(radius: number) {
  const shape = new THREE.Shape();
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    const edge = radius * (1 + 0.035 * Math.sin(angle * 3 + 0.6) + 0.025 * Math.sin(angle * 7 + 2) + 0.012 * Math.sin(angle * 13));
    points.push(new THREE.Vector2(Math.cos(angle) * edge, Math.sin(angle) * edge));
  }
  shape.setFromPoints(points);
  return shape;
}

export async function createPalaceCard(canvas: HTMLCanvasElement, words: PalaceCardWords, fonts: { script: string; serif: string }): Promise<PalaceCardScene> {
  const [cover, inside] = await Promise.all([
    loadPicture("cover"), loadPicture("inside"),
    document.fonts.load(`400 80px ${fonts.script}`, words.first + words.second).catch(() => []),
    document.fonts.load(`500 40px ${fonts.serif}`).catch(() => []),
    document.fonts.load(`600 40px ${fonts.serif}`).catch(() => []),
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const environment = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const reflections = environment.fromScene(room, 0.04);
  scene.environment = reflections.texture;
  scene.environmentIntensity = 0.55;
  room.dispose();
  environment.dispose();

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const key = new THREE.DirectionalLight("#ffdcae", 2.1);
  key.position.set(-2.5, 3, 5);
  const lamp = new THREE.PointLight("#ff9d45", 9, 9); // the diyas below
  lamp.position.set(0.6, -2.4, 2.2);
  scene.add(key, lamp);

  const textures: THREE.Texture[] = [];
  const texture = (source: HTMLCanvasElement | HTMLImageElement, colour: boolean) => {
    const made = new THREE.Texture(source);
    made.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    made.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    made.needsUpdate = true;
    textures.push(made);
    return made;
  };
  const part = (base: THREE.Texture, offset: number) => {
    const half = base.clone();
    half.repeat.set(0.5, 1);
    half.offset.set(offset, 0);
    half.needsUpdate = true;
    textures.push(half);
    return half;
  };

  const coverDrawing = canvasOf(PAGE.width, PAGE.height);
  coverDrawing.context.drawImage(cover, 0, 0, PAGE.width, PAGE.height);
  const coverFoil = texture(foilMap(coverDrawing.context, "maroon"), false);
  warmFoil(coverDrawing.context);
  const coverColour = texture(coverDrawing.canvas, true);
  const insideDrawing = drawInside(inside, words, fonts);
  const insideColour = texture(insideDrawing.canvas, true), insideFoil = texture(foilMap(insideDrawing.context, "ivory"), false);

  const paper = (map: THREE.Texture, foil: THREE.Texture) => new THREE.MeshStandardMaterial({
    map, metalnessMap: foil, roughnessMap: foil, bumpMap: foil, metalness: 1, roughness: 1, bumpScale: 1.4,
  });
  const edge = new THREE.MeshStandardMaterial({ color: "#c99a45", metalness: 0.9, roughness: 0.35 });
  const lining = new THREE.MeshStandardMaterial({ color: "#5d1626", roughness: 0.85 });

  const card = new THREE.Group();
  scene.add(card);
  const page = new THREE.Mesh(new THREE.BoxGeometry(W, H, DEPTH), [edge, edge, edge, edge, paper(insideColour, insideFoil), lining]);
  card.add(page);

  const flap = (side: -1 | 1) => {
    const hinge = new THREE.Group();
    hinge.position.set((side * W) / 2, 0, DEPTH);
    const offset = side === -1 ? 0 : 0.5;
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(W / 2 - 0.003, H, DEPTH),
      [edge, edge, edge, edge, paper(part(coverColour, offset), part(coverFoil, offset)), lining]);
    sheet.position.x = (-side * W) / 4;
    hinge.add(sheet);
    card.add(hinge);
    return hinge;
  };
  const left = flap(-1), right = flap(1);

  const sealRadius = 0.34;
  const stamp = sealTextures(words.seal, fonts.serif);
  const wax = new THREE.ExtrudeGeometry(waxShape(sealRadius), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 5, curveSegments: 48 });
  const stampMap = texture(stamp.colour, true), stampRelief = texture(stamp.relief, false);
  for (const map of [stampMap, stampRelief]) {
    map.repeat.set(1 / (sealRadius * 2.2), 1 / (sealRadius * 2.2));
    map.offset.set(0.5, 0.5);
  }
  const waxMaterial = new THREE.MeshPhysicalMaterial({ map: stampMap, bumpMap: stampRelief, bumpScale: 9, metalness: 0.7, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const waxSide = new THREE.MeshPhysicalMaterial({ color: "#855219", metalness: 0.7, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const seal = new THREE.Mesh(wax, [waxMaterial, waxSide]);
  seal.position.set(-W / 2, -0.12, DEPTH / 2 + 0.03); // the middle of the card, held by the right flap
  right.add(seal);

  let distance = 9;
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const view = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    distance = Math.max(H / (0.62 * view), W / (0.74 * view * camera.aspect));
    camera.updateProjectionMatrix();
  };
  const watcher = new ResizeObserver(fit);
  watcher.observe(canvas);
  fit();

  // The guest turns the card with a finger or the mouse, or by tilting an Android phone.
  const aim = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };
  let grabbed: { x: number; y: number } | null = null;
  const onDown = (event: PointerEvent) => { grabbed = { x: event.clientX - aim.y * 260, y: event.clientY - aim.x * 260 }; };
  const onMove = (event: PointerEvent) => {
    if (!grabbed) return;
    aim.y = clamp((event.clientX - grabbed.x) / 260, -0.75, 0.75);
    aim.x = clamp((event.clientY - grabbed.y) / 260, -0.45, 0.45);
  };
  const onUp = () => { grabbed = null; };
  const onTilt = (event: DeviceOrientationEvent) => {
    if (event.beta === null || event.gamma === null) return;
    tilt.y = clamp(event.gamma / 90, -0.3, 0.3);
    tilt.x = clamp((event.beta - 50) / 120, -0.2, 0.2);
  };
  const stage = canvas.parentElement ?? canvas;
  stage.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("deviceorientation", onTilt);

  let entered: number | null = null, opened: number | null = null, frame = 0, last = 0;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (entered === null || document.hidden) return;
    const step = Math.min(0.05, (now - last) / 1000);
    last = now;
    const rise = smooth((now - entered) / 1500), swing = opened === null ? 0 : smooth((now - opened - 120) / 1900);
    if (!grabbed) { aim.x *= 1 - step * 1.6; aim.y *= 1 - step * 1.6; } // settles back to face the guest
    const sway = Math.sin(now / 1700) * 0.07 * (1 - swing * 0.6);
    const ease = 1 - Math.exp(-step * 9);
    card.rotation.y += (aim.y + tilt.y + sway + (1 - rise) * -1.5 - card.rotation.y) * ease;
    card.rotation.x += (aim.x + tilt.x + Math.sin(now / 2300) * 0.03 - card.rotation.x) * ease;
    card.position.y = (1 - rise) * -2.6 + Math.sin(now / 1500) * 0.03;
    card.scale.setScalar(0.55 + rise * 0.45);
    left.rotation.y = -swing * 2.15;
    right.rotation.y = swing * 2.15;
    camera.position.set(0, 0, distance * (1 - swing * 0.06));
    canvas.style.opacity = String(smooth((now - entered) / 500));
    renderer.render(scene, camera);
  };
  // compile and upload now, while the film still plays, so the card does not stutter in
  camera.position.z = distance;
  card.rotation.y = -1.5;
  canvas.style.opacity = "0";
  renderer.render(scene, camera);
  frame = requestAnimationFrame(draw);

  return {
    enter() { if (entered === null) entered = last = performance.now(); },
    open() { if (opened === null) opened = performance.now(); },
    dispose() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      stage.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("deviceorientation", onTilt);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        (object.geometry as THREE.BufferGeometry).dispose();
        for (const material of [object.material as THREE.Material | THREE.Material[]].flat()) material.dispose();
      });
      textures.forEach((item) => item.dispose());
      reflections.dispose();
      renderer.dispose();
    },
  };
}
