import * as THREE from 'three';
import { fbm } from './noise.js';

export const WORLD = {
  size: 320,
  segments: 160,
  waterLevel: 0.55,
  maxHeight: 28,
};

/** Soft sunset palette shared by sky, fog, water specular. */
export const SUNSET = {
  sunDir: new THREE.Vector3(0.72, 0.22, -0.55).normalize(),
  sunColor: new THREE.Color('#ffb56b'),
  horizon: new THREE.Color('#ff8a55'),
  zenith: new THREE.Color('#1e1440'),
  fog: new THREE.Color('#b88878'),
};

export function sampleHeight(x, z) {
  const nx = x / WORLD.size;
  const nz = z / WORLD.size;
  const dist = Math.sqrt(nx * nx + nz * nz) * 2.05;
  const islandMask = Math.max(0, 1 - dist * dist);

  let h = fbm(x * 0.018 + 10, z * 0.018 + 4, 5);
  h = (h - 0.35) * WORLD.maxHeight;
  h *= islandMask;

  if (islandMask > 0.08 && islandMask < 0.35) {
    h = Math.max(h, WORLD.waterLevel + 0.35 + (islandMask - 0.08) * 6);
  }

  const ridge = Math.exp(-((x * x) / 1800 + ((z - 20) * (z - 20)) / 2400)) * 18;
  h += ridge * islandMask;

  return Math.max(h, -6);
}

function colorForHeight(h, x, z) {
  const sand = new THREE.Color('#e2c892');
  const drySand = new THREE.Color('#c9a66a');
  const grass = new THREE.Color('#4a8f4e');
  const forest = new THREE.Color('#2d6b38');
  const rock = new THREE.Color('#6a6560');
  const wet = new THREE.Color('#b89a62');

  const c = new THREE.Color();
  if (h < WORLD.waterLevel + 0.15) {
    c.copy(wet);
  } else if (h < WORLD.waterLevel + 1.4) {
    c.copy(sand).lerp(drySand, (h - WORLD.waterLevel) / 1.4);
  } else if (h < 6) {
    const t = (h - (WORLD.waterLevel + 1.4)) / 4.6;
    c.copy(drySand).lerp(grass, THREE.MathUtils.smoothstep(t, 0, 1));
  } else if (h < 14) {
    const t = (h - 6) / 8;
    c.copy(grass).lerp(forest, t);
  } else {
    const t = Math.min(1, (h - 14) / 10);
    c.copy(forest).lerp(rock, t);
  }

  // Subtle noise variation so terrain isn't flat paint
  const n = fbm(x * 0.08, z * 0.08, 2);
  c.offsetHSL(0, 0, (n - 0.5) * 0.06);
  return c;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.trees = [];
    this.hoverPad = new THREE.Vector3(18, 0, 12);
    this._followPos = new THREE.Vector3();

    this._buildSky();
    this._buildClouds();
    this._buildTerrain();
    this._buildOcean();
    this._buildTrees();
    this._buildVehicleProps();
    this._buildLighting();
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(900, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uSunDir: { value: SUNSET.sunDir.clone() },
        uZenith: { value: SUNSET.zenith.clone() },
        uHorizon: { value: SUNSET.horizon.clone() },
        uSunColor: { value: new THREE.Color('#fff1c1') },
        uGlow: { value: new THREE.Color('#ff6b3d') },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          // w=0 ignores sky translation so sunset direction stays world-correct
          vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
        fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uGlow;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          // Warm band near horizon → deep violet zenith
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(-0.08, 0.85, h), 0.85));
          // Soft magenta / peach atmospheric bands
          float band = exp(-pow((h - 0.06) * 5.5, 2.0));
          col = mix(col, vec3(0.95, 0.4, 0.55), band * 0.5);
          float band2 = exp(-pow((h - 0.22) * 4.0, 2.0));
          col = mix(col, vec3(0.55, 0.28, 0.65), band2 * 0.25);
          // Sun glow bloom
          float sun = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uGlow * pow(sun, 6.0) * 1.1;
          col += uGlow * pow(sun, 16.0) * 0.6;
          col += uSunColor * pow(sun, 120.0) * 2.8;
          // Slight ground-sky darkening below horizon
          col *= mix(0.75, 1.0, smoothstep(-0.25, 0.1, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // Visible sun disc
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(18, 24, 24),
      new THREE.MeshBasicMaterial({ color: '#ffe6a8', fog: false, depthTest: false, depthWrite: false })
    );
    this.sunMesh.position.copy(SUNSET.sunDir).multiplyScalar(420);
    this.sunMesh.renderOrder = -9;
    this.sunMesh.frustumCulled = false;
    this.scene.add(this.sunMesh);

    // Soft corona sprite
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gctx = glowCanvas.getContext('2d');
    const grd = gctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,230,160,0.95)');
    grd.addColorStop(0.25, 'rgba(255,140,70,0.45)');
    grd.addColorStop(1, 'rgba(255,80,40,0)');
    gctx.fillStyle = grd;
    gctx.fillRect(0, 0, 256, 256);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    );
    this.sunGlow.position.copy(this.sunMesh.position);
    this.sunGlow.scale.set(160, 160, 1);
    this.sunGlow.renderOrder = -8;
    this.sunGlow.frustumCulled = false;
    this.scene.add(this.sunGlow);
  }

  _buildClouds() {
    this.clouds = new THREE.Group();
    const mats = [
      new THREE.MeshBasicMaterial({
        color: '#ffc9a8',
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        fog: true,
      }),
      new THREE.MeshBasicMaterial({
        color: '#ff9a78',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        fog: true,
      }),
      new THREE.MeshBasicMaterial({
        color: '#ffe0c8',
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        fog: true,
      }),
    ];

    for (let i = 0; i < 32; i++) {
      const cloud = new THREE.Group();
      const blobs = 3 + Math.floor(Math.random() * 4);
      const mat = mats[i % mats.length];
      for (let b = 0; b < blobs; b++) {
        const s = 8 + Math.random() * 16;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), mat);
        puff.position.set((Math.random() - 0.5) * 32, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 16);
        puff.scale.y = 0.4 + Math.random() * 0.25;
        cloud.add(puff);
      }
      const angle = Math.random() * Math.PI * 2;
      const radius = 160 + Math.random() * 300;
      cloud.position.set(
        Math.cos(angle) * radius,
        48 + Math.random() * 45,
        Math.sin(angle) * radius
      );
      cloud.userData.drift = 0.8 + Math.random() * 1.4;
      cloud.userData.base = cloud.position.clone();
      this.clouds.add(cloud);
    }
    this.scene.add(this.clouds);
  }

  _buildTerrain() {
    const { size, segments } = WORLD;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = sampleHeight(x, z);
      pos.setY(i, h);
      color.copy(colorForHeight(h, x, z));
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
    });

    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = true;
    this.scene.add(this.terrain);

    this.hoverPad.y = sampleHeight(this.hoverPad.x, this.hoverPad.z) + 0.15;
  }

  _buildOcean() {
    // Huge subdivided plane — follows the camera so mesh edges never appear
    const geo = new THREE.PlaneGeometry(1600, 1600, 128, 128);
    geo.rotateX(-Math.PI / 2);

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: SUNSET.sunDir.clone() },
        uSunColor: { value: new THREE.Color('#ffd4a0') },
        uDeep: { value: new THREE.Color('#0a3d52') },
        uMid: { value: new THREE.Color('#17808c') },
        uShallow: { value: new THREE.Color('#45c4b8') },
        uHorizon: { value: new THREE.Color('#e8a070') },
        uCameraPos: { value: new THREE.Vector3() },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWave;

        float wave(vec2 p, float t) {
          float w = sin(p.x * 0.055 + t * 1.15) * cos(p.y * 0.042 + t * 0.9);
          w += sin(p.x * 0.11 - p.y * 0.08 + t * 1.7) * 0.55;
          w += cos(p.x * 0.2 + p.y * 0.15 + t * 2.3) * 0.22;
          w += sin((p.x + p.y) * 0.03 + t * 0.6) * 0.7;
          return w;
        }

        void main() {
          vec3 p = position;
          float amp = 0.85;
          float w = wave(p.xz, uTime) * amp;
          p.y += w;
          vWave = w;

          float e = 0.55;
          float hx = wave(p.xz + vec2(e, 0.0), uTime) * amp;
          float hz = wave(p.xz + vec2(0.0, e), uTime) * amp;
          vec3 dx = normalize(vec3(e, hx - w, 0.0));
          vec3 dz = normalize(vec3(0.0, hz - w, e));
          vNormalW = normalize(cross(dz, dx));

          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeep;
        uniform vec3 uMid;
        uniform vec3 uShallow;
        uniform vec3 uHorizon;
        uniform vec3 uCameraPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWave;

        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = normalize(uCameraPos - vWorldPos);
          vec3 L = normalize(uSunDir);

          float dist = length(uCameraPos.xz - vWorldPos.xz);
          // Aggressive far fade so the ocean dissolves into the sunset (no hard border)
          float haze = smoothstep(90.0, 380.0, dist);
          float farFade = smoothstep(250.0, 520.0, dist);

          float ndotv = max(dot(N, V), 0.0);
          float fresnel = pow(1.0 - ndotv, 2.8);

          // Keep body of water teal/blue; only rim picks up sunset
          float waveLit = clamp(vWave * 0.35 + 0.5, 0.0, 1.0);
          vec3 waterCol = mix(uDeep, uMid, waveLit);
          waterCol = mix(waterCol, uShallow, fresnel * 0.25 + max(vWave, 0.0) * 0.12);

          // Sunset specular path across the waves
          vec3 R = reflect(-L, N);
          float spec = pow(max(dot(R, V), 0.0), 48.0);
          float broad = pow(max(dot(R, V), 0.0), 6.0);
          waterCol += uSunColor * (spec * 1.8 + broad * 0.45);
          waterCol = mix(waterCol, uHorizon, fresnel * 0.35);

          float foam = smoothstep(0.4, 0.7, vWave);
          waterCol = mix(waterCol, vec3(0.9, 0.96, 0.98), foam * 0.3 * (1.0 - haze));

          // Match sky horizon so the seam disappears
          waterCol = mix(waterCol, uHorizon, haze * 0.85);
          waterCol = mix(waterCol, uHorizon, farFade);

          float alpha = mix(0.94, 0.15, max(haze * 0.7, farFade));
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    this.ocean = new THREE.Mesh(geo, this.waterMat);
    this.ocean.position.y = WORLD.waterLevel;
    this.ocean.renderOrder = 1;
    this.scene.add(this.ocean);

    // Deep under-layer so looking down never shows void
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400),
      new THREE.MeshBasicMaterial({ color: '#052028' })
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -10;
    this.abyss = abyss;
    this.scene.add(abyss);
  }

  _makePalm() {
    const group = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#8a5a32',
      roughness: 0.95,
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 4.2, 8), trunkMat);
    trunk.position.y = 2.1;
    trunk.castShadow = true;
    trunk.rotation.z = 0.08;
    group.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({
      color: '#4db860',
      roughness: 0.7,
      side: THREE.DoubleSide,
      emissive: '#143820',
      emissiveIntensity: 0.15,
    });
    const darkLeaf = new THREE.MeshStandardMaterial({
      color: '#3a9a4e',
      roughness: 0.75,
      side: THREE.DoubleSide,
      emissive: '#0e2a18',
      emissiveIntensity: 0.12,
    });

    for (let i = 0; i < 7; i++) {
      const frond = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.8, 1, 4), i % 2 ? leafMat : darkLeaf);
      blade.geometry.translate(0, 1.4, 0);
      // Bend frond slightly
      const pos = blade.geometry.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        const y = pos.getY(vi);
        pos.setZ(vi, Math.pow(y / 2.8, 2) * 0.55);
      }
      pos.needsUpdate = true;
      blade.geometry.computeVertexNormals();
      frond.add(blade);
      frond.position.set(0, 4.05, 0);
      frond.rotation.y = (i / 7) * Math.PI * 2;
      frond.rotation.x = -0.55 - Math.random() * 0.25;
      group.add(frond);
    }

    // Coconuts
    const nutMat = new THREE.MeshStandardMaterial({ color: '#5c3a1e', roughness: 1 });
    for (let i = 0; i < 3; i++) {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), nutMat);
      const a = (i / 3) * Math.PI * 2;
      nut.position.set(Math.cos(a) * 0.22, 3.85, Math.sin(a) * 0.22);
      group.add(nut);
    }

    return group;
  }

  _buildTrees() {
    const palmProto = this._makePalm();
    for (let i = 0; i < 100; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 22 + Math.random() * 100;
      const x = Math.cos(angle) * radius + (Math.random() - 0.5) * 18;
      const z = Math.sin(angle) * radius + (Math.random() - 0.5) * 18;
      const h = sampleHeight(x, z);
      if (h < WORLD.waterLevel + 1.1 || h > 14) continue;

      const tree = palmProto.clone();
      tree.position.set(x, h, z);
      tree.scale.setScalar(0.8 + Math.random() * 0.55);
      tree.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(tree);
      this.trees.push(tree);
    }

    for (let i = 0; i < 45; i++) {
      const x = -35 + Math.random() * 50;
      const z = -55 + Math.random() * 45;
      const h = sampleHeight(x, z);
      if (h < WORLD.waterLevel + 1.4 || h > 12) continue;
      const tree = palmProto.clone();
      tree.position.set(x, h, z);
      tree.scale.setScalar(0.7 + Math.random() * 0.65);
      this.scene.add(tree);
      this.trees.push(tree);
    }
  }

  _buildVehicleProps() {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 0.12, 24),
      new THREE.MeshStandardMaterial({
        color: '#2ec4b6',
        emissive: '#0a5548',
        emissiveIntensity: 0.4,
        metalness: 0.3,
        roughness: 0.4,
      })
    );
    pad.position.copy(this.hoverPad);
    this.scene.add(pad);

    this.hoverbike = this._makeHoverbike();
    this.hoverbike.position.copy(this.hoverPad);
    this.hoverbike.position.y += 0.6;
    this.scene.add(this.hoverbike);

    const dockLabel = this._makeSpriteLabel('Hoverbike · press E');
    dockLabel.position.set(this.hoverPad.x, this.hoverPad.y + 2.4, this.hoverPad.z);
    this.scene.add(dockLabel);
  }

  _makeSpriteLabel(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(20,10,8,0.65)';
    ctx.roundRect(20, 24, 472, 80, 20);
    ctx.fill();
    ctx.fillStyle = '#ffe8d2';
    ctx.font = 'bold 36px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 64);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(6, 1.5, 1);
    return sprite;
  }

  _makeHoverbike() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.35, 2.2),
      new THREE.MeshStandardMaterial({ color: '#1a9bb5', metalness: 0.55, roughness: 0.3 })
    );
    body.castShadow = true;
    g.add(body);
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.25, 0.8),
      new THREE.MeshStandardMaterial({ color: '#143642' })
    );
    seat.position.set(0, 0.28, -0.15);
    g.add(seat);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: '#7ee8ff', emissive: '#2cf', emissiveIntensity: 0.9 })
    );
    glow.position.y = -0.28;
    g.add(glow);
    return g;
  }

  _buildLighting() {
    this.hemi = new THREE.HemisphereLight('#ffb08a', '#3a2a22', 0.55);
    this.scene.add(this.hemi);

    this.sunLight = new THREE.DirectionalLight('#ffc088', 1.65);
    this.sunLight.position.copy(SUNSET.sunDir).multiplyScalar(120);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -90;
    this.sunLight.shadow.camera.right = 90;
    this.sunLight.shadow.camera.top = 90;
    this.sunLight.shadow.camera.bottom = -90;
    this.sunLight.shadow.bias = -0.001;
    this.scene.add(this.sunLight);

    // Fill from opposite sky (cool purple)
    this.fill = new THREE.DirectionalLight('#6a4a8a', 0.28);
    this.fill.position.set(-40, 30, 60);
    this.scene.add(this.fill);

    // Linear fog softens the horizon into the sunset (hides map borders)
    this.scene.fog = new THREE.Fog(0xff9a6a, 70, 420);
    this.scene.background = new THREE.Color('#ff8a55');
  }

  getGroundHeight(x, z) {
    return sampleHeight(x, z);
  }

  isOverWater(x, z) {
    return sampleHeight(x, z) < WORLD.waterLevel + 0.25;
  }

  update(t, cameraPos) {
    this.waterMat.uniforms.uTime.value = t;
    if (cameraPos) {
      this.waterMat.uniforms.uCameraPos.value.copy(cameraPos);
      // Keep ocean centered under camera so the mesh edge never enters view
      this.ocean.position.x = cameraPos.x;
      this.ocean.position.z = cameraPos.z;
      this.abyss.position.x = cameraPos.x;
      this.abyss.position.z = cameraPos.z;
      // Sky + sun stay locked to the camera so the backdrop never ends
      this.sky.position.copy(cameraPos);
      this.sunMesh.position.copy(cameraPos).addScaledVector(SUNSET.sunDir, 420);
      this.sunGlow.position.copy(this.sunMesh.position);
    }

    if (this.clouds) {
      for (const cloud of this.clouds.children) {
        cloud.position.x = cloud.userData.base.x + Math.sin(t * 0.05 * cloud.userData.drift) * 12;
      }
    }

    if (this.hoverbike.visible) {
      this.hoverbike.position.y = this.hoverPad.y + 0.55 + Math.sin(t * 2.5) * 0.08;
      this.hoverbike.rotation.y = t * 0.35;
    }
  }
}
