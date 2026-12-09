import * as THREE from 'three';

const TRIANGLE_CORNERS = [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]];
const NEIGHBOR_OFFSETS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export class Landscape {
  constructor(root, { radius, baseY, segments = 40 }) {
    this.root = root;
    this.radius = radius;
    this.baseY = baseY;
    this.segments = segments;
    this.stride = segments + 1;
    this.cellSize = (radius * 2) / segments;
    this.cellCount = segments * segments;
    this.vertexCount = this.stride * this.stride;
    this.heights = new Float32Array(this.vertexCount);
    this.types = new Uint8Array(this.cellCount);
    this.validCells = new Uint8Array(this.cellCount);
    this.cellOffsets = new Int32Array(this.cellCount);
    this.cellOffsets.fill(-1);
    this.biomeColors = [
      new THREE.Color(0x74a85b),
      new THREE.Color(0x3f7948),
      new THREE.Color(0x399fb5)
    ];
    this.buildTerrain();
    this.createForestMeshes();
    this.updateForest();
  }

  buildTerrain() {
    const edgeRadius = this.radius - this.cellSize * 0.45;
    let validCount = 0;
    for (let row = 0; row < this.segments; row += 1) {
      for (let column = 0; column < this.segments; column += 1) {
        const x = -this.radius + (column + 0.5) * this.cellSize;
        const z = -this.radius + (row + 0.5) * this.cellSize;
        const index = row * this.segments + column;
        if (x * x + z * z > edgeRadius * edgeRadius) continue;
        this.validCells[index] = 1;
        validCount += 1;
      }
    }

    this.positionData = new Float32Array(validCount * 18);
    this.colorData = new Float32Array(validCount * 18);
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(this.positionData, 3);
    position.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colorData, 3));
    let vertexOffset = 0;
    for (let cell = 0; cell < this.cellCount; cell += 1) {
      if (!this.validCells[cell]) continue;
      this.cellOffsets[cell] = vertexOffset;
      vertexOffset += 6;
    }
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })
    );
    this.root.add(this.mesh);
    this.updateTerrainBuffers();
  }

  createForestMeshes() {
    const trunkGeometry = new THREE.CylinderGeometry(0.045, 0.075, 0.36, 5);
    const canopyGeometry = new THREE.ConeGeometry(0.3, 0.66, 5);
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x72533a, roughness: 1, flatShading: true });
    const canopyMaterial = new THREE.MeshStandardMaterial({ color: 0x347448, roughness: 1, flatShading: true });
    this.forestTrunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, this.cellCount);
    this.forestCanopies = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, this.cellCount);
    this.forestTrunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.forestCanopies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.forestTrunks, this.forestCanopies);
    this.treeTransform = new THREE.Object3D();
  }

  cellCenter(index) {
    const row = Math.floor(index / this.segments);
    const column = index - row * this.segments;
    return {
      x: -this.radius + (column + 0.5) * this.cellSize,
      z: -this.radius + (row + 0.5) * this.cellSize
    };
  }

  cellIndexAt(x, z) {
    if (x * x + z * z > this.radius * this.radius) return -1;
    const column = Math.max(0, Math.min(this.segments - 1, Math.floor((x + this.radius) / this.cellSize)));
    const row = Math.max(0, Math.min(this.segments - 1, Math.floor((z + this.radius) / this.cellSize)));
    const index = row * this.segments + column;
    return this.validCells[index] ? index : -1;
  }

  contains(x, z) {
    return this.cellIndexAt(x, z) >= 0;
  }

  typeAt(x, z) {
    const index = this.cellIndexAt(x, z);
    return index >= 0 ? this.types[index] : -1;
  }

  isWalkableAt(x, z) {
    const index = this.cellIndexAt(x, z);
    return index >= 0 && this.types[index] !== 2;
  }

  heightAt(x, z) {
    const gx = THREE.MathUtils.clamp((x + this.radius) / this.cellSize, 0, this.segments);
    const gz = THREE.MathUtils.clamp((z + this.radius) / this.cellSize, 0, this.segments);
    const column = Math.min(this.segments - 1, Math.floor(gx));
    const row = Math.min(this.segments - 1, Math.floor(gz));
    const tx = gx - column;
    const tz = gz - row;
    const h00 = this.heights[row * this.stride + column];
    const h10 = this.heights[row * this.stride + column + 1];
    const h01 = this.heights[(row + 1) * this.stride + column];
    const h11 = this.heights[(row + 1) * this.stride + column + 1];
    const low = THREE.MathUtils.lerp(h00, h10, tx);
    const high = THREE.MathUtils.lerp(h01, h11, tx);
    const waterOffset = this.typeAt(x, z) === 2 ? 0.055 : 0;
    return this.baseY + THREE.MathUtils.lerp(low, high, tz) - waterOffset;
  }

  nearestWalkableCell(x, z) {
    let nearest = -1;
    let nearestDistance = Infinity;
    for (let index = 0; index < this.cellCount; index += 1) {
      if (!this.validCells[index] || this.types[index] === 2) continue;
      const center = this.cellCenter(index);
      const dx = x - center.x;
      const dz = z - center.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  nearestWalkable(x, z) {
    const index = this.nearestWalkableCell(x, z);
    return index >= 0 ? this.cellCenter(index) : null;
  }

  nearestForest(x, z) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (let index = 0; index < this.cellCount; index += 1) {
      if (!this.validCells[index] || this.types[index] !== 1) continue;
      const center = this.cellCenter(index);
      const dx = x - center.x;
      const dz = z - center.z;
      const distanceSquared = dx * dx + dz * dz;
      if (distanceSquared < nearestDistance) {
        nearest = { ...center, distanceSquared };
        nearestDistance = distanceSquared;
      }
    }
    return nearest;
  }

  findPath(startX, startZ, targetX, targetZ) {
    const start = this.nearestWalkableCell(startX, startZ);
    const goal = this.nearestWalkableCell(targetX, targetZ);
    if (start < 0 || goal < 0) return [];

    const previous = new Int32Array(this.cellCount);
    previous.fill(-2);
    const queue = new Int32Array(this.cellCount);
    let read = 0;
    let write = 0;
    queue[write] = start;
    write += 1;
    previous[start] = -1;

    while (read < write && previous[goal] === -2) {
      const current = queue[read];
      read += 1;
      const row = Math.floor(current / this.segments);
      const column = current - row * this.segments;
      for (const [dx, dz] of NEIGHBOR_OFFSETS) {
        const nextColumn = column + dx;
        const nextRow = row + dz;
        if (nextColumn < 0 || nextColumn >= this.segments || nextRow < 0 || nextRow >= this.segments) continue;
        const next = nextRow * this.segments + nextColumn;
        if (!this.validCells[next] || this.types[next] === 2 || previous[next] !== -2) continue;
        previous[next] = current;
        queue[write] = next;
        write += 1;
      }
    }

    if (previous[goal] === -2) return [];
    const path = [];
    for (let current = goal; current >= 0; current = previous[current]) {
      path.push(this.cellCenter(current));
      if (current === start) break;
    }
    path.reverse();
    return path;
  }

  applyBrush(tool, x, z, radius, strength = 0.12) {
    if (!this.contains(x, z)) return false;
    let changed = false;
    let paintChanged = false;

    if (tool === 'raise' || tool === 'lower') {
      const direction = tool === 'raise' ? 1 : -1;
      const safeRadius = this.radius - this.cellSize * 0.35;
      for (let row = 0; row <= this.segments; row += 1) {
        const worldZ = -this.radius + row * this.cellSize;
        for (let column = 0; column <= this.segments; column += 1) {
          const worldX = -this.radius + column * this.cellSize;
          if (worldX * worldX + worldZ * worldZ > safeRadius * safeRadius) continue;
          const dx = worldX - x;
          const dz = worldZ - z;
          const distance = Math.hypot(dx, dz);
          if (distance > radius) continue;
          const vertex = row * this.stride + column;
          const falloff = 1 - distance / radius;
          const nextHeight = THREE.MathUtils.clamp(
            this.heights[vertex] + direction * strength * falloff * falloff,
            -0.32,
            1.4
          );
          if (Math.abs(nextHeight - this.heights[vertex]) > 0.0001) {
            this.heights[vertex] = nextHeight;
            changed = true;
          }
        }
      }
    } else {
      const nextType = tool === 'forest' ? 1 : tool === 'terrain-water' ? 2 : 0;
      for (let index = 0; index < this.cellCount; index += 1) {
        if (!this.validCells[index]) continue;
        const center = this.cellCenter(index);
        const dx = center.x - x;
        const dz = center.z - z;
        if (dx * dx + dz * dz > radius * radius) continue;
        if (this.types[index] !== nextType) {
          this.types[index] = nextType;
          changed = true;
          paintChanged = true;
        }
      }
    }

    if (changed) {
      this.updateTerrainBuffers(paintChanged);
      this.updateForest();
    }
    return changed;
  }

  reset() {
    this.heights.fill(0);
    this.types.fill(0);
    this.updateTerrainBuffers(true);
    this.updateForest();
  }

  updateTerrainBuffers(colorsChanged = true) {
    const positions = this.positionData;
    const colors = this.colorData;
    for (let cell = 0; cell < this.cellCount; cell += 1) {
      const vertexStart = this.cellOffsets[cell];
      if (vertexStart < 0) continue;
      const row = Math.floor(cell / this.segments);
      const column = cell - row * this.segments;
      const type = this.types[cell];
      const color = this.biomeColors[type];
      const waterOffset = type === 2 ? 0.055 : 0;
      for (let vertex = 0; vertex < TRIANGLE_CORNERS.length; vertex += 1) {
        const [dx, dz] = TRIANGLE_CORNERS[vertex];
        const gridX = column + dx;
        const gridZ = row + dz;
        const gridIndex = gridZ * this.stride + gridX;
        const dataIndex = (vertexStart + vertex) * 3;
        positions[dataIndex] = -this.radius + gridX * this.cellSize;
        positions[dataIndex + 1] = this.baseY + this.heights[gridIndex] - waterOffset;
        positions[dataIndex + 2] = -this.radius + gridZ * this.cellSize;
        colors[dataIndex] = color.r;
        colors[dataIndex + 1] = color.g;
        colors[dataIndex + 2] = color.b;
      }
    }

    if (this.mesh) {
      this.mesh.geometry.attributes.position.needsUpdate = true;
      if (colorsChanged) this.mesh.geometry.attributes.color.needsUpdate = true;
      this.mesh.geometry.computeVertexNormals();
      this.mesh.geometry.computeBoundingSphere();
    }
  }

  updateForest() {
    let count = 0;
    const transform = this.treeTransform;
    for (let cell = 0; cell < this.cellCount; cell += 1) {
      if (!this.validCells[cell] || this.types[cell] !== 1) continue;
      const row = Math.floor(cell / this.segments);
      const column = cell - row * this.segments;
      if (row % 2 !== 0 || column % 2 !== 0) continue;
      const center = this.cellCenter(cell);
      const scale = 0.78 + ((row * 7 + column * 11) % 5) * 0.07;
      const groundY = this.heightAt(center.x, center.z);

      transform.position.set(center.x, groundY + 0.17 * scale, center.z);
      transform.rotation.set(0, ((row * 13 + column * 3) % 8) * 0.39, 0);
      transform.scale.set(scale, scale, scale);
      transform.updateMatrix();
      this.forestTrunks.setMatrixAt(count, transform.matrix);

      transform.position.y = groundY + 0.48 * scale;
      transform.updateMatrix();
      this.forestCanopies.setMatrixAt(count, transform.matrix);
      count += 1;
    }
    this.forestTrunks.count = count;
    this.forestCanopies.count = count;
    this.forestTrunks.instanceMatrix.needsUpdate = true;
    this.forestCanopies.instanceMatrix.needsUpdate = true;
    this.forestTrunks.computeBoundingSphere();
    this.forestCanopies.computeBoundingSphere();
  }

  habitatCounts() {
    let land = 0;
    let forest = 0;
    let water = 0;
    for (let index = 0; index < this.cellCount; index += 1) {
      if (!this.validCells[index]) continue;
      if (this.types[index] === 2) {
        water += 1;
      } else {
        land += 1;
        if (this.types[index] === 1) forest += 1;
      }
    }
    return { land, forest, water };
  }
}
