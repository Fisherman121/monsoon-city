// Sky, sun, fog, sea and rain. Driven by the shared clock in shared/weather.js.
import * as THREE from 'three';
import { weatherAt, sunHeight, dayPhase, lightningAt } from '../../shared/weather.js';
import { makeWaterNormal } from './textures.js';

const C = (h) => new THREE.Color(h);
const SKY = {
  dayTop: C('#4a90d9'), dayHor: C('#cfe6f5'),
  duskTop: C('#3b4f8a'), duskHor: C('#f6a96b'),
  nightTop: C('#060b1a'), nightHor: C('#1b2440'),
  stormTop: C('#3d4650'), stormHor: C('#8b959c'),
  stormNightTop: C('#05070b'), stormNightHor: C('#1a1f26'),
};

export class Environment {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.hemi = new THREE.HemisphereLight('#cfe6ff', '#6b6a55', 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff3dc', 1.6);
    this.sun.position.set(100, 200, 50);
    scene.add(this.sun);
    scene.add(this.sun.target);
    // sun shadows round the player on medium and high quality
    this.shadowR = quality.shadows >= 2048 ? 75 : 50;
    if (quality.shadows) {
      const sc = this.sun.shadow;
      this.sun.castShadow = true;
      sc.mapSize.set(quality.shadows, quality.shadows);
      sc.camera.left = -this.shadowR;
      sc.camera.right = this.shadowR;
      sc.camera.top = this.shadowR;
      sc.camera.bottom = -this.shadowR;
      sc.camera.near = 20;
      sc.camera.far = 700;
      sc.bias = -0.0004;
      sc.normalBias = 0.35;
      sc.radius = 2.5;
      sc.camera.updateProjectionMatrix();
    }
    this.lr = new THREE.Vector3();
    this.lu = new THREE.Vector3();
    this.lc = new THREE.Vector3();
    this.fog = new THREE.Fog('#cfe6f5', 150, quality.far * 128 + 60);
    scene.fog = this.fog;

    // sky dome with a vertical gradient, a sun glow and stars
    const skyGeo = new THREE.SphereGeometry(1, 24, 12);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        hor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunCol: { value: new THREE.Color('#fff2c8') },
        stars: { value: 0 },
        cloud: { value: 0 },
        time: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float stars; uniform float cloud; uniform float time;
        varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
          float a=hash(vec3(i,1.0)), b=hash(vec3(i+vec2(1,0),1.0)), c=hash(vec3(i+vec2(0,1),1.0)), d=hash(vec3(i+vec2(1,1),1.0));
          return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(hor, top, pow(max(h,0.0), 0.55));
          float s = max(dot(d, sunDir), 0.0);
          col += sunCol * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.25) * (1.0 - cloud * 0.85);
          if (stars > 0.0 && d.y > 0.0) {
            vec3 q = floor(d * 280.0);
            float st = step(0.996, hash(q));
            col += vec3(st) * stars * (1.0 - cloud) * smoothstep(0.0, 0.25, d.y);
          }
          // drifting clouds
          if (d.y > 0.0) {
            vec2 uv = d.xz / (d.y + 0.15) * 1.6 + vec2(time * 0.004, time * 0.0025);
            float n = noise(uv) * 0.55 + noise(uv * 2.3) * 0.3 + noise(uv * 5.1) * 0.15;
            float cov = smoothstep(0.75 - cloud * 0.6, 1.0 - cloud * 0.35, n);
            vec3 cc = mix(hor * 1.08, hor * 0.7, cloud);
            col = mix(col, cc, cov * smoothstep(0.0, 0.2, d.y) * (0.35 + cloud * 0.65));
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.sky.scale.setScalar(2500);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    scene.add(this.sky);

    // sea and flood water: one big plane that follows the camera
    const wn = makeWaterNormal();
    wn.repeat.set(160, 160);
    this.waterNormal = wn;
    this.waterMat = new THREE.MeshPhongMaterial({
      color: '#2f7f93',
      specular: '#bfe8ff',
      shininess: 80,
      normalMap: wn,
      normalScale: new THREE.Vector2(0.5, 0.5),
      transparent: true,
      opacity: 0.86,
    });
    const wsize = quality.far * 128 * 2 + 600;
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(wsize, wsize, 1, 1), this.waterMat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.renderOrder = 1;
    scene.add(this.water);

    // rain: streaks that fall in a box around the camera (moved in the shader)
    const N = quality.rainDrops;
    const pos = new Float32Array(N * 2 * 3);
    const off = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 60;
      const y = Math.random() * 40;
      const z = (Math.random() - 0.5) * 60;
      pos.set([x, y, z, x, y, z], i * 6);
      off[i * 2] = 0;
      off[i * 2 + 1] = 1;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('tail', new THREE.BufferAttribute(off, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, amount: { value: 0 }, wind: { value: new THREE.Vector2() }, color: { value: new THREE.Color('#c8d6e5') } },
      vertexShader: `
        attribute float tail; uniform float time; uniform vec3 cam; uniform float amount; uniform vec2 wind; varying float vA;
        void main(){
          vec3 p = position;
          float speed = 22.0;
          float y = mod(p.y - time * speed, 40.0);
          vec3 w = vec3(mod(p.x - cam.x + 30.0, 60.0) - 30.0 + cam.x, y + cam.y - 12.0, mod(p.z - cam.z + 30.0, 60.0) - 30.0 + cam.z);
          w.xz += wind * (40.0 - y) * 0.05;
          w += tail * vec3(wind.x * 0.06, 0.9, wind.y * 0.06);
          float keep = step(fract(sin(dot(position.xz, vec2(12.9898,78.233))) * 43758.5453), amount);
          vA = keep * (0.25 + 0.35 * tail);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform vec3 color; varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(color, vA); }`,
    });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);

    this.flash = 0;
    this.state = weatherAt(Date.now());
    this.night = 0;
    this.tmp = new THREE.Color();
  }

  // a rainbow opposite the sun when the sun comes out after rain
  makeRainbow() {
    const geo = new THREE.RingGeometry(0.86, 1, 96, 1, 0, Math.PI);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { strength: { value: 0 } },
      vertexShader: 'varying float r; void main(){ r = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying float r; uniform float strength;
        vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); }
        void main(){ float t = (r - 0.86) / 0.14; vec3 c = hue(t * 0.8); float a = sin(t * 3.14159) * strength * 0.5; gl_FragColor = vec4(c * a, a); }`,
    });
    this.rainbow = new THREE.Mesh(geo, mat);
    this.rainbow.frustumCulled = false;
    this.rainbow.renderOrder = -1;
    this.rainbow.visible = false;
    this.scene.add(this.rainbow);
    this.wetK = 0;
  }

  update(timeMs, camPos, dt) {
    const w = weatherAt(timeMs);
    this.state = w;
    const sh = sunHeight(timeMs);
    const phase = dayPhase(timeMs);
    const dayK = THREE.MathUtils.smoothstep(sh, -0.18, 0.25);
    const duskK = Math.max(0, 1 - Math.abs(sh) / 0.3) * (1 - w.cloud * 0.6);
    this.night = 1 - THREE.MathUtils.smoothstep(sh, -0.25, 0.08);
    const storm = Math.min(1, w.cloud * 1.1);
    const top = this.tmp.copy(SKY.nightTop).lerp(SKY.dayTop, dayK).lerp(SKY.duskTop, duskK * 0.6);
    const hor = new THREE.Color().copy(SKY.nightHor).lerp(SKY.dayHor, dayK).lerp(SKY.duskHor, duskK * 0.85);
    const stTop = new THREE.Color().copy(SKY.stormNightTop).lerp(SKY.stormTop, dayK);
    const stHor = new THREE.Color().copy(SKY.stormNightHor).lerp(SKY.stormHor, dayK);
    top.lerp(stTop, storm * 0.85);
    hor.lerp(stHor, storm * 0.85);

    // lightning
    const fl = lightningAt(timeMs);
    if (fl > 0) {
      top.lerp(new THREE.Color('#dfe8ff'), fl * 0.6);
      hor.lerp(new THREE.Color('#ffffff'), fl * 0.6);
    }
    this.flash = fl;

    this.skyMat.uniforms.top.value.copy(top);
    this.skyMat.uniforms.hor.value.copy(hor);
    this.skyMat.uniforms.stars.value = this.night;
    this.skyMat.uniforms.cloud.value = w.cloud;
    this.skyMat.uniforms.time.value = timeMs / 1000;
    // sun travels east to west
    const ang = phase * Math.PI * 2 - Math.PI / 2;
    const sd = new THREE.Vector3(Math.cos(ang) * 0.9, Math.sin(ang), 0.35).normalize();
    this.skyMat.uniforms.sunDir.value.copy(sd);
    const moonDir = sd.clone().multiplyScalar(-1);
    const lightDir = sh > -0.05 ? sd : moonDir;
    // keep the shadow box on whole shadow-map texels so edges don't shimmer
    // as you move
    const ld = lightDir.y < 0.12 ? this.lc.copy(lightDir).setY(0.12).normalize() : lightDir;
    this.lr.set(0, 1, 0).cross(ld).normalize();
    this.lu.copy(ld).cross(this.lr);
    const tex = (this.shadowR * 2) / (this.quality.shadows || 1024);
    const a = Math.round(camPos.dot(this.lr) / tex) * tex;
    const b = Math.round(camPos.dot(this.lu) / tex) * tex;
    const c = camPos.dot(ld);
    this.sun.target.position.set(0, 0, 0).addScaledVector(this.lr, a).addScaledVector(this.lu, b).addScaledVector(ld, c);
    this.sun.position.copy(this.sun.target.position).addScaledVector(ld, 300);
    const clear = 1 - w.cloud * 0.7;
    const sunI = dayK * clear * 2.9 + (1 - dayK) * 0.22;
    this.sun.intensity = sunI + fl * 2;
    // warm sun, cool sky: shadows read blue, light reads gold
    this.sun.color.set(sh > -0.05 ? '#ffe9c7' : '#9fb4ff').lerp(new THREE.Color('#ff9f5a'), duskK * 0.75);
    if (this.quality.shadows) this.sun.shadow.intensity = THREE.MathUtils.clamp(dayK * clear * 1.15, 0, 0.85);
    // nights stay readable: moonlight from above, warm street-lamp bounce from below
    this.hemi.intensity = 0.7 + dayK * (0.55 - w.cloud * 0.05) + fl * 1.5;
    this.hemi.color.copy(top).lerp(hor, 0.45).lerp(new THREE.Color('#ffffff'), 0.2 + 0.25 * (1 - dayK));
    this.hemi.groundColor.set('#6e6450').lerp(new THREE.Color('#8a6a45'), 1 - dayK).multiplyScalar(0.55 + dayK * 0.45);

    // fog closes in with rain
    this.fog.color.copy(hor);
    const far = this.quality.far * 128;
    // a soft morning mist from dawn till about 8 AM on calm days
    const mist = THREE.MathUtils.smoothstep(phase, 0.2, 0.25) * (1 - THREE.MathUtils.smoothstep(phase, 0.29, 0.34)) * (1 - w.rain) * 0.72;
    this.mist = mist;
    this.fog.far = far * (1 - w.rain * 0.45) * (1 - mist) + 40;
    this.fog.near = this.fog.far * (0.3 - w.rain * 0.2) * (1 - mist * 0.8);
    if (mist > 0.01) this.fog.color.lerp(this.tmpMist || (this.tmpMist = new THREE.Color('#e9e4d8')), mist * 0.8);
    this.sky.position.copy(camPos);

    // water
    this.water.position.set(Math.round(camPos.x / 8) * 8, w.water - 0.02, Math.round(camPos.z / 8) * 8);
    this.waterNormal.offset.set(timeMs * 0.000006, timeMs * 0.000004);
    const wc = new THREE.Color('#2f7f93').lerp(new THREE.Color('#556b5a'), storm * 0.7).multiplyScalar(0.35 + dayK * 0.65);
    this.waterMat.color.copy(wc);
    this.waterMat.specular.set(sh > -0.05 ? '#d8f0ff' : '#4a5a7a').multiplyScalar(1 - w.cloud * 0.7);

    // rain
    this.rainMat.uniforms.time.value = timeMs / 1000;
    this.rainMat.uniforms.cam.value.copy(camPos);
    this.rainMat.uniforms.amount.value = w.rain;
    this.rainMat.uniforms.wind.value.set(Math.cos(w.wind) * w.windStrength * 8, Math.sin(w.wind) * w.windStrength * 8);
    this.rainMat.uniforms.color.value.set('#c8d6e5').multiplyScalar(0.3 + dayK * 0.7);
    this.rain.visible = w.rain > 0.01;
    // rainbow: after real rain, once it has stopped and the sun is up
    if (!this.rainbow && this.scene) this.makeRainbow();
    if (this.rainbow) {
      if (w.rain > 0.25) this.wetK = 1;
      else this.wetK = Math.max(0, this.wetK - (dt || 0.016) / 200);
      const k = this.wetK * THREE.MathUtils.smoothstep(0.12 - w.rain, 0, 0.12) * THREE.MathUtils.smoothstep(sh, 0.05, 0.25) * (1 - THREE.MathUtils.smoothstep(sh, 0.6, 0.85)) * (1 - w.cloud * 0.6);
      this.rainbow.visible = k > 0.02;
      if (this.rainbow.visible) {
        const anti = new THREE.Vector3(-sd.x, 0, -sd.z).normalize();
        const R = 1300;
        this.rainbow.position.copy(camPos).addScaledVector(anti, 1600);
        this.rainbow.position.y = camPos.y - R * Math.min(0.8, sd.y * 1.2);
        this.rainbow.scale.setScalar(R);
        this.rainbow.lookAt(camPos.x, this.rainbow.position.y, camPos.z);
        this.rainbow.material.uniforms.strength.value = k;
      }
    }
    void dt;
    return w;
  }
}
