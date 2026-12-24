#version 300 es
// Draws the picture as one quad. u_view maps picture uv (y down) to clip space.
precision highp float;
uniform vec4 u_view; // scale.xy, offset.xy
out vec2 v_uv;
void main() {
  vec2 uv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  v_uv = uv;
  gl_Position = vec4(uv * u_view.xy + u_view.zw, 0.0, 1.0);
}
