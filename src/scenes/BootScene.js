import * as THREE from 'three';
import { Scene } from '../scene.js';
import { addButton, addText, addSlider, clearHUD } from '../hud.js';
import { registerIcons } from '../icons.js';
import { Landscape } from '../landscape.js';
import { PlanetView } from '../planet.js';
import { RegionSimulation } from '../regions.js';

registerIcons([
  'eye', 'pencil', 'pause', 'play', 'rotate-cw', 'fast-forward', 'plus', 'minus', 'leaf', 'droplet', 'eraser',
  'mountain', 'mountain-snow', 'sprout', 'trees', 'waves', 'x', 'save', 'folder-open', 'trash-2', 'bell', 'activity',
  'users', 'shuffle', 'map-pin', 'crosshair', 'table'
]);

const TOUCH = window.matchMedia('(any-pointer: coarse)').matches;
const MOVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
const GAME_KEYS = new Set([
  ...MOVE_KEYS, 'Space', 'Enter', 'Escape', 'KeyP', 'KeyR', 'KeyT', 'KeyM', 'KeyF', 'KeyN', 'KeyC', 'KeyV', 'KeyU', 'KeyG', 'KeyB',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8',
  'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'BracketLeft', 'BracketRight'
]);
const LAND_TOOLS = new Set(['raise', 'lower', 'grass', 'forest', 'terrain-water']);
const TOOL_LABELS = {
  food: 'PLACE FOOD SOURCE',
  water: 'PLACE WATER SOURCE',
  erase: 'REMOVE SOURCE',
  raise: 'RAISE LAND',
  lower: 'LOWER LAND',
  grass: 'PAINT GRASS',
  forest: 'PAINT FOREST',
  'terrain-water': 'PAINT WATER'
};
const DAY_SECONDS = 120;
// A resident's needs are sampled twice a simulated second and kept for one day.
const NEEDS_SAMPLE_SECONDS = 0.5;
const NEEDS_SAMPLE_LIMIT = Math.round(DAY_SECONDS / NEEDS_SAMPLE_SECONDS);
// The chart's three lines, drawn in the same colours the needs wear on the planet's
// urgent-need markers: amber hunger, teal thirst, violet shelter.
const NEED_CHART_SERIES = [
  { stat: 'hunger', label: 'Hunger', css: '#ffb454' },
  { stat: 'thirst', label: 'Thirst', css: '#57d3ef' },
  { stat: 'shelter', label: 'Shelter', css: '#c08bf2' }
];
const SEASON_DAYS = 3;
const HISTORY_SERIES = [
  { id: 'population', label: 'Population', icon: 'users', color: '#efc26f', unit: 'residents' },
  { id: 'food', label: 'Food', icon: 'leaf', color: '#9bd36d', unit: 'stored' },
  { id: 'water', label: 'Water', icon: 'droplet', color: '#73d3e3', unit: 'stored' }
];
const SEASONS = [
  { name: 'Spring', temperature: 3, food: 1.15, water: 1.1, rain: 1.12, dry: -2 },
  { name: 'Summer', temperature: 8, food: 1.25, water: 0.82, rain: 0.72, dry: 12 },
  { name: 'Autumn', temperature: -1, food: 0.92, water: 0.96, rain: 1.04, dry: 2 },
  { name: 'Winter', temperature: -8, food: 0.58, water: 0.7, rain: 0.86, dry: 7 }
];
const MAX_RAIN_DROPS = 90;
const MAX_RESIDENTS = 48;
const ISLAND_RADIUS = 4.95;
// A resident is drawn at their true size against the land they live on: about
// 0.38 island units tall, a third of a house and a little under half a tree.
const SETTLEMENT_PERSON_SCALE = 0.7;
// The close view frames only part of the village rather than all of it: with the
// whole island fitted to the screen a resident would be a few pixels wide. This
// is the share of the settlement's width the frame holds when the camera arrives.
const SETTLEMENT_VIEW_FILL = 0.45;
// The urgent-need overlay marks the residents who are already losing health for
// want of something: the same thresholds the simulation charges them at, each
// need with a colour of its own.
const URGENT_NEEDS = [
  { stat: 'hunger', label: 'hunger', threshold: 76, color: 0xffb454 },
  { stat: 'thirst', label: 'thirst', threshold: 76, color: 0x57d3ef },
  { stat: 'shelter', label: 'shelter', threshold: 88, color: 0xc08bf2 }
];
const NEED_MARKER_SIZE = 0.085;
const NEED_MARKER_GAP = 0.14;
const BRUSH_RADIUS = 0.75;
const CAMERA_PITCH_MIN = -1.2;
const CAMERA_PITCH_MAX = 1.2;
const CAMERA_MAX_DISTANCE = 34;
const ZOOM_IN_STEP = 0.8;
const ZOOM_OUT_STEP = 1.25;
const WORLD_SAVE_KEY = 'everyday-life-sim.worlds.v1';
const WORLD_SAVE_VERSION = 1;
const RESIDENT_ACTIONS = new Set(['idle', 'food', 'water', 'shelter', 'rest', 'wander', 'farm', 'gather']);
const WORLD_PRESETS = {
  balanced: {
    name: 'Balanced island',
    settings: { population: 16, rainfall: 55, fertility: 60, temperature: 20 },
    food: [[-3.25, -2.25, 112], [3.25, -2.1, 104], [0, 3.3, 112]],
    water: [[-1.75, 2.45, 112], [1.85, -3.05, 112]],
    forestBrushes: [],
    waterBrushes: []
  },
  drought: {
    name: 'Dry frontier',
    settings: { population: 12, rainfall: 15, fertility: 38, temperature: 28 },
    food: [[-3.25, -2.25, 72], [3.25, -2.1, 66]],
    water: [[-1.75, 2.45, 54], [1.85, -3.05, 48]],
    forestBrushes: [],
    waterBrushes: []
  },
  woodland: {
    name: 'Forest haven',
    settings: { population: 22, rainfall: 82, fertility: 82, temperature: 16 },
    food: [[-3.25, -2.25, 120], [3.25, -2.1, 120], [0, 3.3, 120], [-2.35, 1.15, 108], [2.15, 1.45, 108]],
    water: [[-1.75, 2.45, 120], [1.85, -3.05, 120], [-0.9, -1.35, 112]],
    forestBrushes: [[-1.9, 0.3, 1.55], [2.0, 0.5, 1.5], [0.1, -2.45, 1.15]],
    waterBrushes: [[0.25, -0.35, 0.52]]
  }
};

export class BootScene extends Scene {
  create() {
    clearHUD();
    this.root.background = new THREE.Color(0x062b38);
    this.root.fog = null;
    this.ambientLight = new THREE.AmbientLight(0xffffff, 1.45);
    this.root.add(this.ambientLight);
    this.sun = new THREE.DirectionalLight(0xfff0cf, 2.05);
    this.sun.position.set(-7, 12, 8);
    this.root.add(this.sun);

    this.landY = 0.62;
    this.settings = { ...WORLD_PRESETS.balanced.settings };
    this.presetId = 'balanced';
    this.worldName = WORLD_PRESETS.balanced.name;
    this.seasonIndex = 0;
    this.weather = 'clear';
    this.temperature = this.settings.temperature;
    this.populationTrend = 'Stable';
    this.previousPopulation = 0;
    this.mode = 'observer';
    this.running = true;
    this.speed = 1;
    this.speedOptions = [1, 2, 4];
    this.speedIndex = 0;
    this.selectedTool = 'food';
    this.brushRadius = BRUSH_RADIUS;
    this.lastBrushX = 0;
    this.lastBrushZ = 0;
    this.terrainVersion = 0;
    this.simSeconds = 0;
    this.history = [];
    this.selectedHistorySeries = 'population';
    this.uiTimer = 0;
    this.sourceVisualTimer = 0;
    this.statusMessage = 'The global simulation is running.';
    this.worldEvents = [];
    this.worldEventsVisible = true;
    this.unseenWorldEvents = 0;
    this.resourceShortages = { food: false, water: false };
    this.held = new Set();
    this.maxSourceSlots = 12;
    this.maxResidents = MAX_RESIDENTS;
    this.residents = [];
    this.nextResidentId = 1;
    this.profileResident = null;
    this.pointerResident = null;
    this.pointerRegion = null;
    this.selectedRegion = null;
    this.urgentNeedsVisible = false;
    this.regionSim = new RegionSimulation();
    this.sources = { food: [], water: [] };
    this.homes = [];
    this.cameraYaw = 0.18;
    this.cameraPitch = 0.2;
    this.cameraDistance = 15;
    this.cameraGoal = { yaw: 0.18, pitch: 0.2, distance: 15 };
    this.orbitDistance = 15;
    this.focusDistance = 10;
    this.zoomMin = 6;
    this.zoomMax = CAMERA_MAX_DISTANCE;
    this.focusedRegion = null;
    this.focusDirection = new THREE.Vector3(0, 0, 1);
    this.cameraTarget = new THREE.Vector3(0, 0, 0);
    this.pointers = new Map();
    this.pinching = false;
    this.pinchDistance = 0;
    this.pinchCameraDistance = 0;
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.pickScreen = new THREE.Vector3();
    this.pointerWorld = new THREE.Vector3();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.landY);
    this.pointerWorldValid = false;
    this.pointerId = null;
    this.pointerStartX = 0;
    this.pointerStartY = 0;
    this.pointerLastX = 0;
    this.pointerLastY = 0;
    this.pointerMoved = false;
    this.dummy = new THREE.Object3D();

    this.createMaterials();
    this.createIsland();
    this.landscape = new Landscape(this.root, { radius: ISLAND_RADIUS, baseY: this.landY });
    this.createBrushPreview();
    this.createHomes();
    this.createSourceGeometry();
    this.createResidentMeshes();
    this.createWildlife();
    this.createWeatherVisuals();
    this.buildHUD();
    this.resetWorld();
    this.hideIslandVisuals();
    this.planetView = new PlanetView(this.root, this.regionSim.regions);
    this.selectRegion(this.planetView.regions[0], false);
    this.createSettlement();
    this.root.background.setHex(0x062b38);
    this.createListeners();
    this.updateCamera();
  }

  hideIslandVisuals() {
    this.legacyVisuals = new THREE.Group();
    this.legacyVisuals.name = 'hidden-island-simulation';
    for (const child of [...this.root.children]) {
      if (child === this.ambientLight || child === this.sun) continue;
      this.root.remove(child);
      this.legacyVisuals.add(child);
    }
    this.legacyVisuals.visible = false;
    this.root.add(this.legacyVisuals);
  }

  // The residents' settlement, revealed on the planet once the camera is close to
  // a region. It is the simulated island the residents actually live in, set down
  // on the selected region's surface instead of floating far above the globe.
  createSettlement() {
    this.settlementAnchor = new THREE.Group();
    this.settlementAnchor.name = 'regional-settlement';
    this.settlementAnchor.visible = false;
    this.planetView.group.add(this.settlementAnchor);
    this.settlementAnchor.add(this.legacyVisuals);
    this.legacyVisuals.visible = true;
    this.createFocusRing();
    // The island's open sea would be a plate as wide as the planet's face.
    if (this.islandOcean) this.islandOcean.visible = false;
    this.settlementVisible = false;
    this.settlementRegionId = null;
    this.settlementScale = 0.3;
    this.settlementLift = 0.1;
    this.settlementProgress = 0;
    this.settlementShowDistance = 15;
  }

  // A pale ring laid on the ground under the resident whose profile is open, so
  // the focused person stands out in the local view.
  createFocusRing() {
    const geometry = new THREE.RingGeometry(0.2, 0.26, 24);
    const material = new THREE.MeshBasicMaterial({
      color: 0xfff1c9, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false
    });
    this.focusRing = new THREE.Mesh(geometry, material);
    this.focusRing.rotation.x = -Math.PI / 2;
    this.focusRing.renderOrder = 2;
    this.focusRing.visible = false;
    this.legacyVisuals.add(this.focusRing);
  }

  updateFocusRing() {
    if (!this.focusRing) return;
    const resident = this.profileResident;
    const visible = Boolean(resident && this.settlementVisible && this.residents.includes(resident));
    this.focusRing.visible = visible;
    if (!visible) return;
    this.focusRing.position.set(resident.x, this.landscape.heightAt(resident.x, resident.z) + 0.03, resident.z);
    this.focusRing.scale.setScalar(1 + Math.sin(this.simSeconds * 5) * 0.06);
  }

  updateSettlement() {
    if (!this.settlementAnchor) return;
    const region = this.selectedRegion;
    const span = Math.max(0.01, this.settlementShowDistance - this.focusDistance);
    // It grows out of the ground as the camera closes in, and is gone again the
    // moment the view backs out to the orbit framing.
    const progress = region
      ? THREE.MathUtils.clamp((this.settlementShowDistance - this.cameraDistance) / span, 0, 1)
      : 0;
    this.settlementProgress = progress;
    const visible = progress > 0.02;
    this.settlementAnchor.visible = visible;
    if (visible) {
      if (this.settlementRegionId !== region.id) {
        this.settlementRegionId = region.id;
        this.planetView.placeOnRegion(this.settlementAnchor, region.id, this.settlementLift);
      }
      this.settlementAnchor.scale.setScalar(this.settlementScale * progress);
    }
    if (visible !== this.settlementVisible) {
      this.settlementVisible = visible;
      this.updateNeedMarkers();
      if (visible) {
        this.statusMessage = `${region.name}: tap a resident for their needs and activity · zoom out to return to orbit.`;
      }
      this.updateControls();
    }
  }

  material(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true, ...options });
  }

  createMaterials() {
    this.materials = {
      ocean: this.material(0x4faebc),
      cliff: this.material(0x776959),
      sand: this.material(0xd7bd82),
      grass: this.material(0x74a85b),
      hill: this.material(0x60934f),
      rock: this.material(0x8c8171),
      wood: this.material(0x987048),
      house: this.material(0xe4cc9c),
      roof: this.material(0xb9664d),
      door: this.material(0x644b37),
      leaf: this.material(0x39834f),
      leafLight: this.material(0x71ad5a),
      berry: this.material(0xe8a14a),
      foodPatch: this.material(0x8aaa57),
      water: this.material(0x4db9d2, { roughness: 0.45 }),
      waterRim: this.material(0xd9e6bd),
      skin: this.material(0xe6b28d),
      person: this.material(0xffffff)
    };
  }

  addMesh(parent, geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  createIsland() {
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), this.materials.ocean);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.16;
    this.root.add(ocean);
    this.islandOcean = ocean;

    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(5.03, 5.72, 0.95, 14, 1), this.materials.cliff);
    this.root.add(cliff);
    const shore = new THREE.Mesh(new THREE.CylinderGeometry(5.08, 5.14, 0.12, 14, 1), this.materials.sand);
    shore.position.y = 0.5;
    this.root.add(shore);
    const hillGeometry = new THREE.ConeGeometry(0.66, 0.86, 5);
    const hillA = this.addMesh(this.root, hillGeometry, this.materials.hill, -4.0, this.landY + 0.37, 0.95);
    hillA.rotation.y = 0.25;
    const hillB = this.addMesh(this.root, hillGeometry, this.materials.grass, 4.05, this.landY + 0.32, -0.8);
    hillB.scale.set(0.78, 0.78, 0.78);

    const rockGeometry = new THREE.DodecahedronGeometry(0.2, 0);
    const rockPositions = [
      [-4.55, -1.0], [-3.9, -3.2], [-1.2, -4.35], [2.0, -4.25],
      [4.55, 1.6], [3.5, 3.55], [-3.8, 3.1]
    ];
    for (let i = 0; i < rockPositions.length; i += 1) {
      const [x, z] = rockPositions[i];
      const rock = this.addMesh(this.root, rockGeometry, this.materials.rock, x, this.landY + 0.13, z);
      rock.scale.set(0.8 + (i % 3) * 0.15, 0.7 + (i % 2) * 0.25, 0.8);
      rock.rotation.y = i * 0.7;
    }
  }

  createBrushPreview() {
    const geometry = new THREE.TorusGeometry(this.brushRadius, 0.035, 5, 40);
    const material = new THREE.MeshBasicMaterial({ color: 0xffcf70, transparent: true, opacity: 0.96, depthWrite: false });
    this.brushPreview = new THREE.Mesh(geometry, material);
    this.brushPreview.rotation.x = -Math.PI / 2;
    this.brushPreview.visible = false;
    this.root.add(this.brushPreview);
  }

  updateBrushPreview() {
    if (!this.brushPreview) return;
    const colors = {
      food: 0xffcf70,
      water: 0x73d3e3,
      erase: 0xff8c74,
      raise: 0xffcf70,
      lower: 0x9acdf1,
      grass: 0x9bd36d,
      forest: 0x68b783,
      'terrain-water': 0x5bd2e4
    };
    const visible = this.mode === 'edit' && this.pointerWorldValid;
    this.brushPreview.visible = visible;
    if (!visible) return;
    this.brushPreview.material.color.setHex(colors[this.selectedTool] ?? 0xffcf70);
    this.brushPreview.position.set(
      this.pointerWorld.x,
      this.landscape.heightAt(this.pointerWorld.x, this.pointerWorld.z) + 0.08,
      this.pointerWorld.z
    );
  }

  applyLandscapeBrush() {
    const changed = this.landscape.applyBrush(
      this.selectedTool,
      this.pointerWorld.x,
      this.pointerWorld.z,
      this.brushRadius
    );
    if (!changed) {
      this.statusMessage = 'The brush made no change here.';
      this.refreshHUD();
      return;
    }

    this.terrainVersion += 1;
    this.syncLandscapeOccupants();
    this.updateBrushPreview();

    const messages = {
      raise: 'Raised land.',
      lower: 'Lowered land.',
      grass: 'Painted grass.',
      forest: 'Painted forest.',
      'terrain-water': 'Painted water.'
    };
    this.statusMessage = messages[this.selectedTool];
    this.refreshHUD();
  }

  syncLandscapeOccupants() {
    for (const home of this.homes) {
      home.available = this.landscape.isWalkableAt(home.x, home.z);
      home.group.visible = home.available;
      home.group.position.y = this.landscape.heightAt(home.x, home.z);
    }
    for (const kind of ['food', 'water']) {
      for (const source of this.sources[kind]) {
        source.available = this.landscape.isWalkableAt(source.x, source.z);
        source.group.visible = source.active && source.available;
        source.group.position.y = this.landscape.heightAt(source.x, source.z);
      }
    }
    for (const resident of this.residents) {
      if (!this.landscape.isWalkableAt(resident.x, resident.z)) {
        const safeSpot = this.landscape.nearestWalkable(resident.x, resident.z);
        if (safeSpot) {
          resident.x = safeSpot.x;
          resident.z = safeSpot.z;
        }
      }
      if ((resident.action === 'food' || resident.action === 'water') && !resident.target?.available) {
        resident.action = 'idle';
        resident.target = null;
      } else if (resident.action === 'shelter' && !resident.target?.available) {
        resident.action = 'idle';
        resident.target = null;
      }
      resident.path = [];
      resident.pathVersion = -1;
    }
    for (const resident of this.residents) this.assignHousehold(resident);
    this.assignAllJobs();
    this.updateInstanceMeshes();
    if (this.birds) this.relocateBirds();
  }

  createHomes() {
    const positions = [[-2.7, 0.55], [0, 0.8], [2.7, 0.55]];
    const baseGeometry = new THREE.BoxGeometry(0.95, 0.56, 0.78);
    const roofGeometry = new THREE.ConeGeometry(0.76, 0.62, 4);
    // Tall enough for the person-sized residents to walk through.
    const doorGeometry = new THREE.BoxGeometry(0.2, 0.42, 0.045);
    for (let index = 0; index < positions.length; index += 1) {
      const [x, z] = positions[index];
      const group = new THREE.Group();
      group.position.set(x, this.landscape.heightAt(x, z), z);
      this.root.add(group);
      this.addMesh(group, baseGeometry, this.materials.house, 0, 0.28, 0);
      const roof = this.addMesh(group, roofGeometry, this.materials.roof, 0, 0.85, 0);
      roof.rotation.y = Math.PI / 4;
      this.addMesh(group, doorGeometry, this.materials.door, 0, 0.21, 0.405);
      this.homes.push({
        id: index + 1,
        label: `Household ${index + 1}`,
        x, z, capacity: 10, members: [], group, available: true
      });
    }
  }

  createSourceGeometry() {
    this.sourceGeometry = {
      patch: new THREE.CylinderGeometry(0.47, 0.52, 0.045, 7),
      trunk: new THREE.CylinderGeometry(0.07, 0.1, 0.36, 5),
      canopy: new THREE.ConeGeometry(0.42, 0.64, 6),
      berry: new THREE.SphereGeometry(0.075, 5, 4),
      pond: new THREE.CylinderGeometry(0.48, 0.48, 0.035, 9),
      rim: new THREE.TorusGeometry(0.49, 0.055, 4, 10)
    };
  }

  createSourceVisual(kind) {
    const group = new THREE.Group();
    let canopy = null;
    let waterSurface = null;
    if (kind === 'food') {
      this.addMesh(group, this.sourceGeometry.patch, this.materials.foodPatch, 0, 0.025, 0);
      this.addMesh(group, this.sourceGeometry.trunk, this.materials.wood, 0, 0.19, 0);
      canopy = this.addMesh(group, this.sourceGeometry.canopy, this.materials.leaf, 0, 0.57, 0);
      this.addMesh(group, this.sourceGeometry.berry, this.materials.berry, -0.19, 0.53, 0.2);
      this.addMesh(group, this.sourceGeometry.berry, this.materials.berry, 0.19, 0.61, -0.15);
    } else {
      waterSurface = this.addMesh(group, this.sourceGeometry.pond, this.materials.water, 0, 0.025, 0);
      const rim = this.addMesh(group, this.sourceGeometry.rim, this.materials.waterRim, 0, 0.055, 0);
      rim.rotation.x = Math.PI / 2;
    }
    (this.legacyVisuals ?? this.root).add(group);
    return { kind, group, canopy, waterSurface, active: false, available: true, stock: 0, maxStock: 120, x: 0, z: 0 };
  }

  addSource(kind, x, z, stock = 100) {
    const pool = this.sources[kind];
    let source = pool.find((item) => !item.active);
    if (!source && pool.length < this.maxSourceSlots) {
      source = this.createSourceVisual(kind);
      pool.push(source);
    }
    if (!source) return false;
    source.x = x;
    source.z = z;
    source.stock = stock;
    source.maxStock = 120;
    source.active = true;
    source.available = this.landscape.isWalkableAt(x, z);
    source.group.position.set(x, this.landscape.heightAt(x, z), z);
    source.group.visible = source.available;
    this.updateSourceVisual(source);
    return source;
  }

  updateSourceVisual(source) {
    const ratio = source.stock / source.maxStock;
    if (source.canopy) source.canopy.scale.y = 0.72 + ratio * 0.45;
    if (source.waterSurface) source.waterSurface.scale.setScalar(0.7 + ratio * 0.3);
  }

  createWeatherVisuals() {
    const geometry = new THREE.BoxGeometry(0.018, 0.34, 0.018);
    const material = new THREE.MeshBasicMaterial({
      color: 0xc7eaf4, transparent: true, opacity: 0.72, depthWrite: false
    });
    this.rainMesh = new THREE.InstancedMesh(geometry, material, MAX_RAIN_DROPS);
    this.rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rainMesh.count = MAX_RAIN_DROPS;
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainPositions = new Float32Array(MAX_RAIN_DROPS * 3);
    this.rainSpeeds = new Float32Array(MAX_RAIN_DROPS);
    this.weatherTransform = new THREE.Object3D();
    for (let i = 0; i < MAX_RAIN_DROPS; i += 1) {
      this.resetRainDrop(i, true);
      this.writeRainDropMatrix(i);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.rainMesh);
  }

  resetRainDrop(index, spawnHigh = false) {
    const offset = index * 3;
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * (ISLAND_RADIUS + 0.45);
    this.rainPositions[offset] = Math.cos(angle) * radius;
    this.rainPositions[offset + 2] = Math.sin(angle) * radius;
    this.rainPositions[offset + 1] = spawnHigh ? 2.4 + Math.random() * 5.2 : 4.4 + Math.random() * 2.5;
    this.rainSpeeds[index] = 4.8 + Math.random() * 2.8;
  }

  writeRainDropMatrix(index) {
    const offset = index * 3;
    this.weatherTransform.position.set(
      this.rainPositions[offset], this.rainPositions[offset + 1], this.rainPositions[offset + 2]
    );
    this.weatherTransform.rotation.set(0, 0, -0.12);
    this.weatherTransform.scale.set(1, 1, 1);
    this.weatherTransform.updateMatrix();
    this.rainMesh.setMatrixAt(index, this.weatherTransform.matrix);
  }

  updateSeasonAndWeather() {
    const day = Math.floor(this.simSeconds / DAY_SECONDS);
    const daysPerYear = SEASON_DAYS * SEASONS.length;
    this.year = Math.floor(day / daysPerYear) + 1;
    this.seasonIndex = Math.floor(day / SEASON_DAYS) % SEASONS.length;
    const season = SEASONS[this.seasonIndex];
    const rainChance = THREE.MathUtils.clamp(this.settings.rainfall * season.rain, 0, 86);
    const dryChance = THREE.MathUtils.clamp((100 - this.settings.rainfall) * 0.38 + season.dry, 8, 68);
    const weatherRoll = (day * 37 + 19) % 100;
    this.weather = weatherRoll < rainChance
      ? 'rain'
      : weatherRoll < rainChance + dryChance ? 'dry' : 'clear';
    const weatherTemperature = this.weather === 'rain' ? -2 : this.weather === 'dry' ? 4 : 0;
    this.temperature = Math.round(THREE.MathUtils.clamp(
      this.settings.temperature + season.temperature + weatherTemperature, -5, 45
    ));
    this.rainMesh.visible = this.weather === 'rain';
    this.applySeasonAppearance();
  }

  applySeasonAppearance() {
    const seasonalSky = [0xa9dfe5, 0x9fd8e8, 0xc8d4c4, 0xb7c8d8][this.seasonIndex];
    const sky = this.weather === 'rain' ? 0x8fa5ae : this.weather === 'dry' ? 0xd5c28d : seasonalSky;
    this.root.background.setHex(this.planetView ? 0x062b38 : sky);
    if (this.root.fog) this.root.fog.color.setHex(sky);
    this.sun.color.setHex(this.weather === 'rain' ? 0xdbe6ea : this.weather === 'dry' ? 0xffdfa0 : 0xfff0cf);
    this.sun.intensity = this.weather === 'rain' ? 1.55 : this.weather === 'dry' ? 2.2 : 2.05;
    this.ambientLight.intensity = this.weather === 'rain' ? 1.2 : 1.45;
  }

  updateWeatherVisuals(dt) {
    if (this.weather !== 'rain') return;
    for (let i = 0; i < MAX_RAIN_DROPS; i += 1) {
      const offset = i * 3;
      this.rainPositions[offset + 1] -= this.rainSpeeds[i] * dt;
      if (this.rainPositions[offset + 1] < this.landscape.heightAt(this.rainPositions[offset], this.rainPositions[offset + 2]) + 0.08) {
        this.resetRainDrop(i);
      }
      this.writeRainDropMatrix(i);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  createResidentMeshes() {
    // A person-shaped figure — a slim body with a head on top — modelled at the
    // size a resident really is next to the island's houses, trees and hills.
    this.peopleBody = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.095, 0.44, 6),
      this.materials.person,
      this.maxResidents
    );
    this.peopleHead = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.07, 6, 5),
      this.materials.skin,
      this.maxResidents
    );
    this.peopleBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.peopleHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.peopleBody.count = 0;
    this.peopleHead.count = 0;
    this.root.add(this.peopleBody, this.peopleHead);
    this.personColors = [
      new THREE.Color(0xe2a74e), new THREE.Color(0x548c8e), new THREE.Color(0xb86e55),
      new THREE.Color(0x768f50), new THREE.Color(0x806a9b), new THREE.Color(0xc48647)
    ];

    // The urgent-need overlay rides above the residents' heads: one small spinning
    // diamond per critical need, in that need's own colour. They are unlit, so a
    // warning stays bright against wet grass and a dark sky alike.
    this.needColors = URGENT_NEEDS.map((need) => new THREE.Color(need.color));
    this.needMarkers = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(NEED_MARKER_SIZE),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      this.maxResidents * URGENT_NEEDS.length
    );
    this.needMarkers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.needMarkers.count = 0;
    this.needMarkers.visible = false;
    // Every instance moves each frame, so a bounding sphere computed once would be
    // wrong as often as right.
    this.needMarkers.frustumCulled = false;
    this.root.add(this.needMarkers);
  }

  createWildlife() {
    this.wildlifeSeconds = 0;
    this.birds = [];
    this.birdGeometry = new THREE.SphereGeometry(1, 8, 6);
    this.birdEyeGeometry = new THREE.SphereGeometry(0.025, 6, 4);
    this.birdBeakGeometry = new THREE.ConeGeometry(0.045, 0.13, 5);
    this.birdMaterials = {
      body: this.material(0x4b9093),
      belly: this.material(0xeed9b2),
      wing: this.material(0x326e76),
      beak: this.material(0xe2a04f),
      eye: this.material(0x18343b)
    };

    for (let index = 0; index < 5; index += 1) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.birdGeometry, this.birdMaterials.body);
      body.scale.set(0.15, 0.1, 0.22);
      group.add(body);
      const belly = new THREE.Mesh(this.birdGeometry, this.birdMaterials.belly);
      belly.position.set(0, -0.035, 0.035);
      belly.scale.set(0.108, 0.062, 0.145);
      group.add(belly);
      const head = new THREE.Mesh(this.birdGeometry, this.birdMaterials.body);
      head.position.set(0, 0.055, 0.17);
      head.scale.setScalar(0.092);
      group.add(head);
      const tail = new THREE.Mesh(this.birdGeometry, this.birdMaterials.wing);
      tail.position.set(0, 0.015, -0.245);
      tail.scale.set(0.085, 0.026, 0.13);
      group.add(tail);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(this.birdGeometry, this.birdMaterials.wing);
        wing.position.set(side * 0.12, 0.035, -0.005);
        wing.rotation.z = -side * 0.13;
        wing.scale.set(0.19, 0.028, 0.085);
        group.add(wing);
        const eye = new THREE.Mesh(this.birdEyeGeometry, this.birdMaterials.eye);
        eye.position.set(side * 0.062, 0.068, 0.238);
        group.add(eye);
      }
      const beak = new THREE.Mesh(this.birdBeakGeometry, this.birdMaterials.beak);
      beak.position.set(0, 0.02, 0.285);
      beak.rotation.x = Math.PI / 2;
      group.add(beak);
      group.visible = false;
      this.root.add(group);
      this.birds.push({
        group, x: 0, y: 0, z: 0, goalX: 0, goalZ: 0,
        habitatX: 0, habitatZ: 0, timer: 0,
        phase: Math.random() * Math.PI * 2,
        speed: 0.38 + Math.random() * 0.18,
        initialized: false
      });
    }
  }

  chooseBirdDestination(bird) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 0.4 + Math.random() * 0.8;
    let x = bird.habitatX + Math.cos(angle) * distance;
    let z = bird.habitatZ + Math.sin(angle) * distance;
    const radius = Math.hypot(x, z);
    const maxRadius = this.landscape.radius - 0.35;
    if (radius > maxRadius) {
      const scale = maxRadius / radius;
      x *= scale;
      z *= scale;
    }
    if (!this.landscape.contains(x, z)) {
      x = bird.habitatX;
      z = bird.habitatZ;
    }
    bird.goalX = x;
    bird.goalZ = z;
    bird.timer = 2.5 + Math.random() * 3.5;
  }

  relocateBirds() {
    if (!this.birds?.length) return;
    const forest = [];
    const water = [];
    let forestCell = 0;
    let waterCell = 0;
    for (let index = 0; index < this.landscape.cellCount; index += 1) {
      if (!this.landscape.validCells[index]) continue;
      const type = this.landscape.types[index];
      if (type === 1) {
        if (forestCell % 6 === 0) forest.push(this.landscape.cellCenter(index));
        forestCell += 1;
      } else if (type === 2) {
        if (waterCell % 6 === 0) water.push(this.landscape.cellCenter(index));
        waterCell += 1;
      }
    }
    for (const source of this.sources.food) {
      if (source.active && source.available) forest.push({ x: source.x, z: source.z });
    }
    for (const source of this.sources.water) {
      if (source.active && source.available) water.push({ x: source.x, z: source.z });
    }

    for (let index = 0; index < this.birds.length; index += 1) {
      const bird = this.birds[index];
      const preferred = index % 2 === 0 ? forest : water;
      const habitats = preferred.length ? preferred : forest.length ? forest : water;
      if (!habitats.length) {
        bird.group.visible = false;
        continue;
      }
      const wasVisible = bird.group.visible;
      const habitat = habitats[Math.floor(index / 2) % habitats.length];
      bird.habitatX = habitat.x;
      bird.habitatZ = habitat.z;
      if (!bird.initialized || !wasVisible) {
        bird.x = habitat.x;
        bird.z = habitat.z;
        bird.y = this.landscape.heightAt(bird.x, bird.z) + 1.3;
        bird.initialized = true;
      }
      bird.group.visible = true;
      this.chooseBirdDestination(bird);
    }
  }

  updateWildlife(dt) {
    this.wildlifeSeconds += dt;
    for (const bird of this.birds) {
      if (!bird.group.visible) continue;
      bird.timer -= dt;
      let dx = bird.goalX - bird.x;
      let dz = bird.goalZ - bird.z;
      let distance = Math.hypot(dx, dz);
      if (distance < 0.12 || bird.timer <= 0) {
        this.chooseBirdDestination(bird);
        dx = bird.goalX - bird.x;
        dz = bird.goalZ - bird.z;
        distance = Math.hypot(dx, dz);
      }
      if (distance > 0.0001) {
        const travel = Math.min(distance, bird.speed * dt);
        bird.x += dx / distance * travel;
        bird.z += dz / distance * travel;
        bird.group.rotation.y = Math.atan2(dx, dz);
      }
      const bob = Math.sin(this.wildlifeSeconds * 2.4 + bird.phase) * 0.075;
      const targetY = this.landscape.heightAt(bird.x, bird.z) + 1.3 + bob;
      bird.y += (targetY - bird.y) * Math.min(1, dt * 2);
      bird.group.position.set(bird.x, bird.y, bird.z);
      bird.group.rotation.z = Math.sin(this.wildlifeSeconds * 1.7 + bird.phase) * 0.055;
    }
  }

  spawnResident(x, z, allowUnsafe = false) {
    if (this.residents.length >= this.maxResidents) return false;
    const safeSpot = this.landscape.isWalkableAt(x, z) ? { x, z } : this.landscape.nearestWalkable(x, z);
    if (!safeSpot && !allowUnsafe) return false;
    if (safeSpot) {
      x = safeSpot.x;
      z = safeSpot.z;
    }
    const index = this.residents.length;
    const resident = {
      id: this.nextResidentId++,
      age: 18 + Math.floor(Math.random() * 48),
      x, z,
      hunger: 12 + Math.random() * 23,
      thirst: 12 + Math.random() * 23,
      shelter: 8 + Math.random() * 28,
      health: 100,
      home: null,
      job: 'farmer',
      jobTarget: null,
      jobX: x,
      jobZ: z,
      action: 'idle',
      target: null,
      targetX: x,
      targetZ: z,
      timer: 0,
      path: [],
      pathIndex: 0,
      pathVersion: -1,
      pathGoalX: NaN,
      pathGoalZ: NaN,
      direction: Math.random() * Math.PI * 2,
      phase: Math.random() * Math.PI * 2,
      needsHistory: [],
      needsSampleTimer: 0
    };
    this.residents.push(resident);
    this.assignHousehold(resident);
    this.assignJob(resident);
    this.peopleBody.setColorAt(index, this.personColors[index % this.personColors.length]);
    if (this.peopleBody.instanceColor) this.peopleBody.instanceColor.needsUpdate = true;
    this.peopleBody.count = this.residents.length;
    this.peopleHead.count = this.residents.length;
    return true;
  }

  assignHousehold(resident) {
    const available = this.homes.filter((home) => home.available && home.members.length < home.capacity);
    const candidates = available.length ? available : this.homes.filter((home) => home.available);
    let home = null;
    let nearestDistance = Infinity;
    for (const candidate of candidates) {
      const dx = candidate.x - resident.x;
      const dz = candidate.z - resident.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        home = candidate;
        nearestDistance = distance;
      }
    }
    if (resident.home && resident.home !== home) {
      resident.home.members = resident.home.members.filter((member) => member !== resident);
    }
    resident.home = home;
    if (home && !home.members.includes(resident)) home.members.push(resident);
  }

  assignJob(resident) {
    const forest = this.landscape.nearestForest(resident.x, resident.z);
    let foodSource = null;
    let foodDistance = Infinity;
    for (const source of this.sources.food) {
      if (!source.active || !source.available) continue;
      const dx = source.x - resident.x;
      const dz = source.z - resident.z;
      const distance = dx * dx + dz * dz;
      if (distance < foodDistance) {
        foodSource = source;
        foodDistance = distance;
      }
    }
    const canGather = forest && forest.distanceSquared <= 2.8 * 2.8
      && (!foodSource || forest.distanceSquared < foodDistance);
    const nextJob = canGather ? 'gatherer' : 'farmer';
    const nextTarget = canGather ? forest : foodSource;
    const nextX = nextTarget?.x ?? resident.home?.x ?? resident.x;
    const nextZ = nextTarget?.z ?? resident.home?.z ?? resident.z;
    const targetChanged = nextJob === 'gatherer'
      ? resident.jobTarget?.x !== nextX || resident.jobTarget?.z !== nextZ
      : resident.jobTarget !== nextTarget;
    if (resident.job !== nextJob || targetChanged || resident.jobX !== nextX || resident.jobZ !== nextZ) {
      resident.job = nextJob;
      resident.jobTarget = nextTarget;
      resident.jobX = nextX;
      resident.jobZ = nextZ;
      if (resident.action === 'farm' || resident.action === 'gather') {
        resident.action = 'idle';
        resident.target = null;
        resident.timer = 0;
      }
    }
  }

  assignAllJobs() {
    for (const resident of this.residents) this.assignJob(resident);
  }

  findFoodStorage(x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const source of this.sources.food) {
      if (!source.active || !source.available || source.stock >= source.maxStock) continue;
      const dx = source.x - x;
      const dz = source.z - z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = source;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  buildHUD() {
    this.worldStats = addText('', {
      top: 'calc(env(safe-area-inset-top) + 14px)',
      left: 'calc(env(safe-area-inset-left) + 14px)'
    });
    this.worldStats.classList.add('world-panel', 'world-stats');
    this.worldStats.setAttribute('aria-live', 'polite');
    this.resourceStats = addText('', {
      top: 'calc(env(safe-area-inset-top) + 14px)',
      right: 'calc(env(safe-area-inset-right) + 14px)'
    });
    this.resourceStats.classList.add('world-panel', 'world-resources');
    this.worldEventFeed = addText('', {
      top: 'calc(env(safe-area-inset-top) + 258px)',
      left: 'calc(env(safe-area-inset-left) + 14px)'
    });
    this.worldEventFeed.classList.add('world-panel', 'world-event-feed');
    this.worldEventFeed.setAttribute('role', 'region');
    this.worldEventFeed.setAttribute('aria-label', 'World events');
    this.worldEventFeed.setAttribute('aria-live', 'polite');
    this.worldEventHeader = document.createElement('div');
    this.worldEventHeader.className = 'world-event-header';
    const eventTitle = document.createElement('span');
    eventTitle.textContent = 'World events';
    this.worldEventCloseButton = this.addActionButton({
      icon: 'x', label: 'Dismiss world events', onPress: () => this.toggleWorldEvents(),
      style: { position: 'relative' }, parent: this.worldEventHeader
    });
    this.worldEventCloseButton.classList.add('world-event-close');
    this.worldEventHeader.prepend(eventTitle);
    this.worldEventList = document.createElement('div');
    this.worldEventList.className = 'world-event-list';
    this.worldEventFeed.append(this.worldEventHeader, this.worldEventList);
    this.worldEventsToggle = this.addControl('bell', 'Reopen world events', () => this.toggleWorldEvents(), {
      top: 'calc(env(safe-area-inset-top) + 258px)',
      left: 'calc(env(safe-area-inset-left) + 14px)'
    });
    this.worldEventsToggle.classList.add('world-events-toggle');
    this.worldEventsBadge = document.createElement('span');
    this.worldEventsBadge.className = 'world-events-badge';
    this.worldEventsBadge.setAttribute('aria-hidden', 'true');
    this.worldEventsToggle.appendChild(this.worldEventsBadge);
    this.historyButton = this.addControl('activity', 'Open population and supplies history', () => this.toggleHistoryPanel(), {
      top: 'calc(env(safe-area-inset-top) + 136px)',
      right: 'calc(env(safe-area-inset-right) + 14px)'
    });
    this.historyButton.classList.add('world-control-history');
    this.regionsButton = this.addControl('table', 'Open the regions table', () => this.toggleRegionsPanel(), {
      top: 'calc(env(safe-area-inset-top) + 198px)', right: 'calc(env(safe-area-inset-right) + 80px)'
    });
    this.regionsButton.classList.add('world-control-regions');
    this.regionsButton.setAttribute('aria-expanded', 'false');
    this.modeReadout = addText('', {
      top: 'calc(env(safe-area-inset-top) + 175px)', left: '50%', transform: 'translateX(-50%)'
    });
    this.modeReadout.classList.add('world-mode');
    this.helpReadout = addText('', {
      top: 'calc(env(safe-area-inset-top) + 207px)', left: '50%', transform: 'translateX(-50%)'
    });
    this.helpReadout.classList.add('world-help');
    this.toolReadout = addText('', {
      bottom: 'calc(env(safe-area-inset-bottom) + 267px)', left: 'calc(env(safe-area-inset-left) + 14px)'
    });
    this.toolReadout.classList.add('world-panel', 'world-tool-readout');
    this.settingsTitle = addText('WORLD CLIMATE · POPULATION APPLIES ON RESET', {
      bottom: 'calc(env(safe-area-inset-bottom) + 319px)',
      left: 'calc(env(safe-area-inset-left) + 14px)'
    });
    this.settingsTitle.classList.add('world-settings-title');

    this.populationSlider = addSlider({
      label: 'Starting population', min: 4, max: 30, step: 2, value: this.settings.population,
      format: (value) => `${value} residents`,
      onInput: (value) => { this.settings.population = value; this.refreshHUD(); },
      style: { left: 'calc(env(safe-area-inset-left) + 14px)', bottom: 'calc(env(safe-area-inset-bottom) + 139px)' }
    });
    this.rainfallSlider = addSlider({
      label: 'Rainfall', min: 0, max: 100, step: 5, value: this.settings.rainfall,
      format: (value) => `${value}%`,
      onInput: (value) => {
        this.settings.rainfall = value;
        this.updateSeasonAndWeather();
        this.refreshHUD();
      },
      style: { left: 'calc(env(safe-area-inset-left) + 14px)', bottom: 'calc(env(safe-area-inset-bottom) + 82px)' }
    });
    this.fertilitySlider = addSlider({
      label: 'Food fertility', min: 0, max: 100, step: 5, value: this.settings.fertility,
      format: (value) => `${value}%`,
      onInput: (value) => { this.settings.fertility = value; this.refreshHUD(); },
      style: { left: 'calc(env(safe-area-inset-left) + 14px)', bottom: 'calc(env(safe-area-inset-bottom) + 25px)' }
    });
    this.temperatureSlider = addSlider({
      label: 'Base temperature', min: 5, max: 32, step: 1, value: this.settings.temperature,
      format: (value) => `${value}°C`,
      onInput: (value) => {
        this.settings.temperature = value;
        this.updateSeasonAndWeather();
        this.refreshHUD();
      },
      style: { left: 'calc(env(safe-area-inset-left) + 14px)', bottom: 'calc(env(safe-area-inset-bottom) + 196px)' }
    });
    for (const slider of [this.populationSlider, this.rainfallSlider, this.fertilitySlider, this.temperatureSlider]) {
      slider.element.classList.add('world-slider');
    }

    this.pauseButton = this.addControl('pause', 'Pause simulation', () => this.toggleRunning(), {
      top: 'calc(env(safe-area-inset-top) + 14px)', left: '50%', transform: 'translateX(-50%)'
    });
    this.speedButton = this.addControl('fast-forward', 'Change simulation speed', () => this.cycleSpeed(), {
      top: 'calc(env(safe-area-inset-top) + 14px)', left: 'calc(50% + 42px)'
    });
    this.resetButton = this.addControl('rotate-cw', 'Reset world', () => this.resetWorld(), {
      top: 'calc(env(safe-area-inset-top) + 14px)', left: 'calc(50% - 106px)'
    });
    this.modeButton = this.addControl('eye', 'Switch to Edit mode', () => this.toggleMode(), {
      top: 'calc(env(safe-area-inset-top) + 73px)', left: '50%', transform: 'translateX(-50%)'
    });
    this.resetButton.classList.add('world-control-reset');
    this.pauseButton.classList.add('world-control-pause');
    this.speedButton.classList.add('world-control-speed');
    this.modeButton.classList.add('world-control-mode');
    this.worldsButton = this.addControl('save', 'Open saved worlds and presets', () => this.openWorldPanel(), {
      top: 'calc(env(safe-area-inset-top) + 73px)', left: 'calc(50% + 56px)'
    });
    this.worldsButton.classList.add('world-control-worlds');
    this.zoomInButton = this.addControl('plus', 'Zoom in on the selected region', () => this.adjustZoom(-1), {
      right: 'calc(env(safe-area-inset-right) + 16px)', bottom: 'calc(env(safe-area-inset-bottom) + 99px)'
    });
    this.zoomOutButton = this.addControl('minus', 'Zoom out to the orbit view', () => this.adjustZoom(1), {
      right: 'calc(env(safe-area-inset-right) + 84px)', bottom: 'calc(env(safe-area-inset-bottom) + 99px)'
    });
    this.shuffleButton = this.addControl('shuffle', 'Visit a random populated region', () => this.visitRandomRegion(), {
      right: 'calc(env(safe-area-inset-right) + 144px)', bottom: 'calc(env(safe-area-inset-bottom) + 99px)'
    });
    // The overlay belongs to the close regional view, so its control only appears
    // while a settlement is on screen.
    this.needsButton = this.addControl('map-pin', 'Show urgent need markers', () => this.toggleUrgentNeeds(), {
      top: 'calc(env(safe-area-inset-top) + 198px)', right: 'calc(env(safe-area-inset-right) + 14px)'
    });
    this.needsButton.classList.add('world-control-needs');
    this.needsButton.style.display = 'none';
    this.followButton = this.addControl('crosshair', 'Follow the open resident', () => this.toggleFollowResident(), {
      top: 'calc(env(safe-area-inset-top) + 73px)', left: 'calc(50% + 112px)'
    });
    this.followButton.classList.add('world-control-follow');
    this.followButton.style.display = 'none';
    this.foodButton = this.addControl('leaf', 'Select food source tool', () => this.setTool('food'), {
      right: 'calc(env(safe-area-inset-right) + 152px)', bottom: 'calc(env(safe-area-inset-bottom) + 169px)'
    });
    this.waterButton = this.addControl('droplet', 'Select water source tool', () => this.setTool('water'), {
      right: 'calc(env(safe-area-inset-right) + 84px)', bottom: 'calc(env(safe-area-inset-bottom) + 169px)'
    });
    this.eraseButton = this.addControl('eraser', 'Select remove source tool', () => this.setTool('erase'), {
      right: 'calc(env(safe-area-inset-right) + 16px)', bottom: 'calc(env(safe-area-inset-bottom) + 169px)'
    });
    this.raiseButton = this.addControl('mountain', 'Raise land with brush', () => this.setTool('raise'), {
      right: 'calc(env(safe-area-inset-right) + 214px)', bottom: 'calc(env(safe-area-inset-bottom) + 169px)'
    });
    this.lowerButton = this.addControl('mountain-snow', 'Lower land with brush', () => this.setTool('lower'), {
      right: 'calc(env(safe-area-inset-right) + 280px)', bottom: 'calc(env(safe-area-inset-bottom) + 169px)'
    });
    this.grassButton = this.addControl('sprout', 'Paint grass', () => this.setTool('grass'), {
      right: 'calc(env(safe-area-inset-right) + 82px)', bottom: 'calc(env(safe-area-inset-bottom) + 235px)'
    });
    this.forestButton = this.addControl('trees', 'Paint forest', () => this.setTool('forest'), {
      right: 'calc(env(safe-area-inset-right) + 148px)', bottom: 'calc(env(safe-area-inset-bottom) + 235px)'
    });
    this.terrainWaterButton = this.addControl('waves', 'Paint water', () => this.setTool('terrain-water'), {
      right: 'calc(env(safe-area-inset-right) + 214px)', bottom: 'calc(env(safe-area-inset-bottom) + 235px)'
    });
    this.foodButton.classList.add('world-control-food');
    this.waterButton.classList.add('world-control-water');
    this.eraseButton.classList.add('world-control-erase');
    this.raiseButton.classList.add('world-control-raise');
    this.lowerButton.classList.add('world-control-lower');
    this.grassButton.classList.add('world-control-grass');
    this.forestButton.classList.add('world-control-forest');
    this.terrainWaterButton.classList.add('world-control-terrain-water');
    this.zoomInButton.classList.add('world-control-zoom-in');
    this.zoomOutButton.classList.add('world-control-zoom-out');
    this.shuffleButton.classList.add('world-control-shuffle');
    this.toolButtons = {
      food: this.foodButton,
      water: this.waterButton,
      erase: this.eraseButton,
      raise: this.raiseButton,
      lower: this.lowerButton,
      grass: this.grassButton,
      forest: this.forestButton,
      'terrain-water': this.terrainWaterButton
    };
    this.profilePanel = addText('', {
      top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'none'
    });
    this.profilePanel.classList.add('world-panel', 'world-profile');
    this.profileTitle = document.createElement('div');
    this.profileTitle.className = 'world-profile-title';
    this.profileContent = document.createElement('div');
    this.profileContent.className = 'world-profile-content';
    this.profilePanel.append(this.profileTitle, this.profileContent);
    this.profileChart = document.createElement('div');
    this.profileChart.className = 'world-profile-chart';
    this.profileChartCanvas = document.createElement('canvas');
    this.profileChartCanvas.className = 'world-profile-chart-canvas';
    this.profileChartCanvas.setAttribute('role', 'img');
    this.profileChartCanvas.setAttribute('aria-label', 'Hunger, thirst and shelter over the last simulated day');
    this.profileChartEmpty = document.createElement('p');
    this.profileChartEmpty.className = 'world-profile-chart-empty';
    this.profileChartEmpty.textContent = 'Needs are recorded as the day passes.';
    this.profileChartLegend = document.createElement('div');
    this.profileChartLegend.className = 'world-profile-chart-legend';
    for (const need of NEED_CHART_SERIES) {
      const item = document.createElement('span');
      item.className = 'world-profile-chart-key';
      item.style.setProperty('--need-color', need.css);
      item.textContent = need.label;
      this.profileChartLegend.appendChild(item);
    }
    this.profileChart.append(this.profileChartCanvas, this.profileChartEmpty, this.profileChartLegend);
    this.profilePanel.appendChild(this.profileChart);
    this.profileHousehold = document.createElement('div');
    this.profileHousehold.className = 'world-profile-household';
    this.profilePanel.appendChild(this.profileHousehold);
    this.profileCloseButton = addButton({
      icon: 'x', label: 'Close resident profile', onPress: () => this.closeResidentProfile(),
      style: { position: 'absolute', top: '8px', right: '8px' }, parent: this.profilePanel
    });
    this.profileCloseButton.classList.add('world-profile-close');
    this.buildWorldPanel();
    this.buildHistoryPanel();
    this.buildRegionsPanel();
    this.updateControls();
    this.renderWorldEvents();
  }

  buildHistoryPanel() {
    this.historyPanel = addText('', {
      top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'none'
    });
    this.historyPanel.classList.add('world-panel', 'world-history-panel');
    this.historyPanel.setAttribute('role', 'dialog');
    this.historyPanel.tabIndex = -1;

    const title = document.createElement('h2');
    title.id = 'world-history-title';
    this.historyPanel.setAttribute('aria-labelledby', title.id);
    title.className = 'world-history-title';
    title.textContent = 'World history';
    const subtitle = document.createElement('p');
    subtitle.className = 'world-history-subtitle';
    subtitle.textContent = 'Daily population and stored supplies · latest 30 days';

    this.historyCloseButton = this.addActionButton({
      icon: 'x', label: 'Close history', onPress: () => this.closeHistoryPanel(),
      style: { position: 'absolute', top: '10px', right: '10px' }, parent: this.historyPanel
    });
    this.historyCloseButton.classList.add('world-history-close');

    this.historySeriesControls = document.createElement('div');
    this.historySeriesControls.className = 'world-history-controls';
    this.historySeriesButtons = {};
    for (const series of HISTORY_SERIES) {
      const button = this.addActionButton({
        icon: series.icon,
        label: `Show ${series.label.toLowerCase()} history`,
        onPress: () => {
          this.selectedHistorySeries = series.id;
          this.renderHistoryChart();
        },
        style: { position: 'relative' },
        parent: this.historySeriesControls
      });
      button.classList.add('world-history-series');
      button.style.setProperty('--history-color', series.color);
      button.setAttribute('aria-pressed', 'false');
      const label = document.createElement('span');
      label.className = 'world-history-series-label';
      label.textContent = series.label;
      const value = document.createElement('span');
      value.className = 'world-history-series-value';
      value.textContent = '—';
      button.append(label, value);
      this.historySeriesButtons[series.id] = { button, value };
    }

    this.historyChart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.historyChart.classList.add('world-history-chart');
    this.historyChart.setAttribute('viewBox', '0 0 360 190');
    this.historyChart.setAttribute('role', 'img');
    this.historyChart.setAttribute('aria-label', 'Daily history chart');
    this.historyNoData = document.createElement('div');
    this.historyNoData.className = 'world-history-empty';
    this.historyNoData.textContent = 'The first daily snapshot is ready. History grows as the simulation advances.';
    this.historyCaption = document.createElement('p');
    this.historyCaption.className = 'world-history-caption';
    this.historyCaption.setAttribute('aria-live', 'polite');

    this.historyPanel.append(
      title, subtitle, this.historySeriesControls, this.historyChart,
      this.historyNoData, this.historyCaption
    );
    this.historyButton.setAttribute('aria-expanded', 'false');
    this.renderHistoryChart();
  }

  toggleHistoryPanel() {
    if (this.historyPanel.style.display !== 'none') {
      this.closeHistoryPanel();
      return;
    }
    if (this.worldPanel.style.display !== 'none') this.closeWorldPanel();
    if (this.regionsPanel?.style.display !== 'none') this.closeRegionsPanel();
    if (this.profileResident) this.closeResidentProfile();
    this.historyPanel.style.display = 'block';
    this.historyButton.setAttribute('aria-expanded', 'true');
    this.renderHistoryChart();
    this.historyCloseButton.focus();
  }

  closeHistoryPanel() {
    if (!this.historyPanel) return;
    this.historyPanel.style.display = 'none';
    this.historyButton.setAttribute('aria-expanded', 'false');
    this.historyButton.focus();
  }

  // The regions table: every region side by side, so one can be compared with the
  // rest without selecting each in turn. It lists the same figures the regional
  // card shows, read from the same region objects.
  buildRegionsPanel() {
    this.regionsPanel = addText('', {
      top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'none'
    });
    this.regionsPanel.classList.add('world-panel', 'world-regions-panel');
    this.regionsPanel.setAttribute('role', 'dialog');
    this.regionsPanel.setAttribute('aria-labelledby', 'world-regions-title');
    this.regionsPanel.tabIndex = -1;

    const title = document.createElement('h2');
    title.id = 'world-regions-title';
    title.className = 'world-regions-title';
    title.textContent = 'Regions';
    const subtitle = document.createElement('p');
    subtitle.className = 'world-regions-subtitle';
    subtitle.textContent = 'Every region side by side · select a row to show it on the planet';

    this.regionsCloseButton = this.addActionButton({
      icon: 'x', label: 'Close regions', onPress: () => this.closeRegionsPanel(),
      style: { position: 'absolute', top: '10px', right: '10px' }, parent: this.regionsPanel
    });
    this.regionsCloseButton.classList.add('world-regions-close');

    this.regionsTable = document.createElement('table');
    this.regionsTable.className = 'world-regions-table';
    this.regionsTable.innerHTML = '<thead><tr><th scope="col">Region</th><th scope="col">Pop</th>'
      + '<th scope="col">Health</th><th scope="col">Food</th><th scope="col">Water</th>'
      + '<th scope="col">Weather</th></tr></thead>';
    this.regionsBody = document.createElement('tbody');
    this.regionsTable.appendChild(this.regionsBody);
    this.regionsPanel.append(title, subtitle, this.regionsTable);
  }

  toggleRegionsPanel() {
    if (this.regionsPanel.style.display !== 'none') {
      this.closeRegionsPanel();
      return;
    }
    if (this.worldPanel.style.display !== 'none') this.closeWorldPanel();
    if (this.historyPanel.style.display !== 'none') this.closeHistoryPanel();
    if (this.profileResident) this.closeResidentProfile();
    this.regionsPanel.style.display = 'block';
    this.regionsButton.setAttribute('aria-expanded', 'true');
    this.renderRegionsTable();
    this.regionsCloseButton.focus();
  }

  closeRegionsPanel() {
    if (!this.regionsPanel) return;
    this.regionsPanel.style.display = 'none';
    this.regionsButton.setAttribute('aria-expanded', 'false');
    this.regionsButton.focus();
  }

  // Rebuilt on each refresh while the panel is open, so the figures keep moving
  // with the simulation. The selected region's row is lit.
  renderRegionsTable() {
    if (!this.regionsBody || this.regionsPanel.style.display === 'none') return;
    const rows = this.regionSim.regions.map((region) => {
      const weather = region.alerts?.length
        ? region.alerts.map((alert) => `${alert.label} · ${alert.daysLeft}d`).join(', ')
        : 'Calm';
      const belt = `${region.zone} ${Math.abs(region.latitude)}°${region.latitude < 0 ? 'S' : 'N'}`;
      return {
        region,
        belt,
        cells: [
          null,
          String(region.population),
          `${Math.round(region.health)}%`,
          `${Math.round(region.food.stock)} · ${this.forecastLabel(region.forecast?.food)}`,
          `${Math.round(region.water.stock)} · ${this.forecastLabel(region.forecast?.water)}`,
          weather
        ]
      };
    });
    this.regionsBody.replaceChildren();
    for (const { region, belt, cells } of rows) {
      const row = document.createElement('tr');
      row.className = 'world-regions-row';
      row.classList.toggle('is-selected', region === this.selectedRegion);
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', `Show ${region.name} on the planet`);
      row.setAttribute('aria-pressed', String(region === this.selectedRegion));
      cells.forEach((text, index) => {
        const cell = document.createElement('td');
        if (index === 0) {
          const name = document.createElement('span');
          name.className = 'world-regions-name';
          name.textContent = region.name;
          const beltLabel = document.createElement('span');
          beltLabel.className = 'world-regions-belt';
          beltLabel.textContent = belt;
          cell.append(name, beltLabel);
        } else {
          cell.textContent = text;
        }
        row.appendChild(cell);
      });
      const select = () => this.selectRegionFromTable(region);
      row.addEventListener('click', select);
      row.addEventListener('keydown', (event) => {
        if (event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          select();
        }
      });
      this.regionsBody.appendChild(row);
    }
  }

  // Selecting a row shows that region on the planet, as tapping its marker does.
  // The panel stays open so several regions can be compared in turn.
  selectRegionFromTable(region) {
    this.selectRegion(region, false);
    this.statusMessage = `${region.name} selected from the regions table.`;
    this.renderRegionsTable();
    this.updateControls();
  }

  renderHistoryChart() {
    if (!this.historyChart) return;
    const history = this.history ?? [];
    const series = HISTORY_SERIES.find((item) => item.id === this.selectedHistorySeries) ?? HISTORY_SERIES[0];
    for (const item of HISTORY_SERIES) {
      const controls = this.historySeriesButtons[item.id];
      const selected = item.id === series.id;
      controls.button.classList.toggle('is-selected', selected);
      controls.button.setAttribute('aria-pressed', String(selected));
      const latestValue = history.at(-1)?.[item.id];
      controls.value.textContent = Number.isFinite(latestValue) ? String(Math.round(latestValue)) : '—';
    }

    this.historyChart.replaceChildren();
    if (!history.length) {
      this.historyChart.style.display = 'none';
      this.historyNoData.style.display = 'block';
      this.historyCaption.textContent = 'No daily snapshots yet.';
      return;
    }

    this.historyChart.style.display = 'block';
    this.historyNoData.style.display = 'none';
    const namespace = 'http://www.w3.org/2000/svg';
    const addSvgElement = (name, attributes, parent = this.historyChart) => {
      const element = document.createElementNS(namespace, name);
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
      parent.appendChild(element);
      return element;
    };
    const left = 40;
    const right = 350;
    const top = 16;
    const bottom = 150;
    const values = history.map((sample) => Math.max(0, sample[series.id]));
    const rawMax = Math.max(1, ...values);
    const magnitude = 10 ** Math.floor(Math.log10(rawMax));
    const chartMax = Math.ceil(rawMax / (magnitude / 2)) * (magnitude / 2);
    for (let tick = 0; tick <= 2; tick += 1) {
      const ratio = tick / 2;
      const y = bottom - ratio * (bottom - top);
      addSvgElement('line', { x1: left, y1: y, x2: right, y2: y, class: 'world-history-grid' });
      addSvgElement('text', {
        x: left - 7, y: y + 3, 'text-anchor': 'end', class: 'world-history-axis-label'
      }).textContent = String(Math.round(chartMax * ratio));
    }

    const xFor = (index) => history.length > 1
      ? left + index / (history.length - 1) * (right - left)
      : left;
    const yFor = (value) => bottom - Math.max(0, value) / chartMax * (bottom - top);
    const pathData = values.map((value, index) => `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`).join(' ');
    addSvgElement('path', {
      d: pathData, class: 'world-history-line', stroke: series.color
    });
    for (let index = 0; index < values.length; index += 1) {
      addSvgElement('circle', {
        cx: xFor(index), cy: yFor(values[index]), r: 3,
        fill: series.color, class: 'world-history-point'
      });
    }

    const labelIndices = [...new Set([
      0, Math.round((history.length - 1) / 3), Math.round((history.length - 1) * 2 / 3), history.length - 1
    ])];
    for (const index of labelIndices) {
      const anchor = index === 0 ? 'start' : index === history.length - 1 ? 'end' : 'middle';
      addSvgElement('text', {
        x: xFor(index), y: 170, 'text-anchor': anchor, class: 'world-history-axis-label'
      }).textContent = `Day ${history[index].day}`;
    }
    addSvgElement('text', {
      x: (left + right) / 2, y: 186, 'text-anchor': 'middle', class: 'world-history-axis-label'
    }).textContent = 'SIMULATED DAY';

    const first = history[0];
    const latest = history[history.length - 1];
    const total = Math.round(latest[series.id]);
    this.historyChart.setAttribute(
      'aria-label', `${series.label} history from Day ${first.day} to Day ${latest.day}; latest total ${total} ${series.unit}.`
    );
    this.historyCaption.textContent = `${series.label}: ${total} ${series.unit} · Day ${first.day} to Day ${latest.day}`;
  }

  buildWorldPanel() {
    this.worldPanel = addText('', {
      top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'none'
    });
    this.worldPanel.classList.add('world-panel', 'world-library');
    this.worldPanel.setAttribute('role', 'dialog');
    this.worldPanel.setAttribute('aria-modal', 'true');

    const title = document.createElement('h2');
    title.id = 'world-library-title';
    this.worldPanel.setAttribute('aria-labelledby', title.id);
    title.className = 'world-library-title';
    title.textContent = 'World library';
    const intro = document.createElement('p');
    intro.className = 'world-library-copy';
    intro.textContent = 'Save this world to return to its residents, global supplies, and climate.';
    this.worldPanel.append(title, intro);

    const form = document.createElement('form');
    form.className = 'world-library-form';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'world-library-label';
    nameLabel.textContent = 'Name this world';
    this.worldNameInput = document.createElement('input');
    this.worldNameInput.className = 'world-library-input';
    this.worldNameInput.type = 'text';
    this.worldNameInput.maxLength = 40;
    this.worldNameInput.autocomplete = 'off';
    this.worldNameInput.setAttribute('aria-label', 'World name');
    this.worldNameInput.value = this.worldName;
    nameLabel.appendChild(this.worldNameInput);
    form.appendChild(nameLabel);
    this.worldNameInput.addEventListener('input', () => this.updateSavedWorldControls());
    this.worldNameInput.addEventListener('keydown', (event) => {
      if (event.code === 'Enter') {
        event.preventDefault();
        this.saveCurrentWorld();
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.saveCurrentWorld();
    });
    this.saveWorldButton = this.addActionButton({
      icon: 'save', label: 'Save world', onPress: () => this.saveCurrentWorld(),
      style: { position: 'relative' }, parent: form
    });
    this.saveWorldButton.classList.add('world-library-action');
    this.saveWorldButton.append(document.createTextNode('Save world'));
    this.worldPanel.appendChild(form);

    const savedLabel = document.createElement('label');
    savedLabel.className = 'world-library-label';
    savedLabel.textContent = 'Saved worlds';
    this.savedWorldSelect = document.createElement('select');
    this.savedWorldSelect.className = 'world-library-select';
    this.savedWorldSelect.setAttribute('aria-label', 'Select a saved world');
    savedLabel.appendChild(this.savedWorldSelect);
    this.worldPanel.appendChild(savedLabel);
    this.savedWorldSelect.addEventListener('change', () => this.updateSavedWorldControls());

    const savedActions = document.createElement('div');
    savedActions.className = 'world-library-actions';
    this.loadWorldButton = this.addActionButton({
      icon: 'folder-open', label: 'Load selected world', onPress: () => this.loadSelectedWorld(),
      style: { position: 'relative' }, parent: savedActions
    });
    this.loadWorldButton.classList.add('world-library-action');
    this.loadWorldButton.append(document.createTextNode('Load'));
    this.deleteWorldButton = this.addActionButton({
      icon: 'trash-2', label: 'Delete selected world', onPress: () => this.deleteSelectedWorld(),
      style: { position: 'relative' }, parent: savedActions
    });
    this.deleteWorldButton.classList.add('world-library-action', 'world-library-delete');
    this.deleteWorldButton.append(document.createTextNode('Delete'));
    this.worldPanel.appendChild(savedActions);

    const presetLabel = document.createElement('label');
    presetLabel.className = 'world-library-label';
    presetLabel.textContent = 'Start a new world';
    this.presetSelect = document.createElement('select');
    this.presetSelect.className = 'world-library-select';
    this.presetSelect.setAttribute('aria-label', 'Choose a world preset');
    for (const [id, preset] of Object.entries(WORLD_PRESETS)) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = preset.name;
      this.presetSelect.appendChild(option);
    }
    presetLabel.appendChild(this.presetSelect);
    this.worldPanel.appendChild(presetLabel);
    this.startPresetButton = this.addActionButton({
      icon: 'rotate-cw', label: 'Start a new world from this preset', onPress: () => this.startSelectedPreset(),
      style: { position: 'relative' }, parent: this.worldPanel
    });
    this.startPresetButton.classList.add('world-library-action', 'world-library-preset');
    this.startPresetButton.append(document.createTextNode('Start preset'));

    this.worldLibraryStatus = document.createElement('div');
    this.worldLibraryStatus.className = 'world-library-status';
    this.worldLibraryStatus.setAttribute('role', 'status');
    this.worldLibraryStatus.setAttribute('aria-live', 'polite');
    this.worldPanel.appendChild(this.worldLibraryStatus);
    const help = document.createElement('p');
    help.className = 'world-library-help';
    help.textContent = 'Keyboard: Ctrl/Cmd+S opens save, Ctrl/Cmd+O opens worlds, Tab and Enter use controls, Delete removes a selected save, Esc closes.';
    this.worldPanel.appendChild(help);

    this.worldPanelClose = this.addActionButton({
      icon: 'x', label: 'Close world library', onPress: () => this.closeWorldPanel(),
      style: { position: 'absolute', top: '12px', right: '12px' }, parent: this.worldPanel
    });
    this.worldPanelClose.classList.add('world-profile-close', 'world-library-close');
    this.presetSelect.value = this.presetId;
    this.refreshSavedWorlds();
  }

  renderWorldEvents() {
    if (!this.worldEventFeed) return;
    // Notices keep being recorded in Edit mode, but its climate panel needs the
    // room, so the feed only appears while the world runs on its own.
    const editing = this.mode === 'edit';
    const open = this.worldEventsVisible && !editing;
    this.worldEventFeed.style.display = open ? 'flex' : 'none';
    this.worldEventsToggle.style.display = !this.worldEventsVisible && !editing ? 'block' : 'none';
    this.worldEventsBadge.textContent = this.unseenWorldEvents > 9 ? '9+' : String(this.unseenWorldEvents || '');
    this.worldEventsBadge.hidden = this.unseenWorldEvents === 0;
    this.worldEventList.replaceChildren();
    if (!this.worldEvents.length) {
      const empty = document.createElement('p');
      empty.className = 'world-event-empty';
      empty.textContent = 'No notices yet.';
      this.worldEventList.appendChild(empty);
      return;
    }
    for (const event of this.worldEvents.slice(0, 5)) {
      const row = document.createElement('div');
      row.className = `world-event-item world-event-${event.kind}`;
      const day = document.createElement('span');
      day.className = 'world-event-day';
      day.textContent = `DAY ${event.day}`;
      const message = document.createElement('span');
      message.className = 'world-event-message';
      message.textContent = event.message;
      row.append(day, message);
      this.worldEventList.appendChild(row);
    }
  }

  toggleWorldEvents() {
    this.worldEventsVisible = !this.worldEventsVisible;
    if (this.worldEventsVisible) this.unseenWorldEvents = 0;
    this.renderWorldEvents();
  }

  addWorldEvent(kind, message) {
    this.worldEvents.unshift({
      kind,
      day: Math.floor(this.simSeconds / DAY_SECONDS) + 1,
      message
    });
    this.worldEvents.length = Math.min(this.worldEvents.length, 5);
    if (!this.worldEventsVisible) this.unseenWorldEvents += 1;
    this.renderWorldEvents();
  }

  clearWorldEvents() {
    this.worldEvents.length = 0;
    this.worldEventsVisible = true;
    this.unseenWorldEvents = 0;
    this.renderWorldEvents();
  }

  addActionButton(options) {
    const button = addButton(options);
    button.addEventListener('click', (event) => {
      if (event.detail === 0) options.onPress?.(event);
    });
    return button;
  }

  addControl(icon, label, onPress, style) {
    const button = this.addActionButton({ icon, label, onPress, style: { position: 'absolute', ...style } });
    button.classList.add('world-control');
    return button;
  }

  createListeners() {
    this.onKeyDown = (event) => {
      const command = event.ctrlKey || event.metaKey;
      if (command && event.code === 'KeyS') {
        event.preventDefault();
        if (this.worldPanel.style.display === 'none') this.openWorldPanel('name');
        else this.worldNameInput.focus();
        return;
      }
      if (command && event.code === 'KeyO') {
        event.preventDefault();
        this.openWorldPanel('world');
        return;
      }
      if (this.worldPanel?.contains(event.target)) {
        if (event.code === 'Escape') {
          event.preventDefault();
          this.closeWorldPanel();
        } else if (event.code === 'Delete' && event.target === this.savedWorldSelect) {
          event.preventDefault();
          this.deleteSelectedWorld();
        }
        return;
      }
      if (this.historyPanel && this.historyPanel.style.display !== 'none') {
        if (event.code === 'Escape' || (event.code === 'KeyC' && !command && !event.altKey)) {
          event.preventDefault();
          this.closeHistoryPanel();
        }
        return;
      }
      if (this.regionsPanel && this.regionsPanel.style.display !== 'none') {
        if (event.code === 'Escape' || (event.code === 'KeyB' && !command && !event.altKey)) {
          event.preventDefault();
          if (!event.repeat) this.closeRegionsPanel();
        }
        return;
      }
      if (event.code === 'KeyC' && !command && !event.altKey) {
        event.preventDefault();
        if (!event.repeat) this.toggleHistoryPanel();
        return;
      }
      if (event.code === 'KeyB' && !command && !event.altKey) {
        event.preventDefault();
        if (!event.repeat) this.toggleRegionsPanel();
        return;
      }
      // Household moves work even when a member's button has focus after a press.
      if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
        event.preventDefault();
        if (!event.repeat) this.cycleHouseholdMember(event.code === 'BracketRight' ? 1 : -1);
        return;
      }
      if (event.target instanceof HTMLButtonElement && event.target.closest('#hud')) return;
      if (!GAME_KEYS.has(event.code)) return;
      const rangeInput = event.target instanceof HTMLInputElement && event.target.type === 'range';
      if (rangeInput && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) return;
      event.preventDefault();
      if (MOVE_KEYS.has(event.code)) this.held.add(event.code);
      if (event.repeat) return;

      if (event.code === 'Space' || event.code === 'KeyP') this.toggleRunning();
      else if (event.code === 'KeyT') this.cycleSpeed();
      else if (event.code === 'KeyR') this.resetWorld();
      else if (event.code === 'KeyM') this.toggleMode();
      else if (event.code === 'KeyF') this.inspectNextResident();
      else if (event.code === 'KeyN') this.toggleWorldEvents();
      else if (event.code === 'KeyV') this.visitRandomRegion();
      else if (event.code === 'KeyU') this.toggleUrgentNeeds();
      else if (event.code === 'KeyG') this.toggleFollowResident();
      else if (event.code === 'Escape' && this.profileResident) this.closeResidentProfile();
      else if (event.code === 'Escape' && this.mode === 'edit') this.setMode('observer');
      else if (/^Digit[1-8]$/.test(event.code)) this.focusRegion(this.planetView.regions[Number(event.code.slice(-1)) - 1]);
      else if (event.code === 'Enter' && this.mode === 'edit') {
        const canvas = this.game.renderer.domElement;
        const rect = canvas.getBoundingClientRect();
        this.pointerToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
        this.applyToolAtPointer();
      }
      else if (event.code === 'Equal' || event.code === 'NumpadAdd') this.adjustZoom(-1);
      else if (event.code === 'Minus' || event.code === 'NumpadSubtract') this.adjustZoom(1);
    };
    this.onKeyUp = (event) => this.held.delete(event.code);
    this.onBlur = () => {
      this.held.clear();
      this.pointers.clear();
      this.pinching = false;
      this.pinchDistance = 0;
    };
    this.onPointerDown = (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      this.game.renderer.domElement.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size === 2) {
        this.beginPinch();
        return;
      }
      this.pointerId = event.pointerId;
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
      this.pointerLastX = event.clientX;
      this.pointerLastY = event.clientY;
      this.pointerMoved = false;
      this.pointerRegion = this.pickRegionAtPointer(event.clientX, event.clientY);
      this.pointerResident = null;
      if (this.pointerRegion) {
        this.pointerWorldValid = false;
        this.updateBrushPreview();
      } else {
        this.pointerToWorld(event.clientX, event.clientY);
        this.lastBrushX = this.pointerWorld.x;
        this.lastBrushZ = this.pointerWorld.z;
      }
      if (this.mode === 'edit' && LAND_TOOLS.has(this.selectedTool) && !this.pointerRegion) this.applyToolAtPointer();
    };
    this.onPointerMove = (event) => {
      if (this.pointers.has(event.pointerId)) {
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      if (this.pinching) {
        // A finger lifted without its pointerup would otherwise leave the camera
        // stuck in a pinch that never ends.
        if (this.pointers.size < 2) this.endPinch();
        else {
          this.updatePinch();
          return;
        }
      }
      const activePointer = event.pointerId === this.pointerId;
      this.pointerToWorld(event.clientX, event.clientY);
      if (!activePointer) return;
      const dx = event.clientX - this.pointerLastX;
      const dy = event.clientY - this.pointerLastY;
      if (Math.abs(event.clientX - this.pointerStartX) + Math.abs(event.clientY - this.pointerStartY) > 8) this.pointerMoved = true;
      if (this.pointerMoved && this.mode === 'edit' && LAND_TOOLS.has(this.selectedTool) && !this.pointerRegion) {
        const strokeDistance = Math.hypot(this.pointerWorld.x - this.lastBrushX, this.pointerWorld.z - this.lastBrushZ);
        if (this.pointerWorldValid && strokeDistance >= this.brushRadius * 0.28) {
          this.applyToolAtPointer();
          this.lastBrushX = this.pointerWorld.x;
          this.lastBrushZ = this.pointerWorld.z;
        }
      } else if (this.pointerMoved) {
        this.orbitCamera(-dx * 0.006, dy * 0.004);
        this.pointerToWorld(event.clientX, event.clientY);
      }
      this.pointerLastX = event.clientX;
      this.pointerLastY = event.clientY;
    };
    this.onPointerUp = (event) => {
      this.pointers.delete(event.pointerId);
      if (this.pinching) {
        if (this.pointers.size < 2) this.endPinch();
        return;
      }
      if (event.pointerId !== this.pointerId) return;
      const resident = !this.pointerMoved && this.settlementVisible
        ? this.pickResidentAtPointer(event.clientX, event.clientY)
        : null;
      if (resident) {
        this.openResidentProfile(resident);
      } else if (!this.pointerMoved && this.pointerRegion) {
        this.focusRegion(this.pointerRegion);
      } else if (!this.pointerMoved && this.mode === 'edit' && !LAND_TOOLS.has(this.selectedTool) && !this.pointerRegion) {
        this.pointerToWorld(event.clientX, event.clientY);
        this.applyToolAtPointer();
      }
      this.pointerResident = null;
      this.pointerRegion = null;
      this.pointerId = null;
    };
    this.onPointerCancel = (event) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.endPinch();
      this.pointerResident = null;
      this.pointerRegion = null;
      this.pointerId = null;
    };
    this.onWheel = (event) => {
      event.preventDefault();
      this.stopFollowing();
      this.zoomBy(event.deltaY > 0 ? ZOOM_OUT_STEP : ZOOM_IN_STEP);
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    const canvas = this.game.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  pointerToWorld(clientX, clientY) {
    const rect = this.game.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.game.camera);
    const terrainHit = this.raycaster.intersectObject(this.landscape.mesh, false)[0];
    if (terrainHit) {
      this.pointerWorld.copy(terrainHit.point);
    } else {
      const planeHit = this.raycaster.ray.intersectPlane(this.groundPlane, this.pointerWorld);
      if (!planeHit) {
        this.pointerWorldValid = false;
        this.updateBrushPreview();
        return false;
      }
      this.pointerWorld.y = this.landscape.heightAt(this.pointerWorld.x, this.pointerWorld.z);
    }
    this.pointerWorldValid = this.landscape.contains(this.pointerWorld.x, this.pointerWorld.z);
    this.updateBrushPreview();
    return this.pointerWorldValid;
  }

  applyToolAtPointer() {
    if (this.mode !== 'edit') return;
    if (!this.pointerWorldValid) {
      this.statusMessage = 'Choose a spot on the island first.';
      this.refreshHUD();
      return;
    }
    if (LAND_TOOLS.has(this.selectedTool)) {
      this.applyLandscapeBrush();
    } else if (this.selectedTool === 'erase') {
      this.removeSourceAt(this.pointerWorld.x, this.pointerWorld.z);
    } else {
      this.placeSource(this.selectedTool, this.pointerWorld.x, this.pointerWorld.z);
    }
  }

  placeSource(kind, x, z) {
    if (x * x + z * z > ISLAND_RADIUS * ISLAND_RADIUS * 0.86) {
      this.statusMessage = 'Choose a spot on the island, away from the shore.';
      this.refreshHUD();
      return;
    }
    if (!this.landscape.isWalkableAt(x, z)) {
      this.statusMessage = 'Sources can only be placed on dry land.';
      this.refreshHUD();
      return;
    }
    for (const sourceKind of ['food', 'water']) {
      for (const source of this.sources[sourceKind]) {
        if (!source.active) continue;
        const dx = x - source.x;
        const dz = z - source.z;
        if (dx * dx + dz * dz < 0.85 * 0.85) {
          this.statusMessage = 'Sources need a little room between them.';
          this.refreshHUD();
          return;
        }
      }
    }
    const placed = this.addSource(kind, x, z, 85);
    if (placed) this.assignAllJobs();
    this.statusMessage = placed ? `${kind === 'food' ? 'Food grove' : 'Freshwater pool'} placed.` : 'Source limit reached; remove one first.';
    this.refreshHUD();
  }

  removeSourceAt(x, z) {
    let nearest = null;
    let nearestDistance = 0.95 * 0.95;
    for (const kind of ['food', 'water']) {
      for (const source of this.sources[kind]) {
        if (!source.active) continue;
        const dx = x - source.x;
        const dz = z - source.z;
        const distance = dx * dx + dz * dz;
        if (distance < nearestDistance) {
          nearest = source;
          nearestDistance = distance;
        }
      }
    }
    if (nearest) {
      nearest.active = false;
      nearest.group.visible = false;
      this.statusMessage = `${nearest.kind === 'food' ? 'Food grove' : 'Water pool'} removed.`;
    } else {
      this.statusMessage = 'Tap or click close to a source to remove it.';
    }
    this.assignAllJobs();
    this.refreshHUD();
  }

  findNearestSource(kind, x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const source of this.sources[kind]) {
      if (!source.active || !source.available || source.stock < 1) continue;
      const dx = x - source.x;
      const dz = z - source.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = source;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  findNearestHome(x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const home of this.homes) {
      if (!home.available) continue;
      const dx = x - home.x;
      const dz = z - home.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = home;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  chooseActivity(resident, hour) {
    resident.target = null;
    resident.timer = 0;
    const wantsWater = resident.thirst > 44;
    const wantsFood = resident.hunger > 47;
    let source = null;

    if (wantsWater && (!wantsFood || resident.thirst >= resident.hunger)) source = this.findNearestSource('water', resident.x, resident.z);
    if (source) {
      resident.action = 'water';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }
    if (wantsFood) source = this.findNearestSource('food', resident.x, resident.z);
    if (source) {
      resident.action = 'food';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }
    if (wantsWater) source = this.findNearestSource('water', resident.x, resident.z);
    if (source) {
      resident.action = 'water';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }

    const night = hour >= 20 || hour < 6;
    if (resident.shelter > 64 || (night && resident.shelter > 32)) {
      const home = this.findNearestHome(resident.x, resident.z);
      if (home) {
        resident.action = 'shelter';
        resident.target = home;
        resident.targetX = home.x;
        resident.targetZ = home.z;
        return;
      }
    }

    if (!night && resident.jobTarget) {
      resident.action = resident.job === 'gatherer' ? 'gather' : 'farm';
      resident.target = resident.jobTarget;
      resident.targetX = resident.jobX;
      resident.targetZ = resident.jobZ;
      resident.timer = 4 + Math.random() * 2;
      return;
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = 1.2 + Math.random() * 3.2;
    const wanderX = Math.cos(angle) * radius;
    const wanderZ = Math.sin(angle) * radius;
    const destination = this.landscape.nearestWalkable(wanderX, wanderZ);
    resident.action = 'wander';
    resident.targetX = destination?.x ?? wanderX;
    resident.targetZ = destination?.z ?? wanderZ;
    resident.timer = 4 + Math.random() * 7;
  }

  produceFood(resident) {
    const source = this.findFoodStorage(resident.jobX, resident.jobZ);
    if (!source) return false;
    const season = SEASONS[this.seasonIndex];
    const weatherYield = this.weather === 'rain' ? 1.15 : this.weather === 'dry' ? 0.68 : 1;
    const baseYield = resident.job === 'gatherer' ? 7 : 8;
    source.stock = Math.min(source.maxStock, source.stock + baseYield * season.food * weatherYield);
    this.updateSourceVisual(source);
    return true;
  }

  tickResident(resident, dt, hour) {
    const coldStress = Math.max(0, 12 - this.temperature);
    const heatStress = Math.max(0, this.temperature - 28);
    resident.hunger = Math.min(100, resident.hunger + dt * (0.105 + coldStress * 0.0015));
    resident.thirst = Math.min(100, resident.thirst + dt * (0.13 + heatStress * 0.006));
    resident.shelter = Math.min(100, resident.shelter + dt * (0.035 + coldStress * 0.004));

    const critical = Math.max(0, resident.hunger - 76) + Math.max(0, resident.thirst - 76) + Math.max(0, resident.shelter - 88);
    if (critical > 0) resident.health -= dt * (0.012 + critical * 0.0024);
    else if (resident.hunger < 58 && resident.thirst < 58) resident.health = Math.min(100, resident.health + dt * 0.012);
    const temperatureStress = Math.max(0, 6 - this.temperature) + Math.max(0, this.temperature - 38);
    if (temperatureStress > 0) resident.health -= dt * temperatureStress * 0.001;

    if ((resident.action === 'food' || resident.action === 'water') && (!resident.target || !resident.target.active || resident.target.stock < 1)) {
      resident.action = 'idle';
      resident.target = null;
      resident.timer = 0;
    }
    const hasUrgentFood = resident.hunger > 47 && this.findNearestSource('food', resident.x, resident.z);
    const hasUrgentWater = resident.thirst > 44 && this.findNearestSource('water', resident.x, resident.z);
    const wantsShelter = resident.shelter > 64 || ((hour >= 20 || hour < 6) && resident.shelter > 32);
    if ((resident.action === 'farm' || resident.action === 'gather') && (hasUrgentFood || hasUrgentWater || wantsShelter)) {
      resident.action = 'idle';
      resident.target = null;
      resident.timer = 0;
    }
    if ((resident.action === 'farm' || resident.action === 'gather') && !resident.jobTarget) {
      this.assignJob(resident);
      if (!resident.jobTarget) resident.action = 'idle';
    }
    if (resident.action === 'rest') {
      resident.shelter = Math.max(0, resident.shelter - dt * 0.62);
      resident.health = Math.min(100, resident.health + dt * 0.02);
      resident.timer -= dt;
      if (resident.timer <= 0) resident.action = 'idle';
      return;
    }
    if (resident.action === 'idle') this.chooseActivity(resident, hour);
    if (resident.action === 'wander') {
      resident.timer -= dt;
      if (resident.timer <= 0) {
        resident.action = 'idle';
        return;
      }
    }

    const targetDx = resident.targetX - resident.x;
    const targetDz = resident.targetZ - resident.z;
    const targetDistance = Math.hypot(targetDx, targetDz);
    if (targetDistance < 0.36) {
      if (resident.action === 'farm' || resident.action === 'gather') {
        resident.timer -= dt;
        if (resident.timer <= 0) {
          this.produceFood(resident);
          resident.timer = 5 + Math.random() * 2;
        }
        return;
      }
      if (resident.action === 'food' && resident.target?.active && resident.target.available && resident.target.stock >= 1) {
        resident.target.stock = Math.max(0, resident.target.stock - 8);
        resident.hunger = Math.max(0, resident.hunger - 58);
        resident.action = 'idle';
        resident.target = null;
      } else if (resident.action === 'water' && resident.target?.active && resident.target.available && resident.target.stock >= 1) {
        resident.target.stock = Math.max(0, resident.target.stock - 8);
        resident.thirst = Math.max(0, resident.thirst - 62);
        resident.action = 'idle';
        resident.target = null;
      } else if (resident.action === 'shelter' && resident.target?.available) {
        resident.shelter = Math.max(0, resident.shelter - 65);
        resident.health = Math.min(100, resident.health + 5);
        resident.action = 'rest';
        resident.timer = 10;
      } else if (resident.action === 'wander') {
        resident.action = 'idle';
      }
      return;
    }

    if (resident.pathVersion !== this.terrainVersion || resident.pathGoalX !== resident.targetX || resident.pathGoalZ !== resident.targetZ) {
      resident.path = this.landscape.findPath(resident.x, resident.z, resident.targetX, resident.targetZ);
      resident.pathIndex = 0;
      resident.pathVersion = this.terrainVersion;
      resident.pathGoalX = resident.targetX;
      resident.pathGoalZ = resident.targetZ;
    }
    if (!resident.path.length) {
      resident.action = 'idle';
      resident.target = null;
      return;
    }
    while (resident.pathIndex < resident.path.length - 1) {
      const waypoint = resident.path[resident.pathIndex];
      if (Math.hypot(waypoint.x - resident.x, waypoint.z - resident.z) >= 0.15) break;
      resident.pathIndex += 1;
    }
    const waypoint = resident.path[resident.pathIndex];
    const dx = waypoint.x - resident.x;
    const dz = waypoint.z - resident.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.0001) {
      const travel = Math.min(distance, dt * 0.48);
      const nx = dx / distance;
      const nz = dz / distance;
      resident.x += nx * travel;
      resident.z += nz * travel;
      resident.direction = Math.atan2(nx, nz);
    }
  }

  resetWorld() {
    const preset = WORLD_PRESETS[this.presetId] ?? WORLD_PRESETS.balanced;
    this.clearWorldEvents();
    this.resourceShortages = { food: false, water: false };
    this.simSeconds = 0;
    this.history = [];
    this.updateSeasonAndWeather();
    this.regionSim.reset(this.settings, {
      season: SEASONS[this.seasonIndex], seasons: SEASONS, seasonIndex: this.seasonIndex, weather: this.weather
    });
    this.speedIndex = 0;
    this.speed = 1;
    this.running = true;
    this.residents.length = 0;
    this.nextResidentId = 1;
    this.closeResidentProfile();
    for (const home of this.homes) home.members.length = 0;
    this.landscape.reset();
    for (const [x, z, radius] of preset.forestBrushes) this.landscape.applyBrush('forest', x, z, radius);
    for (const [x, z, radius] of preset.waterBrushes) this.landscape.applyBrush('terrain-water', x, z, radius);
    this.terrainVersion += 1;
    this.syncLandscapeOccupants();
    for (const kind of ['food', 'water']) {
      for (const source of this.sources[kind]) {
        source.active = false;
        source.group.visible = false;
      }
    }
    for (const [x, z, stock] of preset.food) this.addSource('food', x, z, stock);
    for (const [x, z, stock] of preset.water) this.addSource('water', x, z, stock);
    this.syncResourceShortages();
    this.relocateBirds();

    const count = this.settings.population;
    for (let i = 0; i < count; i += 1) {
      const angle = i * 2.399963 + 0.4;
      const radius = 0.55 + Math.sqrt((i + 0.5) / count) * 3.35;
      this.spawnResident(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    this.recordHistory(1);
    this.previousPopulation = this.residents.length;
    this.populationTrend = 'Stable';
    this.statusMessage = `World reset with ${count} residents.`;
    this.updateControls();
    this.updateInstanceMeshes();
    this.refreshHUD();
  }

  startSelectedPreset() {
    const id = this.presetSelect.value;
    const preset = WORLD_PRESETS[id];
    if (!preset) return;
    this.presetId = id;
    this.worldName = preset.name;
    this.settings = { ...preset.settings };
    this.syncClimateSettingsControls();
    this.resetWorld();
    this.closeWorldPanel();
    this.statusMessage = `Started ${preset.name}.`;
    this.refreshHUD();
  }

  syncClimateSettingsControls() {
    this.populationSlider.input.value = String(this.settings.population);
    this.populationSlider.output.textContent = `${this.settings.population} residents`;
    this.rainfallSlider.input.value = String(this.settings.rainfall);
    this.rainfallSlider.output.textContent = `${this.settings.rainfall}%`;
    this.fertilitySlider.input.value = String(this.settings.fertility);
    this.fertilitySlider.output.textContent = `${this.settings.fertility}%`;
    this.temperatureSlider.input.value = String(this.settings.temperature);
    this.temperatureSlider.output.textContent = `${this.settings.temperature}°C`;
  }

  readSavedWorlds() {
    try {
      const raw = window.localStorage.getItem(WORLD_SAVE_KEY);
      const worlds = raw ? JSON.parse(raw) : [];
      return Array.isArray(worlds)
        ? worlds.filter((world) => world && typeof world.id === 'string' && typeof world.name === 'string')
        : [];
    } catch {
      return [];
    }
  }

  refreshSavedWorlds(selectedId = this.savedWorldSelect?.value) {
    if (!this.savedWorldSelect) return;
    this.savedWorlds = this.readSavedWorlds().sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    this.savedWorldSelect.replaceChildren();
    if (!this.savedWorlds.length) {
      const empty = document.createElement('option');
      empty.value = '';
      empty.textContent = 'No saved worlds yet';
      this.savedWorldSelect.appendChild(empty);
    } else {
      for (const world of this.savedWorlds) {
        const option = document.createElement('option');
        option.value = world.id;
        const day = Number.isFinite(world.simSeconds) ? Math.floor(world.simSeconds / DAY_SECONDS) + 1 : 1;
        const residents = Array.isArray(world.residents) ? world.residents.length : 0;
        option.textContent = `${world.name} — Day ${day}, ${residents} residents`;
        this.savedWorldSelect.appendChild(option);
      }
    }
    this.savedWorldSelect.disabled = !this.savedWorlds.length;
    if (this.savedWorlds.some((world) => world.id === selectedId)) this.savedWorldSelect.value = selectedId;
    this.updateSavedWorldControls();
  }

  updateSavedWorldControls() {
    if (!this.saveWorldButton) return;
    this.saveWorldButton.disabled = !this.worldNameInput.value.trim();
    const hasSelection = Boolean(this.savedWorldSelect.value);
    this.loadWorldButton.disabled = !hasSelection;
    this.deleteWorldButton.disabled = !hasSelection;
  }

  openWorldPanel(focus = 'name') {
    if (this.historyPanel?.style.display === 'block') this.closeHistoryPanel();
    if (this.regionsPanel?.style.display === 'block') this.closeRegionsPanel();
    const wasClosed = this.worldPanel.style.display === 'none';
    this.refreshSavedWorlds();
    this.presetSelect.value = this.presetId;
    if (wasClosed) this.worldNameInput.value = this.worldName;
    this.worldPanel.style.display = 'block';
    this.worldLibraryStatus.textContent = 'Save this world, load a saved one, or start from a preset.';
    if (focus === 'world' && !this.savedWorldSelect.disabled) this.savedWorldSelect.focus();
    else this.worldNameInput.focus();
  }

  closeWorldPanel() {
    if (this.worldPanel) this.worldPanel.style.display = 'none';
    this.worldsButton?.focus();
  }

  setWorldLibraryStatus(message) {
    this.worldLibraryStatus.textContent = message;
    this.statusMessage = message;
    this.refreshHUD();
  }

  serializeResidentTarget(resident, activeSources) {
    for (const kind of ['food', 'water']) {
      const index = activeSources[kind].indexOf(resident.target);
      if (index >= 0) return { type: 'source', kind, index };
    }
    const homeIndex = this.homes.indexOf(resident.target);
    if (homeIndex >= 0) return { type: 'home', index: homeIndex };
    if (resident.action === 'farm' || resident.action === 'gather') return { type: 'job' };
    return null;
  }

  serializeWorld(name) {
    const activeSources = {
      food: this.sources.food.filter((source) => source.active),
      water: this.sources.water.filter((source) => source.active)
    };
    return {
      version: WORLD_SAVE_VERSION,
      name,
      presetId: this.presetId,
      settings: { ...this.settings },
      simSeconds: this.simSeconds,
      history: this.history.map((sample) => ({ ...sample })),
      running: this.running,
      speed: this.speed,
      mode: this.mode,
      populationTrend: this.populationTrend,
      previousPopulation: this.previousPopulation,
      nextResidentId: this.nextResidentId,
      camera: {
        yaw: this.cameraYaw, pitch: this.cameraPitch, distance: this.cameraDistance,
        targetX: this.cameraTarget.x, targetY: this.cameraTarget.y, targetZ: this.cameraTarget.z
      },
      landscape: {
        heights: Array.from(this.landscape.heights),
        types: Array.from(this.landscape.types)
      },
      sources: Object.fromEntries(['food', 'water'].map((kind) => [kind, activeSources[kind].map((source) => ({
        x: source.x, z: source.z, stock: source.stock, maxStock: source.maxStock
      }))])),
      residents: this.residents.map((resident) => ({
        id: resident.id, age: resident.age, x: resident.x, z: resident.z,
        hunger: resident.hunger, thirst: resident.thirst, shelter: resident.shelter, health: resident.health,
        action: resident.action, target: this.serializeResidentTarget(resident, activeSources),
        targetX: resident.targetX, targetZ: resident.targetZ, timer: resident.timer,
        direction: resident.direction, phase: resident.phase,
        needsHistory: (resident.needsHistory ?? []).map((sample) => ({
          hunger: sample.hunger, thirst: sample.thirst, shelter: sample.shelter
        }))
      }))
    };
  }

  saveCurrentWorld() {
    const name = this.worldNameInput.value.trim().slice(0, 40);
    if (!name) {
      this.setWorldLibraryStatus('Enter a name before saving.');
      this.worldNameInput.focus();
      return;
    }
    const worlds = this.readSavedWorlds();
    const existingIndex = worlds.findIndex((world) => world.name.toLowerCase() === name.toLowerCase());
    const existing = existingIndex >= 0 ? worlds[existingIndex] : null;
    const now = Date.now();
    const world = {
      ...this.serializeWorld(name),
      id: existing?.id ?? `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    if (existingIndex >= 0) worlds[existingIndex] = world;
    else worlds.push(world);
    try {
      window.localStorage.setItem(WORLD_SAVE_KEY, JSON.stringify(worlds));
    } catch {
      this.setWorldLibraryStatus('Could not save on this device. Free some storage and try again.');
      return;
    }
    this.worldName = name;
    this.refreshSavedWorlds(world.id);
    this.setWorldLibraryStatus(`Saved “${name}”.`);
  }

  deleteSelectedWorld() {
    const id = this.savedWorldSelect.value;
    if (!id) return;
    const worlds = this.readSavedWorlds();
    const selected = worlds.find((world) => world.id === id);
    if (!selected) {
      this.refreshSavedWorlds();
      return;
    }
    const remaining = worlds.filter((world) => world.id !== id);
    try {
      if (remaining.length) window.localStorage.setItem(WORLD_SAVE_KEY, JSON.stringify(remaining));
      else window.localStorage.removeItem(WORLD_SAVE_KEY);
    } catch {
      this.setWorldLibraryStatus('Could not delete that save from this device.');
      return;
    }
    this.refreshSavedWorlds();
    this.setWorldLibraryStatus(`Deleted “${selected.name}”.`);
  }

  isValidWorldSave(world) {
    if (!world || world.version !== WORLD_SAVE_VERSION || !world.settings || !world.landscape) return false;
    if (!Number.isFinite(world.simSeconds) || world.simSeconds < 0) return false;
    if (!Array.isArray(world.landscape.heights) || world.landscape.heights.length !== this.landscape.heights.length) return false;
    if (!Array.isArray(world.landscape.types) || world.landscape.types.length !== this.landscape.types.length) return false;
    if (!world.landscape.heights.every(Number.isFinite)) return false;
    if (!world.landscape.types.every((type) => Number.isInteger(type) && type >= 0 && type <= 2)) return false;
    if (!world.sources || !Array.isArray(world.sources.food) || !Array.isArray(world.sources.water)) return false;
    if (world.sources.food.length > this.maxSourceSlots || world.sources.water.length > this.maxSourceSlots) return false;
    if (!Array.isArray(world.residents) || world.residents.length > this.maxResidents) return false;
    const settings = world.settings;
    if (![settings.population, settings.rainfall, settings.fertility, settings.temperature].every(Number.isFinite)) return false;
    const sourceIsValid = (source) => source && [source.x, source.z, source.stock, source.maxStock].every(Number.isFinite)
      && source.stock >= 0 && source.maxStock > 0;
    if (![...world.sources.food, ...world.sources.water].every(sourceIsValid)) return false;
    const residentFields = ['id', 'age', 'x', 'z', 'hunger', 'thirst', 'shelter', 'health', 'targetX', 'targetZ', 'timer', 'direction', 'phase'];
    const needFields = ['hunger', 'thirst', 'shelter'];
    // A save from before the needs chart existed has no history, which is fine.
    const historyIsValid = (history) => history === undefined || (Array.isArray(history)
      && history.length <= NEEDS_SAMPLE_LIMIT
      && history.every((sample) => sample && needFields.every((field) => Number.isFinite(sample[field]))));
    return world.residents.every((resident) => resident && residentFields.every((field) => Number.isFinite(resident[field]))
      && historyIsValid(resident.needsHistory));
  }

  loadSelectedWorld() {
    const world = this.readSavedWorlds().find((item) => item.id === this.savedWorldSelect.value);
    if (!world) {
      this.setWorldLibraryStatus('Choose a saved world to load.');
      return;
    }
    if (!this.applyWorldSave(world)) {
      this.setWorldLibraryStatus('This save is incomplete or no longer supported.');
      return;
    }
    this.setWorldLibraryStatus(`Loaded “${world.name}”.`);
  }

  applyWorldSave(world) {
    if (!this.isValidWorldSave(world)) return false;
    const clamp = (value, min, max) => THREE.MathUtils.clamp(value, min, max);
    this.clearWorldEvents();
    this.resourceShortages = { food: false, water: false };
    this.closeResidentProfile();
    this.settings = {
      population: clamp(Math.round(world.settings.population / 2) * 2, 4, 30),
      rainfall: clamp(world.settings.rainfall, 0, 100),
      fertility: clamp(world.settings.fertility, 0, 100),
      temperature: clamp(world.settings.temperature, 5, 32)
    };
    this.presetId = WORLD_PRESETS[world.presetId] ? world.presetId : 'balanced';
    this.worldName = world.name;
    this.simSeconds = world.simSeconds;
    this.running = Boolean(world.running);
    this.speed = this.speedOptions.includes(world.speed) ? world.speed : 1;
    this.speedIndex = this.speedOptions.indexOf(this.speed);
    this.mode = world.mode === 'edit' ? 'edit' : 'observer';
    this.populationTrend = typeof world.populationTrend === 'string' ? world.populationTrend : 'Stable';
    this.previousPopulation = Number.isFinite(world.previousPopulation) ? world.previousPopulation : world.residents.length;
    this.nextResidentId = 1;
    this.residents.length = 0;
    for (const home of this.homes) home.members.length = 0;
    for (const kind of ['food', 'water']) {
      for (const source of this.sources[kind]) {
        source.active = false;
        source.group.visible = false;
      }
    }
    this.landscape.heights.set(world.landscape.heights);
    this.landscape.types.set(world.landscape.types);
    this.landscape.updateTerrainBuffers(true);
    this.landscape.updateForest();
    this.terrainVersion += 1;
    this.syncLandscapeOccupants();
    this.updateSeasonAndWeather();
    this.regionSim.reset(this.settings, {
      season: SEASONS[this.seasonIndex], seasons: SEASONS, seasonIndex: this.seasonIndex, weather: this.weather
    });
    const restoredSources = { food: [], water: [] };
    for (const kind of ['food', 'water']) {
      for (const savedSource of world.sources[kind]) {
        const source = this.addSource(kind, savedSource.x, savedSource.z, clamp(savedSource.stock, 0, savedSource.maxStock));
        if (source) {
          source.maxStock = savedSource.maxStock;
          this.updateSourceVisual(source);
          restoredSources[kind].push(source);
        }
      }
    }
    this.syncResourceShortages();
    this.relocateBirds();
    for (const savedResident of world.residents) {
      const safeX = clamp(savedResident.x, -ISLAND_RADIUS, ISLAND_RADIUS);
      const safeZ = clamp(savedResident.z, -ISLAND_RADIUS, ISLAND_RADIUS);
      if (!this.spawnResident(safeX, safeZ, true)) continue;
      const resident = this.residents[this.residents.length - 1];
      resident.id = Math.max(1, Math.floor(savedResident.id));
      resident.age = Math.max(0, Math.floor(savedResident.age));
      resident.hunger = clamp(savedResident.hunger, 0, 100);
      resident.thirst = clamp(savedResident.thirst, 0, 100);
      resident.shelter = clamp(savedResident.shelter, 0, 100);
      resident.health = clamp(savedResident.health, 0, 100);
      resident.targetX = clamp(savedResident.targetX, -ISLAND_RADIUS, ISLAND_RADIUS);
      resident.targetZ = clamp(savedResident.targetZ, -ISLAND_RADIUS, ISLAND_RADIUS);
      resident.timer = Math.max(0, savedResident.timer);
      resident.direction = savedResident.direction;
      resident.phase = savedResident.phase;
      resident.needsHistory = Array.isArray(savedResident.needsHistory)
        ? savedResident.needsHistory.map((sample) => ({
          hunger: sample.hunger, thirst: sample.thirst, shelter: sample.shelter
        }))
        : [];
      resident.savedAction = savedResident.action;
      resident.savedTarget = savedResident.target;
      resident.path = [];
      resident.pathIndex = 0;
      resident.pathVersion = -1;
      resident.pathGoalX = NaN;
      resident.pathGoalZ = NaN;
    }
    this.assignAllJobs();
    for (const resident of this.residents) {
      resident.action = RESIDENT_ACTIONS.has(resident.savedAction) ? resident.savedAction : 'idle';
      const target = resident.savedTarget;
      if (target?.type === 'source' && restoredSources[target.kind]?.[target.index]?.active) {
        resident.target = restoredSources[target.kind][target.index];
      } else if (target?.type === 'home' && this.homes[target.index]?.available) {
        resident.target = this.homes[target.index];
      } else if (target?.type === 'job' && (resident.action === 'farm' || resident.action === 'gather')) {
        resident.target = resident.jobTarget;
      } else {
        resident.target = null;
      }
      if ((resident.action === 'food' || resident.action === 'water') && !resident.target) resident.action = 'idle';
      if (resident.action === 'shelter' && !resident.target) resident.action = 'idle';
      if ((resident.action === 'farm' || resident.action === 'gather') && !resident.jobTarget) resident.action = 'idle';
      delete resident.savedAction;
      delete resident.savedTarget;
    }
    this.nextResidentId = Math.max(
      Number.isFinite(world.nextResidentId) ? Math.floor(world.nextResidentId) : 1,
      ...this.residents.map((resident) => resident.id + 1),
      1
    );
    this.cameraYaw = Number.isFinite(world.camera?.yaw) ? world.camera.yaw : this.cameraYaw;
    this.cameraPitch = clamp(
      Number.isFinite(world.camera?.pitch) ? world.camera.pitch : this.cameraPitch,
      CAMERA_PITCH_MIN, CAMERA_PITCH_MAX
    );
    this.cameraDistance = clamp(
      Number.isFinite(world.camera?.distance) ? world.camera.distance : this.cameraDistance,
      this.zoomMin, this.zoomMax
    );
    this.cameraGoal.yaw = this.cameraYaw;
    this.cameraGoal.pitch = this.cameraPitch;
    this.cameraGoal.distance = this.cameraDistance;
    this.focusedRegion = null;
    this.cameraTarget.set(0, 0, 0);
    this.syncClimateSettingsControls();
    this.presetSelect.value = this.presetId;
    this.updateCamera();
    this.updateInstanceMeshes();
    const currentDay = Math.floor(this.simSeconds / DAY_SECONDS) + 1;
    const savedHistory = Array.isArray(world.history)
      ? world.history.filter((sample) => sample && Number.isInteger(sample.day) && sample.day > 0 && sample.day <= currentDay
        && [sample.population, sample.food, sample.water].every(Number.isFinite))
      : [];
    this.history = savedHistory
      .sort((a, b) => a.day - b.day)
      .slice(-30)
      .map((sample) => ({
        day: sample.day,
        population: Math.max(0, Math.round(sample.population)),
        food: Math.max(0, Math.round(sample.food)),
        water: Math.max(0, Math.round(sample.water))
      }));
    if (!this.history.length || this.history[this.history.length - 1].day !== currentDay) {
      this.recordHistory(currentDay);
    }
    this.statusMessage = `Loaded “${world.name}”.`;
    this.updateControls();
    return true;
  }

  // A resident's position is in the settlement's own space, which sits scaled and
  // turned on the globe, so screen positions come from the anchor's transform.
  residentWorldPosition(resident, target) {
    // Chest height of the person-sized figure, which is where a tap aims.
    target.set(resident.x, this.landscape.heightAt(resident.x, resident.z) + 0.2, resident.z);
    return this.settlementAnchor.localToWorld(target);
  }

  pickResidentAtPointer(clientX, clientY) {
    const canvas = this.game.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !this.residents.length) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.game.camera);
    this.settlementAnchor.updateWorldMatrix(true, false);
    const hits = this.raycaster.intersectObjects([this.peopleHead, this.peopleBody], false);
    const hitIndex = hits[0]?.instanceId;
    if (hitIndex !== undefined && hitIndex < this.residents.length) return this.residents[hitIndex] ?? null;

    let nearest = null;
    let nearestDistance = 28 * 28;
    for (const resident of this.residents) {
      this.residentWorldPosition(resident, this.pickScreen);
      this.pickScreen.project(this.game.camera);
      if (this.pickScreen.z < -1 || this.pickScreen.z > 1) continue;
      const screenX = rect.left + (this.pickScreen.x + 1) * rect.width * 0.5;
      const screenY = rect.top + (1 - this.pickScreen.y) * rect.height * 0.5;
      const dx = clientX - screenX;
      const dy = clientY - screenY;
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistance) {
        nearest = resident;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  // Draws the open resident's needs over the last simulated day: a fixed 0–100
  // scale with gridlines, and one line per need. A newborn has no samples yet, so
  // the chart shows its empty note until the first ones are recorded.
  drawNeedsChart(history) {
    const canvas = this.profileChartCanvas;
    const empty = history.length === 0;
    this.profileChartEmpty.style.display = empty ? 'block' : 'none';
    canvas.style.display = empty ? 'none' : 'block';
    this.profileChartLegend.style.display = empty ? 'none' : 'flex';
    if (empty) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight));
    if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
    }
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const pad = { left: 24, right: 6, top: 8, bottom: 8 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const yFor = (value) => pad.top + plotHeight * (1 - clamp(value, 0, 100) / 100);

    context.font = '600 9px system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.textAlign = 'right';
    context.fillStyle = 'rgba(243, 247, 232, 0.7)';
    context.strokeStyle = 'rgba(233, 245, 224, 0.16)';
    context.lineWidth = 1;
    for (const level of [0, 50, 100]) {
      const y = Math.round(yFor(level)) + 0.5;
      context.beginPath();
      context.moveTo(pad.left, y);
      context.lineTo(width - pad.right, y);
      context.stroke();
      context.fillText(String(level), pad.left - 4, y);
    }

    // The window spans exactly one simulated day, so the newest sample sits at the
    // right edge once a full day has been recorded and fills in from the left before.
    const span = NEEDS_SAMPLE_LIMIT - 1;
    const xFor = (index) => pad.left + plotWidth * (index + (NEEDS_SAMPLE_LIMIT - history.length)) / span;
    context.lineWidth = 2;
    context.lineJoin = 'round';
    for (const need of NEED_CHART_SERIES) {
      context.strokeStyle = need.css;
      context.beginPath();
      history.forEach((sample, index) => {
        const x = xFor(index);
        const y = yFor(sample[need.stat]);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }
  }

  openResidentProfile(resident) {
    if (!resident || !this.residents.includes(resident)) return;
    if (this.historyPanel?.style.display === 'block') this.closeHistoryPanel();
    if (this.regionsPanel?.style.display === 'block') this.closeRegionsPanel();
    this.profileResident = resident;
    this.profilePanel.style.display = 'block';
    this.updateResidentProfile();
  }

  closeResidentProfile() {
    this.profileResident = null;
    this.profileHouseholdKey = null;
    if (this.profilePanel) this.profilePanel.style.display = 'none';
  }

  // The residents sharing a resident's household, in the order the household
  // keeps them, counting only those still alive.
  householdMembers(resident) {
    if (!resident.home) return [resident];
    return resident.home.members.filter((member) => this.residents.includes(member));
  }

  // Moves the profile to the next or previous member of the same household. The
  // profile follows the resident, so their needs and activity stay live.
  cycleHouseholdMember(direction) {
    const resident = this.profileResident;
    if (!resident) {
      this.statusMessage = 'Tap a resident to see their household.';
      this.refreshHUD();
      return;
    }
    const members = this.householdMembers(resident);
    if (members.length < 2) {
      this.statusMessage = `Resident ${resident.id} has no other household members.`;
      this.refreshHUD();
      return;
    }
    const index = members.indexOf(resident);
    const next = members[(index + direction + members.length) % members.length];
    this.openResidentProfile(next);
    this.statusMessage = `${resident.home.label}: showing resident ${next.id}.`;
    this.refreshHUD();
  }

  // Lists the other members of the open resident's household as buttons. It is
  // rebuilt only when the household changes, so a press on a button is not lost
  // to the profile's periodic refresh.
  renderHouseholdTies(resident, members) {
    this.profileHousehold.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'world-profile-household-title';
    heading.textContent = `HOUSEHOLD TIES · ${members.length} living`;
    this.profileHousehold.appendChild(heading);
    const others = members.filter((member) => member !== resident);
    if (!others.length) {
      const alone = document.createElement('p');
      alone.className = 'world-profile-household-empty';
      alone.textContent = 'No other residents share this household.';
      this.profileHousehold.appendChild(alone);
      return;
    }
    const list = document.createElement('div');
    list.className = 'world-profile-household-list';
    for (const member of others) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'world-profile-member';
      button.textContent = `Resident ${member.id}`;
      button.setAttribute('aria-label', `Open profile for resident ${member.id}, same household`);
      button.addEventListener('click', () => this.openResidentProfile(member));
      list.appendChild(button);
    }
    this.profileHousehold.appendChild(list);
  }

  inspectNextResident() {
    if (!this.residents.length) {
      this.closeResidentProfile();
      this.statusMessage = 'There are no residents to inspect.';
      this.refreshHUD();
      return;
    }
    const currentIndex = this.residents.indexOf(this.profileResident);
    this.openResidentProfile(this.residents[(currentIndex + 1) % this.residents.length]);
  }

  updateResidentProfile() {
    const resident = this.profileResident;
    if (!resident || !this.profilePanel) return;
    let activity = {
      idle: 'Choosing an activity', food: 'Seeking food', water: 'Seeking water',
      shelter: 'Going home', rest: 'Resting', wander: 'Wandering',
      farm: 'Farming', gather: 'Gathering'
    }[resident.action] ?? 'Living on the island';
    if ((resident.action === 'farm' || resident.action === 'gather')
      && Math.hypot(resident.jobX - resident.x, resident.jobZ - resident.z) > 0.45) {
      activity = resident.action === 'farm' ? 'Heading to the farm' : 'Heading to gather';
    }
    this.profileTitle.textContent = `Resident ${resident.id}`;
    this.profileContent.textContent = `AGE  ${resident.age}\nHOUSEHOLD  ${resident.home?.label ?? 'No household'}\nROLE  ${resident.job === 'gatherer' ? 'Gatherer' : 'Farmer'}\nNEEDS  Food ${Math.max(0, 100 - Math.round(resident.hunger))}% · Water ${Math.max(0, 100 - Math.round(resident.thirst))}% · Shelter ${Math.max(0, 100 - Math.round(resident.shelter))}%\nHEALTH  ${Math.round(resident.health)}%\nACTIVITY  ${activity}`;
    this.drawNeedsChart(resident.needsHistory ?? []);
    const members = this.householdMembers(resident);
    const householdKey = `${resident.id}:${members.map((member) => member.id).join(',')}`;
    if (householdKey !== this.profileHouseholdKey) {
      this.profileHouseholdKey = householdKey;
      this.renderHouseholdTies(resident, members);
    }
  }

  updateControls() {
    const editing = this.mode === 'edit';
    this.modeButton.style.backgroundImage = editing ? 'var(--icon-pencil)' : 'var(--icon-eye)';
    this.modeButton.setAttribute('aria-label', editing ? 'Switch to Observer mode' : 'Switch to Edit mode');
    this.pauseButton.style.backgroundImage = this.running ? 'var(--icon-pause)' : 'var(--icon-play)';
    this.pauseButton.setAttribute('aria-label', this.running ? 'Pause simulation' : 'Resume simulation');
    this.speedButton.setAttribute('aria-label', `Simulation speed ${this.speed} times`);
    this.modeReadout.textContent = editing
      ? 'EDIT MODE · GLOBAL MANAGEMENT'
      : this.settlementVisible && this.selectedRegion
        ? `LOCAL SETTLEMENT · ${this.selectedRegion.name.toUpperCase()}`
        : this.focusedRegion
          ? `REGION VIEW · ${this.focusedRegion.name.toUpperCase()}`
          : `PLANET VIEW · ${this.regionSim.regions.length} REGIONS`;
    this.helpReadout.textContent = this.settlementVisible
      ? (TOUCH ? 'Tap a resident for their needs · pinch in to look closer · pinch out to return to orbit' : 'Click a resident for their needs and activity · F cycles residents · [ ] moves through their household · G follows the open resident · scroll in to look closer and out to return to the orbit view · U marks urgent needs')
      : editing
        ? (TOUCH ? 'Sliders set the world climate · pinch or + / − to zoom · drag to orbit' : 'Click a marker or press 1–8 to zoom into a region · V visits a random populated region · drag or WASD / arrows to orbit · wheel or + / − zoom · climate sliders adjust global settings.')
        : (TOUCH ? 'Tap a marker to zoom in · pinch to zoom · − returns to orbit' : 'Click a marker or press 1–8 to zoom in · V visits a random populated region · drag or WASD / arrows to orbit · wheel or + / − zoom · − returns to orbit');
    this.toolReadout.style.display = editing ? 'block' : 'none';
    this.settingsTitle.style.display = editing ? 'block' : 'none';
    for (const slider of [this.populationSlider, this.rainfallSlider, this.fertilitySlider, this.temperatureSlider]) {
      slider.element.style.display = editing ? 'flex' : 'none';
    }
    for (const [tool, button] of Object.entries(this.toolButtons)) {
      button.style.display = editing ? 'block' : 'none';
      button.classList.toggle('world-tool-active', editing && tool === this.selectedTool);
    }
    this.needsButton.style.display = this.settlementVisible ? 'block' : 'none';
    this.needsButton.classList.toggle('world-tool-active', Boolean(this.settlementVisible && this.urgentNeedsVisible));
    this.needsButton.setAttribute(
      'aria-label', this.urgentNeedsVisible ? 'Hide urgent need markers' : 'Show urgent need markers'
    );
    this.followButton.style.display = this.settlementVisible ? 'block' : 'none';
    this.followButton.classList.toggle('world-tool-active', Boolean(this.followResident));
    this.followButton.setAttribute(
      'aria-label', this.followResident ? 'Stop following the resident' : 'Follow the open resident'
    );
    this.updateBrushPreview();
    this.renderWorldEvents();
    this.refreshHUD();
  }

  toggleMode() {
    this.setMode(this.mode === 'observer' ? 'edit' : 'observer');
  }

  setMode(mode) {
    this.mode = mode;
    this.statusMessage = mode === 'edit'
      ? 'Choose a source or terrain tool, then edit the island.'
      : 'Observer mode: the world runs without your edits.';
    this.updateControls();
  }

  setTool(tool) {
    if (this.mode !== 'edit') return;
    this.selectedTool = tool;
    const messages = {
      food: 'Tap the island to place a food grove.',
      water: 'Tap dry land to place a freshwater pool.',
      erase: 'Tap near a source to remove it.',
      raise: 'Drag to raise land; Enter stamps at screen center.',
      lower: 'Drag to lower land; Enter stamps at screen center.',
      grass: 'Drag to paint grass; Enter stamps at screen center.',
      forest: 'Drag to paint forest; Enter stamps at screen center.',
      'terrain-water': 'Drag to paint water; Enter stamps at screen center.'
    };
    this.statusMessage = messages[tool] ?? 'Choose a tool and edit the island.';
    this.updateControls();
  }

  toggleRunning() {
    this.running = !this.running;
    this.statusMessage = this.running ? 'The simulation is running.' : 'The simulation is paused.';
    this.updateControls();
  }

  cycleSpeed() {
    this.speedIndex = (this.speedIndex + 1) % this.speedOptions.length;
    this.speed = this.speedOptions[this.speedIndex];
    this.statusMessage = `Simulation speed: ${this.speed}×.`;
    this.updateControls();
  }

  beginPinch() {
    this.stopFollowing();
    const [first, second] = [...this.pointers.values()];
    this.pinchDistance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
    this.pinchCameraDistance = this.cameraGoal.distance;
    this.pinching = true;
    this.pointerId = null;
    this.pointerRegion = null;
    this.pointerResident = null;
  }

  updatePinch() {
    if (this.pointers.size < 2 || this.pinchDistance <= 0) return;
    const [first, second] = [...this.pointers.values()];
    const spread = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
    this.cameraGoal.distance = THREE.MathUtils.clamp(
      this.pinchCameraDistance * (this.pinchDistance / spread), this.zoomMin, this.zoomMax
    );
  }

  endPinch() {
    this.pinching = false;
    this.pinchDistance = 0;
    if (this.focusedRegion && this.cameraGoal.distance >= this.orbitDistance - 0.01) {
      this.cameraGoal.distance = this.orbitDistance;
      this.statusMessage = 'Back to the orbit view.';
      this.releaseFocus();
    }
  }

  // Dragging orbits by hand. A focused region is released, so the camera belongs
  // to the player again, while the region stays selected in the readout.
  orbitCamera(yawDelta, pitchDelta) {
    this.stopFollowing();
    this.cameraYaw += yawDelta;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + pitchDelta, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
    this.cameraGoal.yaw = this.cameraYaw;
    this.cameraGoal.pitch = this.cameraPitch;
    this.releaseFocus();
    this.updateCamera();
  }

  // Following locks the camera's target onto the open profile's resident, so the
  // camera moves with them as they walk. The simulation is not touched.
  toggleFollowResident() {
    if (this.followResident) {
      this.stopFollowing();
      this.statusMessage = 'Camera follow off.';
    } else if (this.profileResident && this.settlementVisible && this.residents.includes(this.profileResident)) {
      this.followResident = this.profileResident;
      this.statusMessage = `Following resident ${this.followResident.id}. Drag, scroll or pinch to stop.`;
    } else {
      this.statusMessage = 'Open a resident in the close view to follow them.';
    }
    this.updateControls();
  }

  stopFollowing() {
    if (!this.followResident) return;
    this.followResident = null;
    this.updateControls();
  }

  // The camera's target sits at the followed resident, so the view moves with them.
  // Once the follow ends the target stays where it was, so the camera is left
  // where it is; back in orbit it glides home to the planet's centre.
  updateCameraTarget(dt) {
    if (this.followResident && (!this.residents.includes(this.followResident) || !this.settlementVisible)) {
      this.stopFollowing();
    }
    if (this.followResident) {
      this.planetView.group.updateMatrixWorld(true);
      this.residentWorldPosition(this.followResident, this.followTargetWorld);
      this.cameraTarget.copy(this.followTargetWorld);
    } else if (!this.settlementVisible && this.cameraTarget.lengthSq() > 1e-6) {
      this.cameraTarget.multiplyScalar(Math.exp(-dt * 4.5));
      if (this.cameraTarget.lengthSq() < 1e-6) this.cameraTarget.set(0, 0, 0);
    } else {
      return;
    }
    this.updateCamera();
  }

  releaseFocus() {
    if (!this.focusedRegion) return;
    this.focusedRegion = null;
    this.updateControls();
  }

  // Zooming into a region brings it round to face the camera and closes in on it.
  focusRegion(region) {
    if (!region) return;
    this.selectRegion(region, false);
    this.stopFollowing();
    this.focusedRegion = region;
    this.cameraGoal.distance = this.focusDistance;
    this.aimAtRegion(region);
    this.statusMessage = `${region.name}: ${region.population} residents — zoom out or drag to return to orbit.`;
    this.updateControls();
  }

  // Visit a region at random: the selection and the camera move, and nothing else
  // changes, so the simulation and its regions carry on exactly as they were.
  visitRandomRegion() {
    const populated = this.regionSim.regions.filter((region) => region.population > 0);
    if (!populated.length) {
      this.statusMessage = 'No region has residents to visit.';
      this.refreshHUD();
      return;
    }
    const elsewhere = populated.filter((region) => region !== this.selectedRegion);
    const pool = elsewhere.length ? elsewhere : populated;
    const region = pool[Math.floor(Math.random() * pool.length)];
    this.focusRegion(region);
    this.statusMessage = `Visiting ${region.name} · ${region.population} residents · zoom out or drag to return to orbit.`;
    this.refreshHUD();
  }

  aimAtRegion(region) {
    this.planetView.regionDirection(region.id, this.focusDirection);
    if (this.focusDirection.lengthSq() < 1e-6) return;
    this.cameraGoal.pitch = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(this.focusDirection.y, -1, 1)), CAMERA_PITCH_MIN, CAMERA_PITCH_MAX
    );
    this.cameraGoal.yaw = Math.atan2(this.focusDirection.x, this.focusDirection.z);
  }

  // The camera eases toward its goal, so focusing, zooming and resizing all
  // glide instead of snapping.
  updateCameraMotion(dt) {
    if (this.focusedRegion) this.aimAtRegion(this.focusedRegion);
    const smoothing = 1 - Math.exp(-dt * 4.5);
    const yawDelta = Math.atan2(
      Math.sin(this.cameraGoal.yaw - this.cameraYaw),
      Math.cos(this.cameraGoal.yaw - this.cameraYaw)
    );
    const pitchDelta = this.cameraGoal.pitch - this.cameraPitch;
    const distanceDelta = this.cameraGoal.distance - this.cameraDistance;
    if (Math.abs(yawDelta) < 0.0001 && Math.abs(pitchDelta) < 0.0001 && Math.abs(distanceDelta) < 0.002) return;
    this.cameraYaw += yawDelta * smoothing;
    this.cameraPitch += pitchDelta * smoothing;
    this.cameraDistance += distanceDelta * smoothing;
    this.updateCamera();
  }

  adjustZoom(direction) {
    this.zoomBy(direction < 0 ? ZOOM_IN_STEP : ZOOM_OUT_STEP);
  }

  zoomBy(factor) {
    const next = this.cameraGoal.distance * factor;
    if (factor > 1 && this.focusedRegion && next >= this.orbitDistance) {
      // Backing out of a region stops at the orbit framing and lets go of it.
      this.cameraGoal.distance = this.orbitDistance;
      this.statusMessage = 'Back to the orbit view.';
      this.releaseFocus();
      return;
    }
    this.cameraGoal.distance = THREE.MathUtils.clamp(next, this.zoomMin, this.zoomMax);
  }

  pickRegionAtPointer(clientX, clientY) {
    const canvas = this.game.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.planetView.pickRegion(
      this.raycaster, this.pointerNdc, this.game.camera, rect, clientX, clientY
    );
  }

  pointerToWorld(clientX, clientY) {
    const rect = this.game.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.game.camera);
    const terrainHit = this.raycaster.intersectObject(this.landscape.mesh, false)[0];
    if (terrainHit) {
      this.pointerWorld.copy(terrainHit.point);
    } else {
      const planeHit = this.raycaster.ray.intersectPlane(this.groundPlane, this.pointerWorld);
      if (!planeHit) {
        this.pointerWorldValid = false;
        this.updateBrushPreview();
        return false;
      }
      this.pointerWorld.y = this.landscape.heightAt(this.pointerWorld.x, this.pointerWorld.z);
    }
    this.pointerWorldValid = this.landscape.contains(this.pointerWorld.x, this.pointerWorld.z);
    this.updateBrushPreview();
    return this.pointerWorldValid;
  }

  applyToolAtPointer() {
    if (this.mode !== 'edit') return;
    if (!this.pointerWorldValid) {
      this.statusMessage = 'Choose a spot on the island first.';
      this.refreshHUD();
      return;
    }
    if (LAND_TOOLS.has(this.selectedTool)) {
      this.applyLandscapeBrush();
    } else if (this.selectedTool === 'erase') {
      this.removeSourceAt(this.pointerWorld.x, this.pointerWorld.z);
    } else {
      this.placeSource(this.selectedTool, this.pointerWorld.x, this.pointerWorld.z);
    }
  }

  placeSource(kind, x, z) {
    if (x * x + z * z > ISLAND_RADIUS * ISLAND_RADIUS * 0.86) {
      this.statusMessage = 'Choose a spot on the island, away from the shore.';
      this.refreshHUD();
      return;
    }
    if (!this.landscape.isWalkableAt(x, z)) {
      this.statusMessage = 'Sources can only be placed on dry land.';
      this.refreshHUD();
      return;
    }
    for (const kindName of ['food', 'water']) {
      for (const source of this.sources[kindName]) {
        if (!source.active) continue;
        const dx = x - source.x;
        const dz = z - source.z;
        if (dx * dx + dz * dz < 0.85 * 0.85) {
          this.statusMessage = 'Sources need a little room between them.';
          this.refreshHUD();
          return;
        }
      }
    }
    const placed = this.addSource(kind, x, z, 85);
    if (placed) this.assignAllJobs();
    this.statusMessage = placed ? `${kind === 'food' ? 'Food grove' : 'Freshwater pool'} placed.` : 'Source limit reached; remove one first.';
    this.refreshHUD();
  }

  removeSourceAt(x, z) {
    let nearest = null;
    let nearestDistance = 0.95 * 0.95;
    for (const kind of ['food', 'water']) {
      for (const source of this.sources[kind]) {
        if (!source.active) continue;
        const dx = x - source.x;
        const dz = z - source.z;
        const distance = dx * dx + dz * dz;
        if (distance < nearestDistance) {
          nearest = source;
          nearestDistance = distance;
        }
      }
    }
    if (nearest) {
      nearest.active = false;
      nearest.group.visible = false;
      this.statusMessage = `${nearest.kind === 'food' ? 'Food grove' : 'Water pool'} removed.`;
    } else {
      this.statusMessage = 'Tap or click close to a source to remove it.';
    }
    this.assignAllJobs();
    this.refreshHUD();
  }

  findNearestSource(kind, x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const source of this.sources[kind]) {
      if (!source.active || !source.available || source.stock < 1) continue;
      const dx = x - source.x;
      const dz = z - source.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = source;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  findNearestHome(x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const home of this.homes) {
      if (!home.available) continue;
      const dx = x - home.x;
      const dz = z - home.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = home;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  chooseActivity(resident, hour) {
    resident.target = null;
    resident.timer = 0;
    const wantsWater = resident.thirst > 44;
    const wantsFood = resident.hunger > 47;
    let source = null;

    if (wantsWater && (!wantsFood || resident.thirst >= resident.hunger)) source = this.findNearestSource('water', resident.x, resident.z);
    if (source) {
      resident.action = 'water';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }
    if (wantsFood) source = this.findNearestSource('food', resident.x, resident.z);
    if (source) {
      resident.action = 'food';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }
    if (wantsWater) source = this.findNearestSource('water', resident.x, resident.z);
    if (source) {
      resident.action = 'water';
      resident.target = source;
      resident.targetX = source.x;
      resident.targetZ = source.z;
      return;
    }

    const night = hour >= 20 || hour < 6;
    if (resident.shelter > 64 || (night && resident.shelter > 32)) {
      const home = this.findNearestHome(resident.x, resident.z);
      if (home) {
        resident.action = 'shelter';
        resident.target = home;
        resident.targetX = home.x;
        resident.targetZ = home.z;
        return;
      }
    }

    if (!night && resident.jobTarget) {
      resident.action = resident.job === 'gatherer' ? 'gather' : 'farm';
      resident.target = resident.jobTarget;
      resident.targetX = resident.jobX;
      resident.targetZ = resident.jobZ;
      resident.timer = 4 + Math.random() * 2;
      return;
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = 1.2 + Math.random() * 3.2;
    const wanderX = Math.cos(angle) * radius;
    const wanderZ = Math.sin(angle) * radius;
    const destination = this.landscape.nearestWalkable(wanderX, wanderZ);
    resident.action = 'wander';
    resident.targetX = destination?.x ?? wanderX;
    resident.targetZ = destination?.z ?? wanderZ;
    resident.timer = 4 + Math.random() * 7;
  }

  produceFood(resident) {
    const source = this.findFoodStorage(resident.jobX, resident.jobZ);
    if (!source) return false;
    const season = SEASONS[this.seasonIndex];
    const weatherYield = this.weather === 'rain' ? 1.15 : this.weather === 'dry' ? 0.68 : 1;
    const baseYield = resident.job === 'gatherer' ? 7 : 8;
    source.stock = Math.min(source.maxStock, source.stock + baseYield * season.food * weatherYield);
    this.updateSourceVisual(source);
    return true;
  }

  tickResident(resident, dt, hour) {
    const coldStress = Math.max(0, 12 - this.temperature);
    const heatStress = Math.max(0, this.temperature - 28);
    resident.hunger = Math.min(100, resident.hunger + dt * (0.105 + coldStress * 0.0015));
    resident.thirst = Math.min(100, resident.thirst + dt * (0.13 + heatStress * 0.006));
    resident.shelter = Math.min(100, resident.shelter + dt * (0.035 + coldStress * 0.004));
    const critical = Math.max(0, resident.hunger - 76) + Math.max(0, resident.thirst - 76) + Math.max(0, resident.shelter - 88);
    if (critical > 0) resident.health -= dt * (0.012 + critical * 0.0024);
    else if (resident.hunger < 58 && resident.thirst < 58) resident.health = Math.min(100, resident.health + dt * 0.012);
    const temperatureStress = Math.max(0, 6 - this.temperature) + Math.max(0, this.temperature - 38);
    if (temperatureStress > 0) resident.health -= dt * temperatureStress * 0.001;

    if ((resident.action === 'food' || resident.action === 'water') && (!resident.target || !resident.target.active || resident.target.stock < 1)) {
      resident.action = 'idle';
      resident.target = null;
      resident.timer = 0;
    }
    const hasUrgentFood = resident.hunger > 47 && this.findNearestSource('food', resident.x, resident.z);
    const hasUrgentWater = resident.thirst > 44 && this.findNearestSource('water', resident.x, resident.z);
    const wantsShelter = resident.shelter > 64 || ((hour >= 20 || hour < 6) && resident.shelter > 32);
    if ((resident.action === 'farm' || resident.action === 'gather') && (hasUrgentFood || hasUrgentWater || wantsShelter)) {
      resident.action = 'idle';
      resident.target = null;
      resident.timer = 0;
    }
    if ((resident.action === 'farm' || resident.action === 'gather') && !resident.jobTarget) {
      this.assignJob(resident);
      if (!resident.jobTarget) resident.action = 'idle';
    }
    if (resident.action === 'rest') {
      resident.shelter = Math.max(0, resident.shelter - dt * 0.62);
      resident.health = Math.min(100, resident.health + dt * 0.02);
      resident.timer -= dt;
      if (resident.timer <= 0) resident.action = 'idle';
      return;
    }
    if (resident.action === 'idle') this.chooseActivity(resident, hour);
    if (resident.action === 'wander') {
      resident.timer -= dt;
      if (resident.timer <= 0) {
        resident.action = 'idle';
        return;
      }
    }

    const targetDx = resident.targetX - resident.x;
    const targetDz = resident.targetZ - resident.z;
    const targetDistance = Math.hypot(targetDx, targetDz);
    if (targetDistance < 0.36) {
      if (resident.action === 'farm' || resident.action === 'gather') {
        resident.timer -= dt;
        if (resident.timer <= 0) {
          this.produceFood(resident);
          resident.timer = 5 + Math.random() * 2;
        }
        return;
      }
      if (resident.action === 'food' && resident.target?.active && resident.target.available && resident.target.stock >= 1) {
        resident.target.stock = Math.max(0, resident.target.stock - 8);
        resident.hunger = Math.max(0, resident.hunger - 58);
        resident.action = 'idle';
        resident.target = null;
      } else if (resident.action === 'water' && resident.target?.active && resident.target.available && resident.target.stock >= 1) {
        resident.target.stock = Math.max(0, resident.target.stock - 8);
        resident.thirst = Math.max(0, resident.thirst - 62);
        resident.action = 'idle';
        resident.target = null;
      } else if (resident.action === 'shelter' && resident.target?.available) {
        resident.shelter = Math.max(0, resident.shelter - 65);
        resident.health = Math.min(100, resident.health + 5);
        resident.action = 'rest';
        resident.timer = 10;
      } else if (resident.action === 'wander') {
        resident.action = 'idle';
      }
      return;
    }

    if (resident.pathVersion !== this.terrainVersion || resident.pathGoalX !== resident.targetX || resident.pathGoalZ !== resident.targetZ) {
      resident.path = this.landscape.findPath(resident.x, resident.z, resident.targetX, resident.targetZ);
      resident.pathIndex = 0;
      resident.pathVersion = this.terrainVersion;
      resident.pathGoalX = resident.targetX;
      resident.pathGoalZ = resident.targetZ;
    }
    if (!resident.path.length) {
      resident.action = 'idle';
      resident.target = null;
      return;
    }
    while (resident.pathIndex < resident.path.length - 1) {
      const waypoint = resident.path[resident.pathIndex];
      if (Math.hypot(waypoint.x - resident.x, waypoint.z - resident.z) >= 0.15) break;
      resident.pathIndex += 1;
    }
    const waypoint = resident.path[resident.pathIndex];
    const dx = waypoint.x - resident.x;
    const dz = waypoint.z - resident.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.0001) {
      const travel = Math.min(distance, dt * 0.48);
      const nx = dx / distance;
      const nz = dz / distance;
      resident.x += nx * travel;
      resident.z += nz * travel;
      resident.direction = Math.atan2(nx, nz);
    }
  }

  resourceStock(kind) {
    let stock = 0;
    let capacity = 0;
    for (const source of this.sources[kind]) {
      if (!source.active || !source.available) continue;
      stock += source.stock;
      capacity += source.maxStock;
    }
    return { stock, capacity, ratio: capacity ? stock / capacity : 0 };
  }

  syncResourceShortages() {
    for (const kind of ['food', 'water']) {
      const resources = this.resourceStock(kind);
      this.resourceShortages[kind] = resources.capacity === 0 || resources.ratio <= 0.15;
    }
  }

  updateResourceShortages() {
    for (const kind of ['food', 'water']) {
      const resources = this.resourceStock(kind);
      const isShort = resources.capacity === 0 || resources.ratio <= 0.15;
      if (this.resourceShortages[kind]) {
        if (resources.capacity > 0 && resources.ratio >= 0.25) this.resourceShortages[kind] = false;
      } else if (isShort) {
        this.resourceShortages[kind] = true;
        this.addWorldEvent(kind, kind === 'food' ? 'Food stores are running low.' : 'Fresh water is running low.');
      }
    }
  }

  updateResources(dt) {
    const season = SEASONS[this.seasonIndex];
    const foodWeather = this.weather === 'rain' ? 1.15 : this.weather === 'dry' ? 0.72 : 1;
    const waterWeather = this.weather === 'rain' ? 2.3 : this.weather === 'dry' ? 0.12 : 0.58;
    const temperatureFood = THREE.MathUtils.clamp(1 - Math.abs(this.temperature - 22) * 0.025, 0.5, 1.08);
    const evaporation = THREE.MathUtils.clamp(1 - Math.max(0, this.temperature - 24) * 0.025, 0.35, 1);
    const foodRate = (0.025 + this.settings.fertility / 100 * 0.24)
      * season.food * foodWeather * temperatureFood;
    const waterRate = (0.015 + this.settings.rainfall / 100 * 0.42)
      * season.water * waterWeather * evaporation;
    for (const source of this.sources.food) {
      if (source.active && source.available) source.stock = Math.min(source.maxStock, source.stock + dt * foodRate);
    }
    for (const source of this.sources.water) {
      if (source.active && source.available) source.stock = Math.min(source.maxStock, source.stock + dt * waterRate);
    }
    this.updateResourceShortages();
  }

  recordHistory(day = Math.floor(this.simSeconds / DAY_SECONDS) + 1) {
    const totals = this.regionSim.totals();
    const sample = {
      day,
      population: totals.population,
      food: Math.round(totals.food),
      water: Math.round(totals.water)
    };
    const last = this.history[this.history.length - 1];
    if (last?.day === day) this.history[this.history.length - 1] = sample;
    else this.history.push(sample);
    if (this.history.length > 30) this.history.splice(0, this.history.length - 30);
    if (this.historyPanel && this.historyPanel.style.display !== 'none') this.renderHistoryChart();
    if (this.regionsPanel && this.regionsPanel.style.display !== 'none') this.renderRegionsTable();
  }

  // Records a resident's three needs on a fixed simulated clock, so the profile's
  // chart is the same whatever the frame rate or simulation speed. Only the last
  // simulated day is kept.
  sampleNeeds(resident, dt) {
    resident.needsSampleTimer = (resident.needsSampleTimer ?? 0) + dt;
    if (resident.needsSampleTimer < NEEDS_SAMPLE_SECONDS) return;
    resident.needsSampleTimer -= NEEDS_SAMPLE_SECONDS;
    if (!resident.needsHistory) resident.needsHistory = [];
    resident.needsHistory.push({
      hunger: resident.hunger, thirst: resident.thirst, shelter: resident.shelter
    });
    if (resident.needsHistory.length > NEEDS_SAMPLE_LIMIT) resident.needsHistory.shift();
  }

  updateSimulation(dt) {
    const previousDay = Math.floor(this.simSeconds / DAY_SECONDS);
    this.simSeconds += dt;
    const currentDay = Math.floor(this.simSeconds / DAY_SECONDS);
    if (currentDay !== previousDay) {
      const previousSeason = this.seasonIndex;
      this.updateSeasonAndWeather();
      if (this.seasonIndex !== previousSeason) {
        this.addWorldEvent('season', `${SEASONS[this.seasonIndex].name} has begun.`);
      }
    }
    this.updateResources(dt);
    const timeOfDay = (this.simSeconds % DAY_SECONDS) / DAY_SECONDS * 24;
    for (let i = 0; i < this.residents.length; i += 1) {
      const resident = this.residents[i];
      this.tickResident(resident, dt, timeOfDay);
      this.sampleNeeds(resident, dt);
      if (resident.health <= 0) {
        this.addWorldEvent('death', `Resident ${resident.id} died.`);
        if (resident.home) resident.home.members = resident.home.members.filter((member) => member !== resident);
        if (this.profileResident === resident) this.closeResidentProfile();
        this.residents[i] = this.residents[this.residents.length - 1];
        this.residents.pop();
        i -= 1;
      }
    }

    for (let day = previousDay; day < currentDay; day += 1) {
      this.advanceDay();
      this.recordHistory(day + 2);
    }
    this.updateInstanceMeshes();

    this.sourceVisualTimer += dt;
    if (this.sourceVisualTimer >= 0.75) {
      this.sourceVisualTimer = 0;
      for (const kind of ['food', 'water']) {
        for (const source of this.sources[kind]) if (source.active) this.updateSourceVisual(source);
      }
    }
  }

  advanceDay() {
    // Every region advances its own residents and supplies once per simulated day.
    // Storms, heatwaves and cold snaps travel between regions as it does, and what
    // they do is announced in the notice feed.
    const dayReport = this.regionSim.advanceDay({
      season: SEASONS[this.seasonIndex],
      seasons: SEASONS,
      seasonIndex: this.seasonIndex,
      weather: this.weather,
      settings: this.settings
    });
    for (const event of dayReport.events) this.addWorldEvent(event.kind, event.message);
    const populationAtLastUpdate = this.previousPopulation ?? this.residents.length;
    if (!this.residents.length) {
      const change = -populationAtLastUpdate;
      this.populationTrend = change < 0 ? `Declining ${change}` : 'Stable';
      this.previousPopulation = 0;
      return;
    }
    for (const resident of this.residents) resident.age += 1;
    this.assignAllJobs();
    let totalHealth = 0;
    for (const resident of this.residents) totalHealth += resident.health;
    const averageHealth = totalHealth / this.residents.length;
    let food = 0;
    let water = 0;
    for (const source of this.sources.food) if (source.active && source.available) food += source.stock;
    for (const source of this.sources.water) if (source.active && source.available) water += source.stock;
    const availableHomes = this.homes.filter((home) => home.available);
    const shelterCapacity = availableHomes.reduce((total, home) => total + home.capacity, 0);
    const growthLimit = Math.min(this.maxResidents, shelterCapacity, this.settings.population + 12);
    const climateStress = Math.max(0, 12 - this.temperature) + Math.max(0, this.temperature - 32);
    const healthNeededForGrowth = 72 + climateStress * 0.35;
    if (availableHomes.length && this.residents.length < growthLimit
      && averageHealth > healthNeededForGrowth && food > 105 && water > 90) {
      const home = availableHomes[this.residents.length % availableHomes.length];
      if (this.spawnResident(home.x + (Math.random() - 0.5) * 1.4, home.z + (Math.random() - 0.5) * 1.4)) {
        const newborn = this.residents[this.residents.length - 1];
        this.addWorldEvent('birth', `Resident ${newborn.id} was born.`);
        this.statusMessage = `Resident ${newborn.id} was born.`;
      }
    }
    const change = this.residents.length - populationAtLastUpdate;
    this.populationTrend = change > 0 ? `Growing +${change}` : change < 0 ? `Declining ${change}` : 'Stable';
    this.previousPopulation = this.residents.length;
  }

  updateInstanceMeshes() {
    const count = this.residents.length;
    this.peopleBody.count = count;
    this.peopleHead.count = count;
    for (let i = 0; i < count; i += 1) {
      const resident = this.residents[i];
      const groundY = this.landscape.heightAt(resident.x, resident.z);
      // People differ a little in height. The variation comes from the id, so a
      // saved world keeps the same figures when it is loaded again.
      const height = SETTLEMENT_PERSON_SCALE * (0.93 + ((resident.id * 37) % 9) * 0.014);
      const bob = Math.sin(this.simSeconds * 4 + resident.phase) * 0.008;
      this.dummy.position.set(resident.x, groundY + 0.22 * height + bob, resident.z);
      this.dummy.rotation.set(0, resident.direction, 0);
      this.dummy.scale.setScalar(height);
      this.dummy.updateMatrix();
      this.peopleBody.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.y = groundY + 0.47 * height + bob;
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(height);
      this.dummy.updateMatrix();
      this.peopleHead.setMatrixAt(i, this.dummy.matrix);
    }
    this.peopleBody.instanceMatrix.needsUpdate = true;
    this.peopleHead.instanceMatrix.needsUpdate = true;
    this.peopleBody.computeBoundingSphere();
    this.peopleHead.computeBoundingSphere();
    this.updateNeedMarkers();
  }

  // One marker per critical need, stacked just above the resident's head so the
  // people and the ground they stand on stay in plain sight underneath.
  updateNeedMarkers() {
    const mesh = this.needMarkers;
    if (!mesh) return;
    let count = 0;
    if (this.urgentNeedsVisible && this.settlementVisible) {
      const transform = this.dummy;
      transform.scale.setScalar(1);
      for (const resident of this.residents) {
        const height = SETTLEMENT_PERSON_SCALE * (0.93 + ((resident.id * 37) % 9) * 0.014);
        const groundY = this.landscape.heightAt(resident.x, resident.z);
        let slot = 0;
        for (let index = 0; index < URGENT_NEEDS.length; index += 1) {
          const need = URGENT_NEEDS[index];
          if (resident[need.stat] < need.threshold) continue;
          const bob = Math.sin(this.simSeconds * 3.2 + resident.phase + slot) * 0.012;
          transform.position.set(
            resident.x,
            groundY + 0.54 * height + NEED_MARKER_GAP * (slot + 1) + bob,
            resident.z
          );
          transform.rotation.set(0, this.simSeconds * 1.4 + slot * 1.1, 0);
          transform.updateMatrix();
          mesh.setMatrixAt(count, transform.matrix);
          mesh.setColorAt(count, this.needColors[index]);
          count += 1;
          slot += 1;
        }
      }
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  urgentResidentCount() {
    let total = 0;
    for (const resident of this.residents) {
      if (URGENT_NEEDS.some((need) => resident[need.stat] >= need.threshold)) total += 1;
    }
    return total;
  }

  toggleUrgentNeeds() {
    this.urgentNeedsVisible = !this.urgentNeedsVisible;
    this.updateInstanceMeshes();
    this.updateControls();
    if (!this.urgentNeedsVisible) {
      this.statusMessage = 'Urgent need markers off.';
    } else if (!this.settlementVisible) {
      this.statusMessage = 'Urgent need markers on · zoom into a region to see who needs help.';
    } else {
      const urgent = this.urgentResidentCount();
      this.statusMessage = urgent
        ? `Urgent needs on · ${urgent} resident${urgent === 1 ? ' needs' : 's need'} help · amber hunger · teal thirst · violet shelter.`
        : 'Urgent needs on · amber hunger · teal thirst · violet shelter · every resident is managing for now.';
    }
    this.refreshHUD();
  }

  // Short lines saying what the next two simulated days hold for a region. Each
  // weather kind is named once, on the first day it reaches the region. Nothing
  // forecast reads as calm.
  weatherOutlookLines(region) {
    const outlook = this.regionSim.forecastWeather(region, 2);
    if (!outlook.length) return ['OUTLOOK  Calm for two days'];
    const firstDay = new Map();
    for (const entry of outlook) {
      if (!firstDay.has(entry.kind)) firstDay.set(entry.kind, entry);
    }
    const lines = [];
    for (const entry of firstDay.values()) {
      const timing = entry.day === 1 ? 'tomorrow' : `by day ${entry.day}`;
      lines.push(`OUTLOOK  ${entry.label} likely ${timing}`);
    }
    return lines;
  }

  refreshHUD() {
    const totals = this.regionSim.totals();
    const region = this.selectedRegion;
    const day = Math.floor(this.simSeconds / DAY_SECONDS) + 1;
    const minutes = (8 * 60 + Math.floor((this.simSeconds % DAY_SECONDS) / DAY_SECONDS * 1440)) % 1440;
    const hour24 = Math.floor(minutes / 60);
    const hour = hour24 % 12 || 12;
    const minute = String(minutes % 60).padStart(2, '0');
    const period = hour24 < 12 ? 'AM' : 'PM';
    const seasonName = SEASONS[this.seasonIndex].name.toUpperCase();
    const weatherName = this.weather === 'rain' ? 'RAIN' : this.weather === 'dry' ? 'DRY SPELL' : 'CLEAR';
    const trendLabel = totals.trend > 0
      ? `Growing +${totals.trend} a day`
      : totals.trend < 0 ? `Shrinking ${totals.trend} a day` : 'Stable';
    const regionLines = region
      ? [
        `REGION  ${region.name} · ${region.zone} ${Math.abs(region.latitude)}°${region.latitude < 0 ? 'S' : 'N'}`,
        `POP ${region.population} · HEALTH ${Math.round(region.health)}% · ${region.trend > 0 ? 'Growing' : region.trend < 0 ? 'Shrinking' : 'Stable'}`,
        `FOOD ${Math.round(region.food.stock)}/${region.food.capacity} · ${this.forecastLabel(region.forecast?.food)}`,
        `WATER ${Math.round(region.water.stock)}/${region.water.capacity} · ${this.forecastLabel(region.forecast?.water)}`,
        `CLIMATE ${Math.round(region.today.temperature)}°C · RAIN ${Math.round(region.today.rainfall)}% · SOIL ${Math.round(region.today.fertility)}%`,
        region.alerts?.length
          ? `ALERT ${region.alerts.map((alert) => `${alert.label} · ${alert.daysLeft}d left`).join(' · ')}`
          : 'SKIES Calm',
        ...this.weatherOutlookLines(region)
      ]
      : ['REGION  Select a marker on the planet'];
    this.worldStats.textContent = [
      `${this.running ? 'RUNNING' : 'PAUSED'}  ·  DAY ${day}  ·  ${this.speed}×  ·  ${hour}:${minute} ${period}`,
      ...regionLines,
      `YEAR ${this.year} · ${seasonName} · ${weatherName} · ${this.temperature}°C`
    ].join('\n');
    this.resourceStats.textContent = [
      `GLOBAL · ALL ${totals.regions} REGIONS`,
      `POPULATION ${totals.population} · HEALTH ${totals.health}%`,
      `FOOD ${Math.round(totals.food)}/${totals.foodCapacity} · WATER ${Math.round(totals.water)}/${totals.waterCapacity}`,
      `TREND ${trendLabel}`,
      `SHORTAGE ${totals.shortOfFood} food · ${totals.shortOfWater} water`
    ].join('\n');
    this.toolReadout.textContent = this.mode === 'edit'
      ? `${TOOL_LABELS[this.selectedTool] ?? 'EDIT ISLAND'}  ·  ${this.statusMessage}`
      : this.statusMessage;
    this.updateResidentProfile();
  }

  // What the trend in a region's daily supply snapshots says: an estimate of the
  // days left when it is falling, otherwise the two states the trend cannot put a
  // number on.
  forecastLabel(forecast) {
    if (!forecast || forecast.status === 'unknown') return 'Not enough history';
    if (forecast.status === 'empty') return 'Empty now';
    if (forecast.status === 'declining') {
      return forecast.days === 1 ? '1 day to go' : `${forecast.days} days to go`;
    }
    return 'Recovering';
  }

  selectRegion(region, announce = true) {
    if (!region) return;
    this.selectedRegion = region;
    this.planetView?.selectRegion(region.id);
    if (announce) {
      this.statusMessage = `${region.name}: ${region.population} residents · food ${Math.round(region.food.stock)} · water ${Math.round(region.water.stock)}.`;
    }
    this.refreshHUD();
  }

  updateCamera() {
    const horizontal = this.cameraDistance * Math.cos(this.cameraPitch);
    this.game.camera.position.set(
      this.cameraTarget.x + Math.sin(this.cameraYaw) * horizontal,
      this.cameraTarget.y + this.cameraDistance * Math.sin(this.cameraPitch),
      this.cameraTarget.z + Math.cos(this.cameraYaw) * horizontal
    );
    this.game.camera.lookAt(this.cameraTarget);
  }

  updateCameraInput(dt) {
    const yawAxis = Math.sign(
      Number(this.held.has('ArrowRight')) + Number(this.held.has('KeyD'))
      - Number(this.held.has('ArrowLeft')) - Number(this.held.has('KeyA'))
    );
    const pitchAxis = Math.sign(
      Number(this.held.has('ArrowDown')) + Number(this.held.has('KeyS'))
      - Number(this.held.has('ArrowUp')) - Number(this.held.has('KeyW'))
    );
    if (!yawAxis && !pitchAxis) return;
    this.orbitCamera(yawAxis * dt * 0.9, pitchAxis * dt * 0.65);
  }

  update(dt) {
    this.planetView.update(dt);
    this.updateCameraInput(dt);
    this.updateCameraMotion(dt);
    this.updateSettlement();
    this.updateCameraTarget(dt);
    this.updateFocusRing();
    this.updateWildlife(dt);
    if (this.running) {
      const simulationDt = dt * this.speed;
      this.updateSimulation(simulationDt);
      this.updateWeatherVisuals(simulationDt);
    }
    this.uiTimer += dt;
    if (this.uiTimer >= 0.25) {
      this.uiTimer = 0;
      this.refreshHUD();
    }
  }

  resize(width, height) {
    const aspect = width / height;
    this.game.camera.fov = 42;
    const verticalHalf = THREE.MathUtils.degToRad(this.game.camera.fov / 2);
    const horizontalHalf = Math.atan(Math.tan(verticalHalf) * aspect);
    const limitingHalf = Math.min(verticalHalf, horizontalHalf);
    const radius = this.planetView.radius;
    const previousOrbit = this.orbitDistance;
    // How far out the whole globe is framed: where orbiting starts and the far
    // end of a zoom out. The globe never leaves the panel at any distance in
    // between, because the camera always looks at its centre.
    this.orbitDistance = Math.min(48, radius / Math.sin(limitingHalf) * 1.1);
    this.zoomMin = radius * 1.35;
    this.zoomMax = Math.max(Math.min(48, this.orbitDistance * 1.2), CAMERA_MAX_DISTANCE);
    // Where the whole settlement would fit the view. It sizes the island itself,
    // so the village keeps its proportions to the planet whatever the panel shape.
    const fitDistance = THREE.MathUtils.clamp(this.orbitDistance * 0.5, radius * 1.8, radius * 5);
    const fitWidth = 2 * Math.max(0.2, fitDistance - radius) * Math.tan(verticalHalf) * aspect;
    this.settlementScale = THREE.MathUtils.clamp(fitWidth / (ISLAND_RADIUS * 2) * 0.9, 0.1, 0.62);
    const islandSpan = ISLAND_RADIUS * this.settlementScale;
    const sagitta = radius - Math.sqrt(Math.max(0.0001, radius * radius - islandSpan * islandSpan));
    this.settlementLift = Math.max(0.02, sagitta * 0.7);
    if (this.settlementAnchor && this.settlementRegionId) {
      this.planetView.placeOnRegion(this.settlementAnchor, this.settlementRegionId, this.settlementLift);
    }
    // The camera comes in closer than the fitting distance, so the village fills
    // the frame and the people on it are large enough to pick out and tap. The
    // closer the camera, the smaller the share of the island it sees.
    const villageWidth = islandSpan * 2 * SETTLEMENT_VIEW_FILL;
    const villageHeight = villageWidth / (2 * Math.tan(verticalHalf) * aspect);
    this.focusDistance = THREE.MathUtils.clamp(
      radius + this.settlementLift + villageHeight, this.zoomMin + radius * 0.12, radius * 5
    );
    this.cameraTarget.set(0, 0, 0);
    this.settlementShowDistance = this.focusDistance * 1.45;
    if (this.focusedRegion) {
      this.cameraDistance = Math.min(this.cameraDistance, this.focusDistance);
      this.cameraGoal.distance = this.focusDistance;
    } else if (this.cameraDistance >= previousOrbit - 0.5) {
      // The orbit framing moved with the panel, so the globe keeps fitting it.
      this.cameraDistance = this.orbitDistance;
      this.cameraGoal.distance = this.orbitDistance;
    } else {
      this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance, this.zoomMin, this.zoomMax);
      this.cameraGoal.distance = THREE.MathUtils.clamp(this.cameraGoal.distance, this.zoomMin, this.zoomMax);
    }
    this.updateCamera();
    this.game.camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    const canvas = this.game.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('wheel', this.onWheel);
    this.held.clear();
    clearHUD();
  }
}
