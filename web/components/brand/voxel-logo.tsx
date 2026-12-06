"use client";

import { useEffect, useRef, useState } from "react";
import { bandOf, LOGO_BANDS, LOGO_PIXELS, Mark } from "./mark";

/**
 * The Trail logo as a 3D object: every logo pixel is a glossy cube in its band colour, slightly
 * gapped so it still reads as pixel art. Raw WebGL2, one cube mesh drawn once per pixel
 * (instanced). It slowly sways, the pointer tilts it, and the loose trail cubes drift away from
 * their bars and shrink back, so the two sides keep spreading apart.
 *
 * Hero brand moment: the cubes fly in from depth once on first view. Paused off-screen; reduced
 * motion draws one still frame; no WebGL2 falls back to the flat pixel mark.
 */

const VERT = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
in vec4 aInst;   // xyz: cube centre, w: scale
in vec3 aColor;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vN;
out vec3 vColor;
out vec3 vWorld;
void main() {
  vec3 world = (uModel * vec4(aPos * aInst.w + aInst.xyz, 1.0)).xyz;
  vWorld = world;
  vN = mat3(uModel) * aNormal;
  vColor = aColor;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vColor;
in vec3 vWorld;
uniform vec3 uCam;
out vec4 outColor;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vWorld);
  vec3 L = normalize(vec3(-0.45, 0.75, 0.65));
  float diff = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 56.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 c = vColor * (0.22 + 0.9 * diff) + vec3(1.0) * spec * 0.55 + vec3(0.36, 0.82, 1.0) * rim * 0.45;
  outColor = vec4(c, 1.0);
}`;

// A unit cube: 6 faces, 2 triangles each, with flat normals.
function cube(): Float32Array {
  const faces: [number[], number[][]][] = [
    [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
    [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
    [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
    [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
    [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  ];
  const out: number[] = [];
  for (const [n, q] of faces) {
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(q[i][0] * 0.5, q[i][1] * 0.5, q[i][2] * 0.5, n[0], n[1], n[2]);
  }
  return new Float32Array(out);
}

// Column-major 4x4 helpers.
type M = Float32Array;
const mul = (a: M, b: M): M => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const perspective = (fov: number, aspect: number, near: number, far: number): M => {
  const f = 1 / Math.tan(fov / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect;
  o[5] = f;
  o[10] = (far + near) / (near - far);
  o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
};
const translate = (x: number, y: number, z: number): M => {
  const o = new Float32Array(16);
  o[0] = o[5] = o[10] = o[15] = 1;
  o[12] = x;
  o[13] = y;
  o[14] = z;
  return o;
};
const rotX = (a: number): M => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};
const rotY = (a: number): M => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// Deterministic per-cube randomness (no Math.random in render paths).
const rand = (n: number) => (Math.imul(n + 1, 2654435761) >>> 0) / 4294967296;

const GAP = 0.9; // cube size relative to the grid: a thin gap keeps the pixel look
const DIST = 34; // camera distance
const INTRO_MS = 1400;
const DRIFT_S = 3.4;

export function VoxelLogo({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) {
      setFallback(true);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link");
    } catch {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);

    // Geometry.
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const mesh = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    const aNormal = gl.getAttribLocation(prog, "aNormal");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(aNormal);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);

    // Instances: one cube per logo pixel, centred on the grid.
    const N = LOGO_PIXELS.length;
    const base = LOGO_PIXELS.map((p) => ({ x: p.c - 7.5, y: 7.5 - p.r, loose: !!p.loose, away: p.r < 8 ? -1 : 1 }));
    const inst = new Float32Array(N * 4);
    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
    const aInst = gl.getAttribLocation(prog, "aInst");
    gl.enableVertexAttribArray(aInst);
    gl.vertexAttribPointer(aInst, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(aInst, 1);
    const colors = new Float32Array(LOGO_PIXELS.flatMap((p) => hex(LOGO_BANDS[bandOf(p)])));
    const colBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    const aColor = gl.getAttribLocation(prog, "aColor");
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(aColor, 1);

    const uModel = gl.getUniformLocation(prog, "uModel");
    const uViewProj = gl.getUniformLocation(prog, "uViewProj");
    const uCam = gl.getUniformLocation(prog, "uCam");
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    let raf = 0;
    let visible = false;
    let shownAt: number | null = null;
    const tilt = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };

    const draw = (now: number) => {
      const t = now / 1000;
      const intro = reduce ? 1 : shownAt === null ? 0 : Math.min(1, (now - shownAt) / INTRO_MS);
      for (let i = 0; i < N; i++) {
        const b = base[i];
        // Entrance: each cube flies in from depth with its own delay, easing out.
        const local = reduce ? 1 : Math.min(1, Math.max(0, (intro * 1.5 - rand(i) * 0.5) / 1));
        const e = 1 - (1 - local) ** 3;
        let x = b.x;
        let s = GAP * e;
        if (b.loose && !reduce && intro >= 1) {
          // Drift away from the bar by up to one cube and shrink, then come back.
          const u = (t / DRIFT_S + rand(i + 50)) % 1;
          x += b.away * 1.1 * u;
          s = GAP * (1 - u * 0.75);
        }
        inst[i * 4] = x;
        inst[i * 4 + 1] = b.y;
        inst[i * 4 + 2] = (1 - e) * -14 + (rand(i + 9) - 0.5) * (1 - e) * 6;
        inst[i * 4 + 3] = s;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst);

      // Slow sway, plus the pointer's tilt (eased).
      tilt.x += (target.x - tilt.x) * 0.06;
      tilt.y += (target.y - tilt.y) * 0.06;
      const yaw = (reduce ? -0.35 : Math.sin(t * 0.35) * 0.42) + tilt.x * 0.5;
      const pitch = -0.18 + tilt.y * 0.35;
      const model = mul(rotX(pitch), rotY(yaw));
      const aspect = canvas.width / Math.max(1, canvas.height);
      const viewProj = mul(perspective(0.5, aspect, 0.1, 200), translate(0, 0, -DIST));
      gl.uniformMatrix4fv(uModel, false, model);
      gl.uniformMatrix4fv(uViewProj, false, viewProj);
      gl.uniform3f(uCam, 0, 0, DIST);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, N);
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      draw(now);
    };
    const start = () => {
      if (reduce || raf || !visible) return;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      draw(performance.now());
    };

    const area = canvas.closest("section") ?? canvas;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      target.x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
      target.y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        if (shownAt === null) shownAt = performance.now();
        start();
      } else stop();
    });
    io.observe(canvas);
    area.addEventListener("pointermove", onMove as EventListener);
    area.addEventListener("pointerleave", onLeave);
    resize();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      area.removeEventListener("pointermove", onMove as EventListener);
      area.removeEventListener("pointerleave", onLeave);
      // Free GPU objects, but keep the context (StrictMode re-runs this effect).
      gl.deleteBuffer(mesh);
      gl.deleteBuffer(instBuf);
      gl.deleteBuffer(colBuf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    };
  }, []);

  if (fallback) return <Mark className={className} />;
  return <canvas ref={ref} className={className} aria-hidden />;
}
