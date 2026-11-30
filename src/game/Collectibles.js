import * as THREE from 'three';
import { sampleHeight, WORLD } from './World.js';

export class Collectibles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.coins = 0;
    this.artifacts = 0;
    this.score = 0;

    this._coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 16);
    this._coinMat = new THREE.MeshStandardMaterial({
      color: '#ffd24a',
      metalness: 0.85,
      roughness: 0.25,
      emissive: '#a67c00',
      emissiveIntensity: 0.25,
    });

    this._artGeo = new THREE.OctahedronGeometry(0.45, 0);
    this._artMat = new THREE.MeshStandardMaterial({
      color: '#c44dff',
      metalness: 0.5,
      roughness: 0.3,
      emissive: '#6b00a8',
      emissiveIntensity: 0.45,
    });

    this._spawnAll();
  }

  _spawnAll() {
    // Coins across beach, forest, ridges
    for (let i = 0; i < 60; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 12 + Math.random() * 110;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const h = sampleHeight(x, z);
      if (h < WORLD.waterLevel - 0.2) continue;
      this._addCoin(x, h + 1.4, z);
    }

    // Water coins for sailing routes
    for (let i = 0; i < 25; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 70 + Math.random() * 70;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const h = sampleHeight(x, z);
      if (h > WORLD.waterLevel + 0.5) continue;
      this._addCoin(x, WORLD.waterLevel + 1.6, z);
    }

    // High-altitude coins for flight / bird's-eye
    for (let i = 0; i < 15; i++) {
      const x = (Math.random() - 0.5) * 100;
      const z = (Math.random() - 0.5) * 100;
      const h = sampleHeight(x, z);
      this._addCoin(x, h + 12 + Math.random() * 25, z);
    }

    // Artifacts — rarer, higher value
    const spots = [
      [0, -10],
      [-40, -40],
      [50, -30],
      [-20, 45],
      [35, 40],
      [0, 5],
      [-60, 10],
      [70, 25],
    ];
    for (const [x, z] of spots) {
      const h = sampleHeight(x, z);
      const y = Math.max(h, WORLD.waterLevel) + 2.2;
      this._addArtifact(x, y, z);
    }

    // One sky artifact
    this._addArtifact(5, 42, -8);
  }

  _addCoin(x, y, z) {
    const mesh = new THREE.Mesh(this._coinGeo, this._coinMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.items.push({ type: 'coin', mesh, value: 10, taken: false, baseY: y });
  }

  _addArtifact(x, y, z) {
    const mesh = new THREE.Mesh(this._artGeo, this._artMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.items.push({ type: 'artifact', mesh, value: 100, taken: false, baseY: y });
  }

  update(t, playerPos) {
    for (const item of this.items) {
      if (item.taken) continue;
      item.mesh.rotation.y = t * (item.type === 'coin' ? 2.5 : 1.4);
      item.mesh.position.y = item.baseY + Math.sin(t * 3 + item.mesh.position.x) * 0.25;

      const dist = playerPos.distanceTo(item.mesh.position);
      const radius = item.type === 'artifact' ? 2.2 : 1.6;
      if (dist < radius) {
        item.taken = true;
        item.mesh.visible = false;
        this.score += item.value;
        if (item.type === 'coin') this.coins += 1;
        else this.artifacts += 1;
      }
    }
  }

  reset() {
    this.coins = 0;
    this.artifacts = 0;
    this.score = 0;
    for (const item of this.items) {
      item.taken = false;
      item.mesh.visible = true;
    }
  }
}
