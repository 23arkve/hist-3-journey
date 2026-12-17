import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Normalize a primitive geometry to non-indexed position+normal only so BufferGeometryUtils.mergeGeometries
 * merges mixed primitives (ExtrudeGeometry, CylinderGeometry, BoxGeometry, SphereGeometry) reliably.
 */
function prep(
  source: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number]
): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();

  if (pos || rot || scale) {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3(...(pos ?? [0, 0, 0]));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0])));
    const s = new THREE.Vector3(...(scale ?? [1, 1, 1]));
    m.compose(p, q, s);
    g.applyMatrix4(m);
  }

  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  return g;
}

function mergeList(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    throw new Error('Failed to merge vehicle geometry parts');
  }
  merged.computeVertexNormals();
  return merged;
}

/**
 * Extrude a 2D (z, y) side-profile shape along local X, centered at x = centerX.
 * Profile points use (u = z_forward_negative, v = y_up), mapped cleanly to world (x, y, z):
 * ExtrudeGeometry extrudes along +Z, so rotating -PI/2 around Y maps shape-X -> +Z, shape-Y -> +Y, extrude-Z -> -X.
 */
function extrudeSideProfile(
  pts: [number, number][],
  widthX: number,
  centerX = 0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const ext = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: false,
    curveSegments: 4,
  });
  // Rotate +PI/2 around Y: (sx, sy, sz) -> (sz, sy, -sx)
  // Wait: to keep shape-X = local +Z (rear positive, front negative), use -PI/2 around Y:
  // (sx, sy, sz) -> (-sz, sy, sx). So sz in [0..widthX] maps to x in [-widthX..0].
  // Translate by +widthX/2 in X so it centers at 0, then shift to centerX!
  ext.rotateY(-Math.PI / 2);
  ext.translate(centerX + widthX * 0.5, 0, 0);
  return prep(ext);
}

/** Add a wheel (tire + silver hub) oriented along X at (x, y, z) */
function addWheel(
  darkParts: THREE.BufferGeometry[],
  chromeParts: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number
) {
  darkParts.push(
    prep(
      new THREE.CylinderGeometry(radius, radius, width, 12),
      [x, y, z],
      [0, 0, Math.PI / 2]
    )
  );
  chromeParts.push(
    prep(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.025, 10),
      [x, y, z],
      [0, 0, Math.PI / 2]
    )
  );
}

export interface TricycleGeometries {
  paint: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  dispose: () => void;
}

/**
 * Authentic low-poly Philippine Tricycle (-Z forward, +X right sidecar, y = 0 ground):
 * - Motorcycle on the left (front/rear wheels, angled fork, handlebars, headlight, fuel tank, engine, saddle, driver silhouette)
 * - Sculpted curved-nose sidecar on the right with open passenger entry, fender, outer wheel, front windshield, tubular frame & canopy roof
 */
export function buildTricycleGeometries(): TricycleGeometries {
  const paint: THREE.BufferGeometry[] = [];
  const roof: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];

  // 3 Wheels: moto front, moto rear, sidecar outer wheel
  addWheel(dark, chrome, -0.44, 0.27, -0.78, 0.27, 0.13);
  addWheel(dark, chrome, -0.44, 0.27, 0.62, 0.27, 0.14);
  addWheel(dark, chrome, 0.72, 0.26, 0.18, 0.26, 0.12);

  // --- Motorcycle (left side, x = -0.44) ---
  // Angled telescopic front fork
  chrome.push(
    prep(new THREE.CylinderGeometry(0.024, 0.024, 0.76, 6), [-0.51, 0.6, -0.62], [0.44, 0, 0]),
    prep(new THREE.CylinderGeometry(0.024, 0.024, 0.76, 6), [-0.37, 0.6, -0.62], [0.44, 0, 0])
  );
  // Front & rear motorcycle mudguards
  paint.push(
    prep(new THREE.BoxGeometry(0.16, 0.07, 0.36), [-0.44, 0.56, -0.76], [0.35, 0, 0]),
    prep(new THREE.BoxGeometry(0.17, 0.08, 0.42), [-0.44, 0.58, 0.66], [-0.28, 0, 0])
  );
  // Handlebars & grips
  chrome.push(
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.58, 6), [-0.44, 0.94, -0.46], [0, 0, Math.PI / 2])
  );
  dark.push(
    prep(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 6), [-0.71, 0.94, -0.46], [0, 0, Math.PI / 2]),
    prep(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 6), [-0.17, 0.94, -0.46], [0, 0, Math.PI / 2])
  );
  // Round motorcycle headlight
  chrome.push(
    prep(new THREE.CylinderGeometry(0.085, 0.075, 0.11, 10), [-0.44, 0.82, -0.66], [Math.PI / 2, 0, 0])
  );
  // Teardrop painted fuel tank + black engine block + exhaust pipe + padded saddle
  paint.push(
    prep(new THREE.BoxGeometry(0.24, 0.2, 0.42), [-0.44, 0.76, -0.22], [-0.14, 0, 0])
  );
  dark.push(
    prep(new THREE.BoxGeometry(0.22, 0.28, 0.44), [-0.44, 0.45, -0.1]),
    prep(new THREE.BoxGeometry(0.24, 0.12, 0.62), [-0.44, 0.71, 0.28], [0.05, 0, 0]),
    // Compact driver silhouette seated on the motorcycle
    prep(new THREE.BoxGeometry(0.28, 0.36, 0.2), [-0.44, 0.96, 0.18], [-0.14, 0, 0]),
    prep(new THREE.SphereGeometry(0.115, 8, 6), [-0.44, 1.24, 0.14])
  );
  chrome.push(
    prep(new THREE.CylinderGeometry(0.032, 0.038, 0.78, 6), [-0.26, 0.32, 0.36], [Math.PI / 2 - 0.08, 0, 0]),
    // Cross-chassis bars linking motorcycle frame to sidecar
    prep(new THREE.CylinderGeometry(0.026, 0.026, 0.68, 6), [-0.12, 0.34, -0.25], [0, 0, Math.PI / 2]),
    prep(new THREE.CylinderGeometry(0.026, 0.026, 0.68, 6), [-0.12, 0.34, 0.38], [0, 0, Math.PI / 2])
  );

  // --- Sculpted Sidecar Cab (right side, centered at x = +0.28, width = 0.74) ---
  // Sloped torpedo nose, dipped open entry step, high contoured backrest
  paint.push(
    extrudeSideProfile(
      [
        [-0.86, 0.32], // nose tip
        [-0.76, 0.56], // sloped prow
        [-0.44, 0.74], // cowl dash top
        [-0.24, 0.72], // entry opening start
        [-0.2, 0.34],  // low step-in threshold
        [0.14, 0.34],  // passenger floor
        [0.24, 0.78],  // backrest rise
        [0.64, 0.88],  // rear upper deck
        [0.72, 0.62],  // rear tail bevel
        [0.64, 0.28],  // rear bottom
        [-0.64, 0.24], // front belly
      ],
      0.74,
      0.28
    ),
    // Outer sidecar wheel fender
    prep(new THREE.BoxGeometry(0.18, 0.14, 0.52), [0.72, 0.52, 0.18])
  );
  // Cushioned dark passenger seat inside the sidecar + rear backrest panel
  dark.push(
    prep(new THREE.BoxGeometry(0.62, 0.14, 0.36), [0.28, 0.44, 0.34]),
    prep(new THREE.BoxGeometry(0.62, 0.42, 0.12), [0.28, 0.68, 0.54], [-0.15, 0, 0]),
    // Small front & rear sidecar bumper guards
    prep(new THREE.BoxGeometry(0.66, 0.06, 0.08), [0.28, 0.3, -0.9]),
    prep(new THREE.BoxGeometry(0.66, 0.06, 0.08), [0.28, 0.3, 0.74])
  );
  // Sloped front sidecar windshield
  glass.push(
    prep(new THREE.BoxGeometry(0.68, 0.46, 0.045), [0.28, 0.96, -0.48], [-0.26, 0, 0])
  );
  // Slender tubular roof support posts
  chrome.push(
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 5), [-0.06, 1.04, -0.42], [-0.2, 0, 0]),
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 5), [0.62, 1.04, -0.42], [-0.2, 0, 0]),
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 5), [-0.06, 1.12, 0.62]),
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 5), [0.62, 1.12, 0.62]),
    // Extra left canopy strut reaching down behind driver
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.76, 5), [-0.58, 1.04, 0.56])
  );
  // Iconic extended arched/pitched canopy roof covering sidecar & motorcycle driver
  roof.push(
    extrudeSideProfile(
      [
        [-0.64, 1.32],
        [-0.5, 1.44],
        [0.64, 1.44],
        [0.74, 1.34],
        [0.62, 1.34],
        [-0.48, 1.34],
      ],
      1.36,
      0.04
    )
  );
  // Painted roof front visor strip
  paint.push(
    prep(new THREE.BoxGeometry(1.34, 0.09, 0.14), [0.04, 1.35, -0.62], [0.25, 0, 0])
  );

  const paintGeo = mergeList(paint);
  const roofGeo = mergeList(roof);
  const darkGeo = mergeList(dark);
  const chromeGeo = mergeList(chrome);
  const glassGeo = mergeList(glass);

  return {
    paint: paintGeo,
    roof: roofGeo,
    dark: darkGeo,
    chrome: chromeGeo,
    glass: glassGeo,
    dispose() {
      paintGeo.dispose();
      roofGeo.dispose();
      darkGeo.dispose();
      chromeGeo.dispose();
      glassGeo.dispose();
    },
  };
}

export interface TaxiGeometries {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  chromeLights: THREE.BufferGeometry;
  tailLights: THREE.BufferGeometry;
  roofSign: THREE.BufferGeometry;
  dispose: () => void;
}

/**
 * Realistic low-poly White Baguio Sedan Taxi (-Z forward, y = 0 ground, length ~4.05m):
 * - Sculpted 3-box sedan profile (sloped hood, raked windshield, cabin roof, rear trunk deck)
 * - 4 wheels with silver hubs, dark front grille & lower bumpers, side mirrors
 * - Tinted front/side/rear windows, bright headlights, red taillights, yellow triangular roof TAXI light
 */
export function buildTaxiGeometries(): TaxiGeometries {
  const body: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const chromeLights: THREE.BufferGeometry[] = [];
  const tailLights: THREE.BufferGeometry[] = [];
  const roofSign: THREE.BufferGeometry[] = [];

  // 4 Sedan wheels (radius 0.30)
  addWheel(dark, chromeLights, -0.77, 0.3, -1.24, 0.3, 0.21);
  addWheel(dark, chromeLights, 0.77, 0.3, -1.24, 0.3, 0.21);
  addWheel(dark, chromeLights, -0.77, 0.3, 1.22, 0.3, 0.21);
  addWheel(dark, chromeLights, 0.77, 0.3, 1.22, 0.3, 0.21);

  // Main sculpted lower 3-box sedan chassis (sloped nose -> hood -> beltline -> trunk)
  body.push(
    extrudeSideProfile(
      [
        [-2.02, 0.34], // front bumper bottom
        [-2.04, 0.62], // front nose
        [-1.82, 0.78], // hood front edge
        [-0.96, 0.86], // hood base / cowl
        [1.12, 0.88],  // rear beltline
        [1.92, 0.84],  // trunk top
        [2.02, 0.66],  // rear tail
        [1.98, 0.32],  // rear bumper bottom
        [-1.96, 0.28], // chassis underbody
      ],
      1.62,
      0
    )
  );

  // Tapered upper cabin greenhouse (slightly narrower than lower body for crisp automotive shoulders!)
  body.push(
    extrudeSideProfile(
      [
        [-0.98, 0.85], // front windshield base
        [-0.44, 1.38], // roof front
        [0.64, 1.38],  // roof rear
        [1.22, 0.87],  // rear window base
      ],
      1.38,
      0
    )
  );

  // Recessed tinted glass: raked windshield, rear window, and long side windows
  glass.push(
    // Front windshield
    prep(new THREE.BoxGeometry(1.26, 0.62, 0.05), [0, 1.11, -0.73], [-0.76, 0, 0]),
    // Rear window
    prep(new THREE.BoxGeometry(1.24, 0.62, 0.05), [0, 1.11, 0.94], [0.82, 0, 0]),
    // Side cabin windows (slightly proud of cabin side to read crisply against white body)
    prep(new THREE.BoxGeometry(1.42, 0.38, 1.34), [0, 1.12, 0.08])
  );

  // Front & rear dark bumpers, radiator grille, wheel-well shadow liners, and side wing mirrors
  dark.push(
    prep(new THREE.BoxGeometry(1.66, 0.2, 0.14), [0, 0.36, -2.01]),
    prep(new THREE.BoxGeometry(1.66, 0.2, 0.14), [0, 0.38, 1.98]),
    prep(new THREE.BoxGeometry(0.76, 0.18, 0.06), [0, 0.56, -2.03]),
    // Side mirrors
    prep(new THREE.BoxGeometry(0.18, 0.1, 0.12), [-0.84, 0.92, -0.58]),
    prep(new THREE.BoxGeometry(0.18, 0.1, 0.12), [0.84, 0.92, -0.58]),
    // Center B-pillar accents dividing front & rear doors
    prep(new THREE.BoxGeometry(1.44, 0.4, 0.09), [0, 1.12, 0.04])
  );

  // Bright headlights at front corners + subtle license plate bar
  chromeLights.push(
    prep(new THREE.BoxGeometry(0.32, 0.15, 0.07), [-0.6, 0.62, -2.02]),
    prep(new THREE.BoxGeometry(0.32, 0.15, 0.07), [0.6, 0.62, -2.02])
  );

  // Ruby-red taillights at rear corners
  tailLights.push(
    prep(new THREE.BoxGeometry(0.34, 0.15, 0.07), [-0.6, 0.68, 2.0]),
    prep(new THREE.BoxGeometry(0.34, 0.15, 0.07), [0.6, 0.68, 2.0])
  );

  // Classic yellow Baguio taxi roof light (trapezoidal prism)
  roofSign.push(
    prep(new THREE.CylinderGeometry(0.1, 0.16, 0.48, 4), [0, 1.48, -0.06], [0, Math.PI / 4, Math.PI / 2])
  );

  const bodyGeo = mergeList(body);
  const glassGeo = mergeList(glass);
  const darkGeo = mergeList(dark);
  const chromeGeo = mergeList(chromeLights);
  const tailGeo = mergeList(tailLights);
  const signGeo = mergeList(roofSign);

  return {
    body: bodyGeo,
    glass: glassGeo,
    dark: darkGeo,
    chromeLights: chromeGeo,
    tailLights: tailGeo,
    roofSign: signGeo,
    dispose() {
      bodyGeo.dispose();
      glassGeo.dispose();
      darkGeo.dispose();
      chromeGeo.dispose();
      tailGeo.dispose();
      signGeo.dispose();
    },
  };
}

export interface JeepneyGeometries {
  paint: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  tailLights: THREE.BufferGeometry;
  dispose: () => void;
}

/**
 * Iconic low-poly Philippine Jeepney (-Z forward, y = 0 ground, length ~5.35m):
 * - 4 sturdy wheels with silver rims, protruding heavy chrome bumper, slatted stainless front grille, twin round headlights
 * - Classic narrower extended hood with curved front fenders & side hood vents
 * - Vibrant painted lower body, open recessed passenger windows framed by slim pillars, overhanging stepped roof with silver luggage rail & rear boarding step
 */
export function buildJeepneyGeometries(): JeepneyGeometries {
  const paint: THREE.BufferGeometry[] = [];
  const roof: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const tailLights: THREE.BufferGeometry[] = [];

  // 4 sturdy jeepney wheels (radius 0.36)
  addWheel(dark, chrome, -0.82, 0.36, -1.78, 0.36, 0.24);
  addWheel(dark, chrome, 0.82, 0.36, -1.78, 0.36, 0.24);
  addWheel(dark, chrome, -0.82, 0.36, 1.48, 0.36, 0.24);
  addWheel(dark, chrome, 0.82, 0.36, 1.48, 0.36, 0.24);

  // Lower chassis underframe
  dark.push(
    prep(new THREE.BoxGeometry(1.52, 0.22, 4.65), [0, 0.38, -0.05])
  );

  // --- Extended Classic Jeepney Nose & Fenders (z: -2.56 .. -1.05) ---
  // Tapered stainless/chrome engine hood
  chrome.push(
    extrudeSideProfile(
      [
        [-2.54, 0.56],
        [-2.5, 1.06],
        [-2.36, 1.18],
        [-1.06, 1.24],
        [-1.06, 0.56],
      ],
      1.18,
      0
    )
  );
  // Wide flared painted front fenders hugging both sides of the hood
  for (const side of [-1, 1] as const) {
    paint.push(
      extrudeSideProfile(
        [
          [-2.42, 0.54],
          [-2.36, 0.86],
          [-1.78, 0.94],
          [-1.34, 0.84],
          [-1.08, 0.52],
          [-1.42, 0.52],
          [-1.54, 0.78],
          [-2.02, 0.78],
          [-2.14, 0.54],
        ],
        0.34,
        side * 0.76
      )
    );
  }
  // Heavy protruding chrome front bumper, horizontal grille bars, twin round headlights & chrome side mirrors
  chrome.push(
    prep(new THREE.BoxGeometry(1.88, 0.22, 0.22), [0, 0.46, -2.62]),
    prep(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), [-0.46, 0.92, -2.54], [Math.PI / 2, 0, 0]),
    prep(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), [0.46, 0.92, -2.54], [Math.PI / 2, 0, 0]),
    // Iconic decorative hood antenna/mirror bars
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 5), [-0.82, 1.12, -2.02], [0, 0, 0.24]),
    prep(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 5), [0.82, 1.12, -2.02], [0, 0, -0.24]),
    // Rear chrome boarding step bumper
    prep(new THREE.BoxGeometry(1.76, 0.14, 0.26), [0, 0.36, 2.52])
  );
  // Dark slatted grille cavity between headlights
  dark.push(
    prep(new THREE.BoxGeometry(0.68, 0.36, 0.06), [0, 0.86, -2.53])
  );

  // --- Vibrant Painted Passenger Cabin Body (z: -1.10 .. +2.44) ---
  // Left & right lower solid painted body sides + rear corner posts + upper header strip
  paint.push(
    prep(new THREE.BoxGeometry(1.8, 0.72, 3.54), [0, 0.86, 0.67]),
    // Front cab bulkhead pillars flanking the split windshield
    prep(new THREE.BoxGeometry(0.16, 0.68, 0.18), [-0.82, 1.54, -1.0], [-0.14, 0, 0]),
    prep(new THREE.BoxGeometry(0.16, 0.68, 0.18), [0.82, 1.54, -1.0], [-0.14, 0, 0]),
    prep(new THREE.BoxGeometry(0.08, 0.66, 0.14), [0, 1.54, -1.0], [-0.14, 0, 0]),
    // Rear corner pillars framing the iconic open back entrance
    prep(new THREE.BoxGeometry(0.28, 0.72, 0.18), [-0.76, 1.56, 2.35]),
    prep(new THREE.BoxGeometry(0.28, 0.72, 0.18), [0.76, 1.56, 2.35]),
    // Side window vertical posts
    prep(new THREE.BoxGeometry(0.1, 0.66, 0.14), [-0.85, 1.54, 0.1]),
    prep(new THREE.BoxGeometry(0.1, 0.66, 0.14), [0.85, 1.54, 0.1]),
    prep(new THREE.BoxGeometry(0.1, 0.66, 0.14), [-0.85, 1.54, 1.25]),
    prep(new THREE.BoxGeometry(0.1, 0.66, 0.14), [0.85, 1.54, 1.25])
  );

  // Shaded passenger interior & facing bench seats visible through the open side windows!
  dark.push(
    prep(new THREE.BoxGeometry(1.48, 0.56, 3.16), [0, 1.48, 0.74]),
    // Front windshield sun-visor brow
    prep(new THREE.BoxGeometry(1.78, 0.08, 0.34), [0, 1.84, -1.16], [0.22, 0, 0])
  );

  // Split front windshield glass
  glass.push(
    prep(new THREE.BoxGeometry(1.52, 0.56, 0.06), [0, 1.54, -1.02], [-0.14, 0, 0])
  );

  // Stepped overhanging jeepney roof + chrome luggage rails running along both roof edges
  roof.push(
    extrudeSideProfile(
      [
        [-1.18, 1.86],
        [-1.0, 2.02],
        [2.38, 2.02],
        [2.5, 1.88],
        [2.44, 1.82],
        [-1.12, 1.82],
      ],
      1.86,
      0
    )
  );
  chrome.push(
    prep(new THREE.CylinderGeometry(0.024, 0.024, 3.2, 6), [-0.78, 2.12, 0.68], [Math.PI / 2, 0, 0]),
    prep(new THREE.CylinderGeometry(0.024, 0.024, 3.2, 6), [0.78, 2.12, 0.68], [Math.PI / 2, 0, 0]),
    prep(new THREE.BoxGeometry(1.58, 0.04, 0.06), [0, 2.12, -0.88]),
    prep(new THREE.BoxGeometry(1.58, 0.04, 0.06), [0, 2.12, 2.26]),
    // Classic bright silver side belt trim strip along the painted flanks
    prep(new THREE.BoxGeometry(1.84, 0.1, 3.52), [0, 1.16, 0.67])
  );

  // Rear taillights
  tailLights.push(
    prep(new THREE.BoxGeometry(0.24, 0.14, 0.08), [-0.72, 0.72, 2.45]),
    prep(new THREE.BoxGeometry(0.24, 0.14, 0.08), [0.72, 0.72, 2.45])
  );

  const paintGeo = mergeList(paint);
  const roofGeo = mergeList(roof);
  const chromeGeo = mergeList(chrome);
  const darkGeo = mergeList(dark);
  const glassGeo = mergeList(glass);
  const tailGeo = mergeList(tailLights);

  return {
    paint: paintGeo,
    roof: roofGeo,
    chrome: chromeGeo,
    dark: darkGeo,
    glass: glassGeo,
    tailLights: tailGeo,
    dispose() {
      paintGeo.dispose();
      roofGeo.dispose();
      chromeGeo.dispose();
      darkGeo.dispose();
      glassGeo.dispose();
      tailGeo.dispose();
    },
  };
}
