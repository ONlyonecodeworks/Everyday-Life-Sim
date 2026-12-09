import * as THREE from 'three';
import { PLANET_REGIONS } from './regions.js';

const MAP_WIDTH = 1024;
const MAP_HEIGHT = 512;
const UP = new THREE.Vector3(0, 1, 0);
const LANDMASSES = [
  [[102, 76], [132, 54], [168, 43], [205, 51], [229, 66], [267, 70], [302, 92], [322, 116], [302, 139], [281, 148], [270, 174], [248, 180], [231, 161], [209, 168], [192, 147], [164, 143], [144, 125], [119, 120], [104, 101]],
  [[286, 179], [309, 184], [330, 202], [337, 231], [325, 255], [336, 278], [327, 307], [315, 332], [307, 366], [293, 397], [282, 380], [276, 350], [267, 323], [271, 292], [259, 265], [266, 236], [258, 211]],
  [[296, 34], [320, 23], [346, 30], [367, 46], [354, 68], [333, 82], [310, 69]],
  [[402, 91], [428, 70], [461, 58], [494, 65], [519, 53], [555, 61], [585, 50], [618, 65], [651, 63], [680, 79], [714, 76], [747, 91], [783, 94], [815, 111], [850, 117], [878, 139], [858, 159], [826, 165], [799, 184], [769, 179], [743, 195], [712, 184], [686, 199], [654, 187], [630, 204], [601, 187], [574, 202], [548, 189], [524, 207], [498, 194], [472, 205], [450, 188], [429, 182], [416, 160], [398, 146], [391, 119]],
  [[436, 190], [463, 177], [493, 183], [518, 204], [529, 233], [518, 261], [506, 286], [492, 316], [474, 346], [457, 333], [449, 306], [436, 279], [428, 250], [421, 222]],
  [[523, 195], [551, 197], [576, 211], [586, 231], [568, 247], [546, 238], [529, 221]],
  [[595, 198], [620, 203], [642, 222], [653, 244], [638, 261], [618, 246], [603, 225]],
  [[706, 307], [735, 293], [769, 300], [798, 315], [818, 338], [806, 360], [780, 376], [752, 370], [731, 352], [715, 330]],
  [[853, 179], [863, 189], [861, 205], [853, 197]],
  [[570, 470], [603, 465], [635, 473], [664, 468], [697, 475], [731, 469], [766, 476], [800, 470], [837, 478], [871, 472], [908, 482], [941, 475], [978, 486], [1024, 479], [1024, 512], [0, 512], [0, 485], [35, 478], [72, 484], [107, 475], [143, 481], [177, 472], [210, 480], [246, 471], [280, 479], [316, 471], [350, 478], [386, 470], [421, 477], [457, 469], [493, 478], [530, 468]]
];

// The regions and their state come from the simulation, so a marker and its
// totals are always the same object.
const REGIONS = PLANET_REGIONS;

function traceLandmasses(context) {
  context.beginPath();
  for (const points of LANDMASSES) {
    context.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const steps = Math.max(1, Math.ceil(Math.hypot(current[0] - previous[0], current[1] - previous[1]) / 18));
      for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        const wave = Math.sin((index * 13 + step * 5 + points.length) * 1.7) * 1.8;
        const x = previous[0] + (current[0] - previous[0]) * ratio + wave;
        const y = previous[1] + (current[1] - previous[1]) * ratio + Math.cos((index * 9 + step * 3) * 1.3) * 1.8;
        context.lineTo(x, y);
      }
    }
    context.closePath();
  }
}

function createSurfaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_WIDTH;
  canvas.height = MAP_HEIGHT;
  const context = canvas.getContext('2d');
  const ocean = context.createLinearGradient(0, 0, MAP_WIDTH, MAP_HEIGHT);
  ocean.addColorStop(0, '#0c4963');
  ocean.addColorStop(0.48, '#16708a');
  ocean.addColorStop(1, '#0b405a');
  context.fillStyle = ocean;
  context.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  const currentPath = () => traceLandmasses(context);
  currentPath();
  const land = context.createLinearGradient(0, 0, 0, MAP_HEIGHT);
  land.addColorStop(0, '#d7dfd1');
  land.addColorStop(0.11, '#66866c');
  land.addColorStop(0.25, '#7fa05f');
  land.addColorStop(0.37, '#b79b5c');
  land.addColorStop(0.46, '#5c8e5d');
  land.addColorStop(0.56, '#4e9565');
  land.addColorStop(0.64, '#c2a366');
  land.addColorStop(0.77, '#759461');
  land.addColorStop(0.9, '#738775');
  land.addColorStop(1, '#dbe3d9');
  context.fillStyle = land;
  context.fill();

  context.save();
  currentPath();
  context.clip();
  context.fillStyle = 'rgba(189, 151, 82, 0.72)';
  context.beginPath();
  context.ellipse(478, 226, 67, 34, -0.14, 0, Math.PI * 2);
  context.ellipse(550, 235, 30, 21, 0.2, 0, Math.PI * 2);
  context.ellipse(775, 340, 42, 22, 0.4, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = 'rgba(43, 106, 72, 0.42)';
  context.beginPath();
  context.ellipse(480, 152, 92, 27, 0.04, 0, Math.PI * 2);
  context.ellipse(626, 150, 88, 26, -0.08, 0, Math.PI * 2);
  context.ellipse(300, 228, 22, 48, -0.18, 0, Math.PI * 2);
  context.fill();
  context.restore();

  currentPath();
  context.strokeStyle = 'rgba(222, 225, 183, 0.45)';
  context.lineWidth = 2;
  context.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class PlanetView {
  constructor(root, regions = REGIONS) {
    this.root = root;
    this.radius = 4.35;
    this.group = new THREE.Group();
    this.group.rotation.y = -0.28;
    this.root.add(this.group);
    this.regions = Array.isArray(regions) && regions.length ? regions : REGIONS;
    this.markers = [];
    this.pickWorld = new THREE.Vector3();
    this.projected = new THREE.Vector3();
    this.createStarField();
    this.createGlobe();
    this.createRegionMarkers();
  }

  createStarField() {
    let seed = 15431;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const z = random() * 2 - 1;
      const angle = random() * Math.PI * 2;
      const radius = 34 + random() * 18;
      const planar = Math.sqrt(1 - z * z);
      positions[index * 3] = Math.cos(angle) * planar * radius;
      positions[index * 3 + 1] = z * radius;
      positions[index * 3 + 2] = Math.sin(angle) * planar * radius;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0x8ec5d1, size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.66,
      depthWrite: false
    });
    this.root.add(new THREE.Points(geometry, material));
  }

  createGlobe() {
    const texture = createSurfaceTexture();
    const geometry = new THREE.SphereGeometry(this.radius, 72, 48);
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.96, metalness: 0 });
    this.surface = new THREE.Mesh(geometry, material);
    this.group.add(this.surface);

    const atmosphereGeometry = new THREE.SphereGeometry(this.radius * 1.035, 64, 40);
    const atmosphereMaterial = new THREE.MeshBasicMaterial({
      color: 0x65d9ed, transparent: true, opacity: 0.13,
      side: THREE.BackSide, depthWrite: false
    });
    this.group.add(new THREE.Mesh(atmosphereGeometry, atmosphereMaterial));
  }

  createRegionMarkers() {
    const dotGeometry = new THREE.SphereGeometry(0.14, 12, 10);
    const ringGeometry = new THREE.TorusGeometry(0.31, 0.022, 6, 24);
    const dotMaterial = new THREE.MeshBasicMaterial({ color: 0xffdb86 });
    const selectedDotMaterial = new THREE.MeshBasicMaterial({ color: 0xfff4c9 });
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xf2bf66, transparent: true, opacity: 0.9 });
    const selectedRingMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2b3, transparent: true, opacity: 1 });
    const forward = new THREE.Vector3(0, 0, 1);

    for (const region of this.regions) {
      const latitude = THREE.MathUtils.degToRad(region.latitude);
      const longitude = THREE.MathUtils.degToRad(region.longitude);
      const normal = new THREE.Vector3(
        Math.cos(latitude) * Math.cos(longitude),
        Math.sin(latitude),
        Math.cos(latitude) * Math.sin(longitude)
      );
      const marker = new THREE.Group();
      marker.position.copy(normal).multiplyScalar(this.radius + 0.035);
      marker.quaternion.setFromUnitVectors(forward, normal);
      marker.userData.region = region;

      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.position.z = 0.08;
      ring.userData.regionId = region.id;
      const dot = new THREE.Mesh(dotGeometry, dotMaterial);
      dot.position.z = 0.12;
      dot.userData.regionId = region.id;
      marker.add(ring, dot);
      this.group.add(marker);
      this.markers.push({ region, group: marker, ring, dot, normal });
      marker.userData.normal = normal;
      marker.userData.normalMaterial = { dotMaterial, ringMaterial };
      marker.userData.selectedMaterial = { dotMaterial: selectedDotMaterial, ringMaterial: selectedRingMaterial };
    }
    this.selectRegion(null);
  }

  selectRegion(regionId) {
    for (const marker of this.markers) {
      const selected = marker.region.id === regionId;
      marker.group.scale.setScalar(selected ? 1.18 : 1);
      marker.dot.material = selected
        ? marker.group.userData.selectedMaterial.dotMaterial
        : marker.group.userData.normalMaterial.dotMaterial;
      marker.ring.material = selected
        ? marker.group.userData.selectedMaterial.ringMaterial
        : marker.group.userData.normalMaterial.ringMaterial;
    }
  }

  // Where a region sits now, as a unit direction from the planet's centre. The
  // globe turns slowly, so a region's direction changes with it.
  regionDirection(regionId, target) {
    const marker = this.markers.find((item) => item.region.id === regionId);
    if (!marker) return target.set(0, 0, 1);
    marker.group.getWorldPosition(target);
    const length = target.length();
    if (length < 1e-6) return target.set(0, 0, 1);
    return target.multiplyScalar(1 / length);
  }

  // Sets an object down on a region's surface with its own up pointing away from
  // the planet, so a settlement stands upright wherever it is placed.
  placeOnRegion(object, regionId, lift = 0) {
    const index = this.markers.findIndex((item) => item.region.id === regionId);
    if (index < 0) return false;
    const normal = this.markers[index].normal;
    object.position.copy(normal).multiplyScalar(this.radius + lift);
    object.quaternion.setFromUnitVectors(UP, normal);
    // A stable twist per region, so neighbouring settlements do not sit square
    // to one another.
    object.rotateY(index * 1.3);
    return true;
  }

  pickRegion(raycaster, pointer, camera, rect, clientX, clientY) {
    this.group.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const targets = [this.surface, ...this.markers.map((marker) => marker.group)];
    const hits = raycaster.intersectObjects(targets, true);
    const exactId = hits[0]?.object.userData.regionId;
    if (exactId) {
      const exact = this.regions.find((region) => region.id === exactId);
      if (exact) return exact;
    }

    // A tap that lands on the globe rather than on a marker still counts when it
    // is close to one on screen, which is what makes the markers easy to hit.
    let nearest = null;
    let nearestDistance = 30 * 30;
    for (const marker of this.markers) {
      marker.group.getWorldPosition(this.pickWorld);
      const facing = this.pickWorld.x * camera.position.x
        + this.pickWorld.y * camera.position.y
        + this.pickWorld.z * camera.position.z;
      if (facing <= 0) continue;
      this.projected.copy(this.pickWorld).project(camera);
      if (this.projected.z < -1 || this.projected.z > 1) continue;
      const screenX = rect.left + (this.projected.x + 1) * rect.width * 0.5;
      const screenY = rect.top + (1 - this.projected.y) * rect.height * 0.5;
      const dx = clientX - screenX;
      const dy = clientY - screenY;
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistance) {
        nearest = marker.region;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  update(dt) {
    this.group.rotation.y += dt * 0.004;
  }
}
