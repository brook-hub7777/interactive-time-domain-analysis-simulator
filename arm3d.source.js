import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";

const BLUE = 0x2447f5;
const TAU = Math.PI * 2;

function addMesh(parent, geometry, material, position = [0, 0, 0], cast = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, radiusTop, radiusBottom, length, material, position, rotationX = 0, segments = 64) {
  const mesh = addMesh(parent, new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments, 1), material, position);
  mesh.rotation.x = rotationX;
  return mesh;
}

function cylinderZ(parent, radius, depth, material, z, x = 0, y = 0) {
  return cylinder(parent, radius, radius, depth, material, [x, y, z], Math.PI / 2);
}

function tubeBetween(parent, start, end, radius, material, options = {}) {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const length = direction.length();
  const group = new THREE.Group();
  group.position.copy(a);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  parent.add(group);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * (options.topScale ?? 0.96), radius * (options.bottomScale ?? 1.06), length, 64, 1),
    material
  );
  body.position.y = length * 0.5;
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  const capGeometry = new THREE.SphereGeometry(radius, 32, 20);
  const lowerCap = addMesh(group, capGeometry, material, [0, 0, 0]);
  const upperCap = addMesh(group, capGeometry, material, [0, length, 0]);
  lowerCap.scale.y = upperCap.scale.y = 0.8;

  for (const seam of options.seams ?? []) {
    const band = cylinder(group, radius * 1.08, radius * 1.08, seam.width ?? 0.055, seam.material ?? options.seamMaterial, [0, length * seam.at, 0]);
    band.rotation.x = 0;
    if (!seam.material && !options.seamMaterial) band.visible = false;
  }
  return { group, length };
}

function addLink(parent, end, radius, materials, options = {}) {
  const result = tubeBetween(parent, [0, 0, 0], end, radius, materials.steel, {
    seams: [{ at: options.seamAt ?? 0.89, width: 0.065, material: materials.rubber }]
  });
  if (options.collar !== false) {
    for (const at of [0.11, 0.9]) {
      cylinder(result.group, radius * 1.12, radius * 1.12, 0.055, materials.brightSteel, [0, result.length * at, 0]);
    }
  }
  return result;
}

function makeJoint(parent, radius, depth, materials, pulseTargets) {
  const pivot = new THREE.Group();
  parent.add(pivot);
  cylinder(pivot, radius * 0.91, radius * 0.91, depth * 0.66, materials.steel, [0, 0, 0], Math.PI / 2);
  cylinderZ(pivot, radius * 1.015, depth * 0.18, materials.rubber, -depth * 0.34);
  cylinderZ(pivot, radius * 1.015, depth * 0.18, materials.rubber, depth * 0.34);
  cylinderZ(pivot, radius * 0.88, depth * 0.13, materials.brightSteel, depth * 0.435);

  const faceZ = depth * 0.515;
  cylinderZ(pivot, radius * 0.78, depth * 0.035, materials.faceSteel, faceZ);
  const blackOuter = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.93, radius * 0.065, 16, 72), materials.rubber);
  blackOuter.position.z = faceZ + depth * 0.035;
  blackOuter.castShadow = true;
  pivot.add(blackOuter);

  const glow = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.68, radius * 0.035, 16, 80), materials.blueRing);
  glow.position.z = faceZ + depth * 0.065;
  glow.castShadow = false;
  pivot.add(glow);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.68, radius * 0.105, 12, 80), materials.blueHalo);
  halo.position.z = faceZ + depth * 0.052;
  pivot.add(halo);
  pulseTargets.push({ ring: glow, halo });

  cylinderZ(pivot, radius * 0.39, depth * 0.055, materials.brightSteel, faceZ + depth * 0.055);
  const bearingRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.37, radius * 0.025, 12, 48), materials.darkSteel);
  bearingRing.position.z = faceZ + depth * 0.087;
  pivot.add(bearingRing);
  cylinderZ(pivot, radius * 0.16, depth * 0.07, materials.steel, faceZ + depth * 0.085);

  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const screw = addMesh(pivot, new THREE.SphereGeometry(radius * 0.026, 12, 8), materials.darkSteel,
      [sx * radius * 0.53, sy * radius * 0.53, faceZ + depth * 0.085]);
    screw.scale.z = 0.38;
  }
  return pivot;
}

function addRadialShadow(scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(128, 128, 6, 128, 128, 126);
  gradient.addColorStop(0, "rgba(31, 39, 52, .36)");
  gradient.addColorStop(.42, "rgba(31, 39, 52, .17)");
  gradient.addColorStop(1, "rgba(31, 39, 52, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.25), new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, opacity: 0.72, toneMapped: false
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-0.25, 0.014, 0.12);
  shadow.renderOrder = 1;
  scene.add(shadow);
}

function makeVial(parent, x, angle, materials) {
  const vial = new THREE.Group();
  vial.position.set(x, -0.13, 0.04);
  vial.rotation.z = angle;
  parent.add(vial);

  const profile = [
    new THREE.Vector2(0, -0.78), new THREE.Vector2(0.075, -0.78),
    new THREE.Vector2(0.098, -0.75), new THREE.Vector2(0.102, -0.70),
    new THREE.Vector2(0.102, -0.16), new THREE.Vector2(0.096, -0.13),
    new THREE.Vector2(0.069, -0.075), new THREE.Vector2(0.066, 0.035),
    new THREE.Vector2(0.049, 0.035), new THREE.Vector2(0.049, -0.085),
    new THREE.Vector2(0.073, -0.15), new THREE.Vector2(0.074, -0.70),
    new THREE.Vector2(0.061, -0.73), new THREE.Vector2(0, -0.73)
  ];
  const glass = addMesh(vial, new THREE.LatheGeometry(profile, 48), materials.glass, [0, 0, 0]);
  glass.material.side = THREE.DoubleSide;
  cylinder(vial, 0.062, 0.062, 0.12, materials.vialLiquid, [0, -0.45, 0]);

  const label = cylinder(vial, 0.11, 0.11, 0.19, materials.label, [0, -0.42, 0], 0, 48);
  label.material.side = THREE.DoubleSide;
  cylinder(vial, 0.071, 0.075, 0.07, materials.darkSteel, [0, -0.055, 0]);
  cylinder(vial, 0.132, 0.132, 0.135, materials.capBlue, [0, 0.035, 0]);
  cylinder(vial, 0.122, 0.122, 0.028, materials.capBlueLight, [0, 0.105, 0]);

  const frontMark = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.012, 0.006), materials.labelLine);
  frontMark.position.set(0, -0.38, 0.114);
  vial.add(frontMark);
  const secondMark = frontMark.clone();
  secondMark.scale.x = 0.68;
  secondMark.position.y = -0.425;
  secondMark.position.z = 0.114;
  vial.add(secondMark);
  const glassHighlight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.39, 0.004), materials.glassHighlight);
  glassHighlight.position.set(-0.065, -0.39, 0.084);
  vial.add(glassHighlight);
  return vial;
}

function createRobot(scene) {
  const materials = {
    steel: new THREE.MeshPhysicalMaterial({ color: 0xc4c9cf, metalness: 0.98, roughness: 0.285, clearcoat: 0.68, clearcoatRoughness: 0.23, anisotropy: 0.82, anisotropyRotation: 0.1, envMapIntensity: 1.55 }),
    brightSteel: new THREE.MeshPhysicalMaterial({ color: 0xe7eaf0, metalness: 0.96, roughness: 0.21, clearcoat: 0.82, clearcoatRoughness: 0.18, anisotropy: 0.65, envMapIntensity: 1.65 }),
    faceSteel: new THREE.MeshPhysicalMaterial({ color: 0xb5bcc5, metalness: 0.98, roughness: 0.31, clearcoat: 0.55, anisotropy: 0.55, envMapIntensity: 1.5 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x606975, metalness: 0.86, roughness: 0.3 }),
    rubber: new THREE.MeshPhysicalMaterial({ color: 0x101318, metalness: 0.12, roughness: 0.76, clearcoat: 0.16 }),
    blueRing: new THREE.MeshPhysicalMaterial({ color: 0x8fc1ff, metalness: 0.28, roughness: 0.22, clearcoat: 0.75, emissive: BLUE, emissiveIntensity: 2.35 }),
    blueHalo: new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    capBlue: new THREE.MeshPhysicalMaterial({ color: 0x075bdd, metalness: 0.45, roughness: 0.2, clearcoat: 0.85, clearcoatRoughness: 0.14 }),
    capBlueLight: new THREE.MeshPhysicalMaterial({ color: 0x54a8ff, metalness: 0.34, roughness: 0.17, clearcoat: 0.92 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xdceeff, metalness: 0.02, roughness: 0.055, transmission: 0.93, thickness: 0.11, ior: 1.47, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.35, side: THREE.DoubleSide }),
    glassHighlight: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.68, depthWrite: false }),
    vialLiquid: new THREE.MeshPhysicalMaterial({ color: 0x91d9ff, metalness: 0.01, roughness: 0.12, transmission: 0.55, thickness: 0.08, transparent: true, opacity: 0.55 }),
    label: new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.6, metalness: 0.02 }),
    labelLine: new THREE.MeshBasicMaterial({ color: 0x62a6eb })
  };
  const root = new THREE.Group();
  root.position.x = -1.64;
  scene.add(root);
  const rings = [];

  const baseFoot = cylinder(root, 0.53, 0.58, 0.16, materials.darkSteel, [0, 0.10, 0]);
  baseFoot.receiveShadow = true;
  cylinder(root, 0.48, 0.45, 1.34, materials.steel, [0, 0.84, 0]);
  cylinder(root, 0.493, 0.493, 0.11, materials.rubber, [0, 1.47, 0]);
  cylinder(root, 0.48, 0.48, 0.075, materials.brightSteel, [0, 1.54, 0]);
  cylinder(root, 0.43, 0.46, 0.16, materials.steel, [0, 1.65, 0]);

  const baseYaw = new THREE.Group();
  baseYaw.position.set(0, 1.66, 0);
  root.add(baseYaw);
  const baseYawGlow = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.027, 16, 80), materials.blueRing);
  baseYawGlow.rotation.x = -Math.PI / 2;
  baseYawGlow.position.y = -0.145;
  baseYaw.add(baseYawGlow);
  const baseYawHalo = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.078, 12, 80), materials.blueHalo);
  baseYawHalo.rotation.x = -Math.PI / 2;
  baseYawHalo.position.y = -0.145;
  baseYaw.add(baseYawHalo);
  rings.push({ ring: baseYawGlow, halo: baseYawHalo });
  const shoulder = makeJoint(baseYaw, 0.52, 0.68, materials, rings);
  cylinder(shoulder, 0.26, 0.26, 0.28, materials.brightSteel, [0, 0.02, 0], Math.PI / 2);
  shoulder.rotation.z = 0;

  const elbowPosition = [1.86, 2.08, 0];
  addLink(shoulder, elbowPosition, 0.265, materials, { seamAt: 0.91 });
  const elbow = new THREE.Group();
  elbow.position.set(...elbowPosition);
  shoulder.add(elbow);
  makeJoint(elbow, 0.47, 0.61, materials, rings);

  const wristPosition = [1.47, 1.29, 0];
  addLink(elbow, wristPosition, 0.235, materials, { seamAt: 0.72 });
  const wristPitch = new THREE.Group();
  wristPitch.position.set(...wristPosition);
  elbow.add(wristPitch);
  makeJoint(wristPitch, 0.35, 0.48, materials, rings);

  cylinder(wristPitch, 0.19, 0.19, 0.38, materials.steel, [0, -0.32, 0]);
  const wristYaw = new THREE.Group();
  wristYaw.position.set(0, -0.56, 0);
  wristPitch.add(wristYaw);
  makeJoint(wristYaw, 0.28, 0.41, materials, rings);

  cylinder(wristYaw, 0.15, 0.15, 0.31, materials.steel, [0, -0.29, 0]);
  const wristRoll = new THREE.Group();
  wristRoll.position.set(0, -0.49, 0);
  wristYaw.add(wristRoll);
  makeJoint(wristRoll, 0.235, 0.35, materials, rings);
  cylinder(wristRoll, 0.13, 0.16, 0.24, materials.darkSteel, [0, -0.26, 0]);

  const gripper = new THREE.Group();
  gripper.position.set(0, -0.39, 0);
  wristRoll.add(gripper);
  cylinder(gripper, 0.24, 0.29, 0.22, materials.rubber, [0, -0.01, 0]);
  cylinder(gripper, 0.205, 0.24, 0.12, materials.darkSteel, [0, -0.15, 0]);
  cylinder(gripper, 0.13, 0.19, 0.17, materials.brightSteel, [0, -0.29, 0]);
  cylinder(gripper, 0.17, 0.17, 0.07, materials.rubber, [0, -0.40, 0]);

  const fingerGroups = [];
  const fingerAngles = [-Math.PI * 0.5, Math.PI / 6, Math.PI * 5 / 6];
  for (const angle of fingerAngles) {
    const finger = new THREE.Group();
    finger.position.set(Math.cos(angle) * 0.105, -0.44, Math.sin(angle) * 0.105);
    finger.rotation.y = -angle;
    gripper.add(finger);
    cylinder(finger, 0.043, 0.057, 0.34, materials.rubber, [0, -0.18, 0]);
    cylinder(finger, 0.038, 0.048, 0.08, materials.brightSteel, [0, -0.36, 0]);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 20, 14), materials.rubber);
    tip.position.set(0, -0.405, 0);
    finger.add(tip);
    fingerGroups.push(finger);
  }

  const vialCarrier = new THREE.Group();
  vialCarrier.position.set(0, -0.48, 0.02);
  gripper.add(vialCarrier);
  makeVial(vialCarrier, -0.145, -0.43, materials);
  makeVial(vialCarrier, 0.145, 0.43, materials);

  return {
    root, baseYaw, shoulder, elbow, wristPitch, wristYaw, wristRoll, gripper, fingerGroups, rings, materials,
    setPose(angles, velocities) {
      baseYaw.rotation.y = angles[0] * 0.9;
      shoulder.rotation.z = angles[1];
      elbow.rotation.z = angles[2];
      wristPitch.rotation.z = angles[3];
      wristYaw.rotation.z = angles[4];
      wristRoll.rotation.y = angles[5];
      rings.forEach(({ ring, halo }, index) => {
        const velocity = Math.min(1, Math.abs(velocities[index % velocities.length] ?? 0) / 1.6);
        ring.material.emissiveIntensity = 1.75 + velocity * 1.35;
        halo.material.opacity = 0.1 + velocity * 0.19;
        const pulse = 1 + velocity * 0.05;
        halo.scale.setScalar(pulse);
      });
    }
  };
}

window.createPolelabArm3D = function createPolelabArm3D(host) {
  const canvas = host?.querySelector("canvas");
  if (!canvas || !window.WebGLRenderingContext) {
    return { setPose() {}, resize() {}, dispose() {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance", premultipliedAlpha: false });
  } catch (error) {
    console.warn("POLELAB robot renderer is unavailable in this browser.", error);
    return { setPose() {}, resize() {}, dispose() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  const target = new THREE.Vector3(0.05, 3.08, 0);

  const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x646a72, 1.45);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.05);
  key.position.set(-4.5, 8.5, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -2;
  key.shadow.bias = -0.00016;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 5;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe5edff, 0.95);
  fill.position.set(5.5, 4.2, 4.8);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.3);
  rim.position.set(1.2, 7, -4.5);
  scene.add(rim);

  try {
    RectAreaLightUniformsLib.init();
    const strip = new THREE.RectAreaLight(0xffffff, 2.4, 4.2, 7.2);
    strip.position.set(-3.5, 4.5, 4.1);
    strip.lookAt(0, 3.1, 0);
    scene.add(strip);
    const secondaryStrip = new THREE.RectAreaLight(0xeef4ff, 1.65, 2.3, 6.5);
    secondaryStrip.position.set(3.9, 4.3, 2.8);
    secondaryStrip.lookAt(0, 3.1, 0);
    scene.add(secondaryStrip);
  } catch (error) {
    console.warn("Area-light setup was skipped.", error);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const environment = pmrem.fromScene(studio, 0.04);
  scene.environment = environment.texture;
  studio.dispose();
  pmrem.dispose();

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: 0x47505c, opacity: 0.19 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.002;
  ground.receiveShadow = true;
  ground.renderOrder = 0;
  scene.add(ground);
  addRadialShadow(scene);

  const robot = createRobot(scene);

  function resize() {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.clamp(46 - camera.aspect * 10, 32, 43);
    camera.position.set(target.x + 0.18, target.y + 0.48, 10.75);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  function setPose(angles, velocities) {
    robot.setPose(angles, velocities);
    renderer.render(scene, camera);
  }

  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(host);
  resize();

  return {
    setPose,
    resize,
    dispose() {
      resizeObserver?.disconnect();
      environment.dispose();
      renderer.dispose();
    }
  };
};
