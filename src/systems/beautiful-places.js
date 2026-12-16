// Surface sampler for the living structures. All curves use local coordinates.
// The two materials of each tier share one phase, including through LOD changes.
import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

const TAU = 2 * Math.PI;
let seed = 0x5348454c;
export const grow = (build) => withoutGlobalRandom(build, ++seed);

export function mix(a, b, amount) {
  const t = Math.max(0, Math.min(1, amount));
  const channel = (shift) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export function surfaceBuilder(density = 1) {
  const xyz = [],
    rgb = [],
    indices = [];
  const color = new THREE.Color();
  const samples = (n, min) => Math.max(min, Math.round(n * density));
  function surface(fn, tint, rows, cols, closed) {
    const first = xyz.length / 3;
    const stride = closed ? cols : cols + 1;
    for (let i = 0; i <= rows; ++i) {
      for (let j = 0; j < stride; ++j) {
        const t = i / rows,
          v = j / cols;
        const p = fn(t, v);
        xyz.push(p[0], p[1], p[2]);
        color.setHex(typeof tint === 'function' ? tint(t, v) : tint);
        rgb.push(color.r, color.g, color.b);
        if (i === rows || j === cols) continue;
        const a = first + i * stride + j,
          b = first + i * stride + ((j + 1) % stride);
        indices.push(a, b, a + stride, b, b + stride, a + stride);
      }
    }
  }
  function sheet(fn, tint, rows = 22, cols = 10) {
    surface(fn, tint, samples(rows, 3), samples(cols, 2), false);
  }
  function pearl([x, y, z], [rx, ry, rz], tint, segments = 12) {
    surface(
      (t, v) => {
        const a = v * TAU,
          h = Math.sin(t * Math.PI);
        return [x + rx * h * Math.cos(a), y + ry * Math.cos(Math.PI * t), z + rz * h * Math.sin(a)];
      },
      tint,
      samples(segments * 0.65, 4),
      samples(segments, 6),
      true,
    );
  }
  function tube(path, radius, tint, steps = 24, sides = 7) {
    const rows = samples(steps, 4);
    const line = Array.from({ length: rows + 1 }, (_, i) => new THREE.Vector3(...path(i / rows)));
    const tangent = new THREE.Vector3(),
      normal = new THREE.Vector3(),
      binormal = new THREE.Vector3();
    // Transport a normal along the curve so tight curls don't flip over.
    surface(
      (t, v) => {
        const i = Math.round(t * rows);
        if (v === 0) {
          tangent.subVectors(line[Math.min(rows, i + 1)], line[Math.max(0, i - 1)]).normalize();
          if (!i || Math.abs(normal.dot(tangent)) > 0.999) {
            if (Math.abs(tangent.y) < 0.9) normal.set(0, 1, 0);
            else normal.set(1, 0, 0);
          }
          binormal.crossVectors(tangent, normal).normalize();
          normal.crossVectors(binormal, tangent);
        }
        const r = typeof radius === 'function' ? radius(t) : radius;
        const x = r * Math.cos(TAU * v),
          y = r * Math.sin(TAU * v);
        const p = line[i];
        return [
          p.x + x * normal.x + y * binormal.x,
          p.y + x * normal.y + y * binormal.y,
          p.z + x * normal.z + y * binormal.z,
        ];
      },
      tint,
      rows,
      samples(sides, 3),
      true,
    );
  }
  function geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  return { sheet, tube, pearl, geometry, mix };
}

function tissue(uniforms, luminous) {
  const mat = new THREE.MeshStandardMaterial({
    color: luminous ? 0xd3c1b7 : 0xb1a7c3,
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: luminous ? 0.27 : 0.39,
    metalness: 0.18,
  });
  mat.customProgramCacheKey = () => 'beautiful-places-v1';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uLuminous: { value: luminous ? 1 : 0 } });
    // Distort both layers in the same local frame. Rotating each cross
    // section around Z keeps the gate's transit radius exactly constant.
    shader.vertexShader =
      `
      uniform float uTime, uUnit, uBend;
      varying float vCurrent;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 p = position / uUnit;
      float phase = dot(p,vec3(3.1,4.7,2.6)) + length(p) * 2.1;
      float turn = uBend * sin(uTime * 1.19 - phase * .42);
      transformed.xy = mat2(cos(turn),sin(turn),-sin(turn),cos(turn)) * transformed.xy;
      vCurrent = .5 + .5 * sin(phase - uTime * 2.2);
    `,
      );
    shader.fragmentShader =
      `
      uniform float uPower, uLuminous;
      varying float vCurrent;
    ` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      float rim = pow(max(0., 1.0 - abs(dot(normal, normalize(vViewPosition)))), 3.0);
      float pulse = pow(max(0., vCurrent), 5.);
      vec3 sheen = mix(vec3(.47,.32,.73),vec3(.24,.97,1.), vCurrent);
      totalEmissiveRadiance = uPower * (diffuseColor.rgb * (.055 + uLuminous * (.69 + 1.68*pulse))
        + sheen * rim * (.12 + .23*pulse));
    `,
      );
  };
  return mat;
}

export function growPlace(name, sculpt, radius, bend = 0.046) {
  const group = new THREE.Group();
  group.name = name;
  const power = { value: 1 };
  const uniforms = { uTime: { value: 0 }, uUnit: { value: radius }, uPower: power, uBend: { value: bend } };
  const shell = tissue(uniforms, false),
    light = tissue(uniforms, true);
  function tier(level, density) {
    const node = new THREE.Group();
    node.userData.fieldTier = level;
    const body = surfaceBuilder(density);
    body.glow = surfaceBuilder(density);
    sculpt(body);
    for (const [builder, mat] of [
      [body, shell],
      [body.glow, light],
    ]) {
      const mesh = new THREE.Mesh(builder.geometry(), mat);
      mesh.name = mat === shell ? 'Nacre' : 'Photophores';
      node.add(mesh);
    }
    group.add(node);
    return node;
  }
  const near = tier(0, 1),
    far = tier(1, 0.36);
  far.visible = false;
  const center = new THREE.Vector3(),
    eye = new THREE.Vector3();
  function updateLod(camera) {
    if (!camera?.isPerspectiveCamera) return;
    group.getWorldPosition(center);
    camera.getWorldPosition(eye);
    const span = radius * group.matrixWorld.getMaxScaleOnAxis();
    const distance = (eye.distanceTo(center) * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
    near.visible = distance < span * (near.visible ? 6 : 5);
    far.visible = !near.visible;
  }
  function animate(elapsed, reducedMotion) {
    if (!reducedMotion && Number.isFinite(elapsed)) uniforms.uTime.value = elapsed;
  }
  return { group, near, power, uniforms, animate, updateLod };
}
