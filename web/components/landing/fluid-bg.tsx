"use client";

import { useEffect, useRef } from "react";

/**
 * "Where it lands", in liquid. A glowing body of ink rises from the bottom in the shape of a
 * bell curve (the crowd's forecast): its peak drifts the way a price does, and it breathes
 * wider and narrower (Calm and Wild). Every few seconds a bright droplet (the price) falls and
 * lands on the curve, sending ripples out across the surface. The pointer pulls the curve's
 * centre toward you, like a Higher or Lower trade. Blue wisps rise off the surface.
 *
 * A single fragment shader. Kept light: rendered at a fraction of display resolution (the look
 * is soft), 30fps, paused off-screen. Reduced motion: one still frame. No WebGL: nothing drawn.
 */

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uPull; // -1..1 from the pointer
uniform float uCeil; // highest the liquid may reach (fraction from the bottom): just below the buttons

float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

const float PERIOD = 5.5; // seconds between price drops

// The bell: centre drifts like a price and follows the pointer; width breathes (Calm / Wild).
float bellMu(float t) { return 0.5 + 0.1 * sin(t * 0.11) + 0.06 * sin(t * 0.27 + 1.3) + uPull * 0.14; }
float bellSigma(float t) { return 0.13 + 0.045 * sin(t * 0.19 + 0.7); }
// Height of the bell's surface at x (narrower bells stand taller, like a real distribution).
// Capped by uCeil, so even the narrowest bell stays below the buttons on any screen size.
float bellY(float x, float mu, float sg) {
  float base = min(0.1, uCeil * 0.4);
  float amp = min(0.21 * min(0.13 / sg, 1.2), max(uCeil - base, 0.04));
  return base + amp * exp(-pow(x - mu, 2.0) / (2.0 * sg * sg));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes; // y = 0 at the bottom
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y) * 1.8;
  float t = uTime;
  float ft = t * 0.09;

  // Boiling: a soft domain warp flowing upward.
  vec2 q = vec2(fbm(p + vec2(0.0, -ft)), fbm(p + vec2(5.2, 1.3 - ft)));
  vec2 r = vec2(fbm(p + 2.2 * q + vec2(1.7 + ft * 0.3, 9.2 - ft)), fbm(p + 2.2 * q + vec2(8.3, 2.8 - ft)));
  float f = fbm(p + 2.0 * r);

  // The surface: the bell, roughened by the boil.
  float mu = bellMu(t);
  float sg = bellSigma(t);
  float surface = bellY(uv.x, mu, sg) + (r.x - 0.5) * 0.08 + (f - 0.5) * 0.05;

  // The price drop: one droplet per period, landing somewhere under the bell.
  float k = floor(t / PERIOD);
  float ph = fract(t / PERIOD);
  float dx = mu + (hash1(k) - 0.5) * sg * 2.2;
  float landY = bellY(dx, mu, sg);
  float fall = 0.3; // fraction of the period spent falling
  float glow = 0.0;
  if (ph < fall) {
    // Falling, accelerating, with a short trail.
    float u = ph / fall;
    float dy = mix(1.08, landY, u * u);
    vec2 d = vec2((uv.x - dx) * aspect, uv.y - dy);
    float head = exp(-dot(d, d) / 0.00008);
    float trail = exp(-pow(d.x, 2.0) / 0.00004) * smoothstep(0.0, 0.01, d.y) * exp(-d.y / 0.07);
    glow = head * 1.2 + trail * 0.45;
  } else {
    // Landed: rings spread out along the surface and fade; a brief flash where it hit.
    float u = (ph - fall) / (1.0 - fall);
    float dist = abs(uv.x - dx) * aspect;
    float front = u * 0.55;
    float ring = sin((dist - front) * 60.0) * exp(-pow(dist - front, 2.0) / 0.008) * (1.0 - u);
    surface += ring * 0.02;
    vec2 d = vec2((uv.x - dx) * aspect, uv.y - landY);
    glow = exp(-dot(d, d) / (0.0015 + u * 0.012)) * pow(1.0 - u, 2.0) * 1.1;
  }

  float body = smoothstep(surface + 0.03, surface - 0.03, uv.y);
  float depth = clamp((surface - uv.y) / max(surface, 0.05), 0.0, 1.0); // 0 at the surface, 1 at the floor
  float rim = exp(-pow((uv.y - surface) / 0.018, 2.0)); // the lit edge of the surface
  float crest = exp(-pow((uv.y - surface) / 0.006, 2.0)); // a thin highlight right on the edge

  // Wisps: blue curls rising off the surface, fading with height.
  float wisp = smoothstep(0.48, 0.7, f) * smoothstep(surface + 0.34, surface, uv.y);

  vec3 bg = vec3(0.039);
  vec3 cyan = vec3(0.74, 0.64, 1.0);    // brand-light, at the lit surface
  vec3 blue = vec3(0.47, 0.30, 1.0);   // brand, just below it
  vec3 indigo = vec3(0.17, 0.07, 0.40);  // deep, toward the floor
  vec3 liquid = mix(cyan, blue, smoothstep(0.0, 0.3, depth));
  liquid = mix(liquid, indigo, smoothstep(0.3, 1.0, depth));

  vec3 col = mix(bg, blue * 0.8, wisp * 0.75);
  col = mix(col, liquid, body);
  col += vec3(0.78, 0.68, 1.0) * rim * 0.3 * body;
  col += vec3(0.90, 0.84, 1.0) * crest * 0.42;
  col += vec3(0.94, 0.90, 1.0) * glow;
  gl_FragColor = vec4(col, 1.0);
}`;

const VERT = `attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
const SCALE = 0.45; // render resolution relative to CSS pixels (the look is soft)
const FPS = 30;

export function FluidBg({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!canvas || !gl) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uPull = gl.getUniformLocation(prog, "uPull");
    const uCeil = gl.getUniformLocation(prog, "uCeil");

    let raf = 0;
    let last = 0;
    let visible = false;
    let pull = 0;
    let pullTarget = 0;
    let ceil = 0.36;
    const t0 = performance.now();

    const draw = (now: number) => {
      pull += (pullTarget - pull) * 0.05;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      // Start mid-loop so the first frame already shows a formed curve and a falling drop.
      gl.uniform1f(uTime, 40.5 + (reduce ? 0 : (now - t0) / 1000));
      gl.uniform1f(uPull, pull);
      gl.uniform1f(uCeil, ceil);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 1000 / FPS) return;
      last = now;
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
    // How high the liquid may rise: up to a little below the element marked data-fluid-ceiling
    // (the hero's buttons), measured so the peak never runs into them on any screen size.
    const area = canvas.closest("section") ?? canvas;
    const ceilingEl = area.querySelector<HTMLElement>("[data-fluid-ceiling]");
    const measureCeil = () => {
      const r = area.getBoundingClientRect();
      if (!ceilingEl || !r.height) return;
      const room = r.bottom - ceilingEl.getBoundingClientRect().bottom - 28; // keep a gap under the buttons
      ceil = Math.max(0.08, Math.min(0.36, room / r.height));
    };

    const resize = () => {
      measureCeil();
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      canvas.width = Math.max(64, Math.round(rect.width * SCALE));
      canvas.height = Math.max(64, Math.round(rect.height * SCALE));
      draw(performance.now());
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pullTarget = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
    };
    const onLeave = () => {
      pullTarget = 0;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (ceilingEl) ro.observe(ceilingEl);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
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
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden />;
}
