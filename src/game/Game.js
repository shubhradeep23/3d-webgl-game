import * as THREE from 'three';
import { Input } from './Input.js';
import { World } from './World.js';
import { Player, Mode } from './Player.js';
import { Collectibles } from './Collectibles.js';

const ROUND_SECONDS = 5 * 60;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.running = false;
    this.ended = false;
    this.timeLeft = ROUND_SECONDS;
    this._lastTime = performance.now();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 1400);

    this.input = new Input();
    this.world = new World(this.scene);
    this.player = new Player(this.scene, this.world);
    this.collectibles = new Collectibles(this.scene);

    this.els = {
      timer: document.getElementById('timer'),
      score: document.getElementById('score'),
      coins: document.getElementById('coins'),
      artifacts: document.getElementById('artifacts'),
      mode: document.getElementById('mode-badge'),
      start: document.getElementById('start-screen'),
      end: document.getElementById('end-screen'),
      endTitle: document.getElementById('end-title'),
      endStats: document.getElementById('end-stats'),
    };

    document.getElementById('start-btn').addEventListener('click', () => this.start());
    document.getElementById('restart-btn').addEventListener('click', () => this.restart());

    window.addEventListener('resize', () => this._onResize());
    canvas.addEventListener('click', () => {
      if (this.running && !this.ended) {
        canvas.requestPointerLock?.()?.catch?.(() => {});
      }
    });

    this._raf = null;
    this.player.snapCamera(this.camera);
    this._renderIdle();
  }

  _renderIdle() {
    if (this.running) return;
    this.player.snapCamera(this.camera);
    this.world.update(performance.now() * 0.001, this.camera.position);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(() => this._renderIdle());
  }

  start() {
    this.els.start.classList.add('hidden');
    this.els.end.classList.add('hidden');
    this.running = true;
    this.ended = false;
    this.timeLeft = ROUND_SECONDS;
    this._lastTime = performance.now();
    this.input.mouseDX = 0;
    this.input.mouseDY = 0;
    this.player.pitch = 0.12;
    this.player.snapCamera(this.camera);
    this.canvas.requestPointerLock?.()?.catch?.(() => {});
    this._loop();
  }

  restart() {
    this.collectibles.reset();
    this.player.mode = Mode.ROLL;
    this.player.position.set(12, 8, 28);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = -0.95 + Math.PI;
    this.player.pitch = 0.12;
    this.player.snapToGround();
    this.player.snapCamera(this.camera);
    this.world.hoverbike.visible = true;
    this.world.hoverbike.position.copy(this.world.hoverPad);
    this.world.hoverbike.position.y += 0.6;
    this.start();
  }

  _end() {
    this.ended = true;
    this.running = false;
    document.exitPointerLock?.();
    this.els.end.classList.remove('hidden');
    this.els.endTitle.textContent = 'Time’s Up!';
    this.els.endStats.textContent = `Score ${this.collectibles.score} · Coins ${this.collectibles.coins} · Artifacts ${this.collectibles.artifacts}`;
  }

  _loop() {
    if (!this.running) return;
    this._raf = requestAnimationFrame(() => this._loop());

    const now = performance.now();
    const dt = Math.min((now - this._lastTime) / 1000, 0.05);
    this._lastTime = now;
    const t = now * 0.001;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this._updateHUD();
      this._end();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.player.update(dt, this.input, this.camera);
    this.world.update(t, this.camera.position);
    this.collectibles.update(t, this.player.position);
    this.input.endFrame();
    this._updateHUD();
    this.renderer.render(this.scene, this.camera);
  }

  _updateHUD() {
    const m = Math.floor(this.timeLeft / 60);
    const s = Math.floor(this.timeLeft % 60);
    this.els.timer.textContent = `${m}:${s.toString().padStart(2, '0')}`;
    this.els.score.textContent = String(this.collectibles.score);
    this.els.coins.textContent = String(this.collectibles.coins);
    this.els.artifacts.textContent = String(this.collectibles.artifacts);
    this.els.mode.textContent = this.player.getModeLabel();
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
