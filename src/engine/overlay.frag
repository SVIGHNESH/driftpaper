#version 300 es
// Pencil hatching over the selected layer's region. Editor only.
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_masksA;
uniform sampler2D u_masksB;
uniform int u_layer;
uniform vec3 u_ink;
uniform float u_alpha;
uniform float u_hatch; // device pixels between hatch lines
void main() {
  vec4 t = u_layer < 4 ? texture(u_masksA, v_uv) : texture(u_masksB, v_uv);
  float m = t[u_layer & 3];
  float d = fract((gl_FragCoord.x + gl_FragCoord.y) / u_hatch);
  float line = smoothstep(0.0, 0.18, d) * (1.0 - smoothstep(0.32, 0.5, d));
  float a = u_alpha * m * mix(0.22, 0.85, line);
  fragColor = vec4(u_ink * a, a);
}
