#version 300 es
// The one motion renderer. The desktop editor, the MP4 export and the Android
// wallpaper service all compile this file, so they cannot drift apart.
//
// Everything here is periodic in u_phase: layers only ever complete whole
// cycles per loop, which is what makes the loop seamless.
//
// Positions are "p space": picture uv with x multiplied by the aspect ratio,
// so one unit is the picture height in both axes.
precision highp float;
precision highp int;

const int MAX_LAYERS = 8;
const float TAU = 6.283185307179586;

const int FLOW = 0;
const int SWAY = 1;
const int RIPPLE = 2;
const int FLOAT = 3;
const int BREATHE = 4;
const int GLOW = 5;
const int BLINK = 6;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_image;
uniform sampler2D u_masksA; // layers 0-3 in rgba
uniform sampler2D u_masksB; // layers 4-7 in rgba
uniform float u_aspect;
uniform float u_lod;
uniform float u_phase; // 0..1 across the loop
uniform int u_count;
uniform int u_kind[MAX_LAYERS];
uniform vec2 u_dir[MAX_LAYERS];
uniform vec4 u_motion[MAX_LAYERS]; // amplitude, cycles, detail, offset
uniform vec4 u_extra[MAX_LAYERS];  // breathe: centre.xy  blink: lid rgb, half width
uniform vec2 u_span[MAX_LAYERS];   // blink: top and bottom of the selection

uint hash(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  return v.x ^ (v.x >> 16u);
}

float corner(ivec2 c) {
  return float(hash(uvec2(c + 4096)) & 0xffffu) / 65535.0;
}

// Smooth value noise, 0..1. Integer hashing keeps it identical on every GPU.
float noise(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(corner(i), corner(i + ivec2(1, 0)), f.x),
    mix(corner(i + ivec2(0, 1)), corner(i + ivec2(1, 1)), f.x),
    f.y);
}

vec3 picture(vec2 p) {
  return textureLod(u_image, vec2(p.x / u_aspect, p.y), u_lod).rgb;
}

void readMasks(vec2 p, out float m[MAX_LAYERS]) {
  vec2 uv = vec2(p.x / u_aspect, p.y);
  vec4 a = textureLod(u_masksA, uv, 0.0);
  vec4 b = u_count > 4 ? textureLod(u_masksB, uv, 0.0) : vec4(0.0);
  m[0] = a.r; m[1] = a.g; m[2] = a.b; m[3] = a.a;
  m[4] = b.r; m[5] = b.g; m[6] = b.b; m[7] = b.a;
}

void main() {
  vec2 p = vec2(v_uv.x * u_aspect, v_uv.y);
  float mask[MAX_LAYERS];
  readMasks(p, mask);

  // 1. Layers that move content add up into one displacement.
  vec2 shift = vec2(0.0);
  for (int i = 0; i < u_count; i++) {
    float m = mask[i];
    if (m <= 0.0) continue;
    vec2 dir = u_dir[i];
    vec2 across = vec2(-dir.y, dir.x);
    float amp = u_motion[i].x;
    float turn = u_motion[i].y * u_phase;
    float detail = u_motion[i].z;
    float offset = u_motion[i].w;
    if (u_kind[i] == SWAY) {
      float wave = 0.4 * detail * dot(p, across) + noise(p * detail) + offset;
      float s = sin(TAU * (turn - wave)) + 0.35 * sin(TAU * (2.0 * turn - 1.7 * wave));
      shift += dir * (amp * m * s / 1.35);
    } else if (u_kind[i] == RIPPLE) {
      vec2 d2 = normalize(dir + 0.9 * across);
      float bend = 0.5 * noise(p * detail * 0.3);
      float s1 = sin(TAU * (dot(p, dir) * detail + bend - turn + offset));
      float s2 = sin(TAU * (dot(p, d2) * detail * 1.31 - bend + turn));
      shift += (dir * s1 + d2 * s2 * 0.6) * (amp * m / 1.6);
    } else if (u_kind[i] == FLOAT) {
      float a = TAU * (turn + offset);
      shift += (dir * sin(a) + across * 0.22 * sin(2.0 * a)) * (amp * m);
    } else if (u_kind[i] == BREATHE) {
      shift += (p - u_extra[i].xy) * (amp * m * sin(TAU * (turn + offset)));
    }
  }
  vec2 q = p - shift;
  vec3 color = picture(q);

  // The remaining layers follow the content they were painted on.
  if (shift != vec2(0.0)) readMasks(q, mask);

  // 2. Flow: two copies drift half a cycle apart and crossfade, so the drift
  //    never ends. Overlapping flows blend by weight, continuous at any edge.
  vec3 flowSum = vec3(0.0);
  float flowWeight = 0.0;
  for (int i = 0; i < u_count; i++) {
    float m = mask[i];
    if (u_kind[i] != FLOW || m <= 0.0) continue;
    float detail = u_motion[i].z;
    float bend = (noise(q * 5.0 + 17.0) - 0.5) * detail;
    vec2 dir = u_dir[i] * cos(bend) + vec2(-u_dir[i].y, u_dir[i].x) * sin(bend);
    vec2 travel = dir * (u_motion[i].x * m);
    float t = u_motion[i].y * u_phase + noise(q * 2.5) * 0.7;
    float t1 = fract(t);
    float t2 = fract(t + 0.5);
    vec3 a = picture(q - travel * (t1 - 0.5));
    vec3 b = picture(q - travel * (t2 - 0.5));
    flowSum += mix(b, a, 1.0 - abs(2.0 * t1 - 1.0)) * m;
    flowWeight += m;
  }
  if (flowWeight > 0.0) color = flowSum / flowWeight;

  // 3. Light and lids.
  for (int i = 0; i < u_count; i++) {
    float m = mask[i];
    if (m <= 0.0) continue;
    if (u_kind[i] == GLOW) {
      float scatter = noise(q * u_motion[i].z) * 2.0;
      float s = sin(TAU * (u_motion[i].y * u_phase + scatter + u_motion[i].w));
      float light = smoothstep(0.1, 0.65, dot(color, vec3(0.2126, 0.7152, 0.0722)));
      color *= 1.0 + u_motion[i].x * m * s * mix(0.3, 0.7, light);
    } else if (u_kind[i] == BLINK) {
      float t = fract(u_motion[i].y * u_phase + u_motion[i].w);
      float w = u_extra[i].w;
      float shut = (1.0 - smoothstep(0.3 * w, w, abs(t - 0.5))) * u_motion[i].x;
      float lid = mix(u_span[i].x, u_span[i].y, shut);
      float soft = 0.0015;
      float covered = shut > 0.0 ? 1.0 - smoothstep(lid - soft, lid + soft, q.y) : 0.0;
      color = mix(color, u_extra[i].rgb, covered * m);
    }
  }

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
