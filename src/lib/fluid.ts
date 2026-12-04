// draws the beaker water with webgl2. every particle gets splatted as a soft blob into a half res
// density texture, that gets blurred, then the screen pass cuts it off at a threshold so it's one
// smooth body of water with a crisp edge instead of a pile of balls. fast ones get stretched along
// where theyre going so a falling stream stays a stream instead of a line of dots.
// the blur's what makes the surface smooth, but it also smears a drop on its own away to nothing,
// so the unblurred one gets cut off too, but only away from the big water. near it every particle
// pokes its own bump out of the surface

const RES = 0.5; // density texture vs css px
// density texture goes this far past every page edge. points get culled once their centre is
// off screen, so without it the pour stream and the drain drop thin out right at the edges
const PAD = 40; // css px
export const KERNEL = 2.5; // blob radius / particle radius. bigger = blobbier
const BLUR = 0.45; // blur sigma vs the blob radius, so its the same on any screen
const WIDE = 2; // and this much more sideways. still water's flat so it irons out the particle bumps
const EDGE = 0.55; // density where the surface is. the inside's ~2.2
const DROP = 0.5; // same for the unblurred one, a drop on its own peaks at 1
const STRETCH = 1.5 / 60; // blob gets this many seconds of its movement longer
const LONGEST = 4; // times its normal length
const ALONE = [0.35, 0.55]; // average density a blob radius around where drops stop counting
const BAND = 3; // css px, the light band along the top and sides + the dark one underneath
const ALPHA = 0.95; // see through a tiny bit

// fullscreen triangle off gl_VertexID, no buffers needed
const quad = `#version 300 es
void main() {
	vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
	gl_Position = vec4(p, 0.0, 1.0);
}`;

// the glass, for the splat + blur so neither goes through it. otherwise water pressed against the
// floor or a wall paints its blob out the other side, and the blur smears the inside out past the
// walls + thins it out next to them. thats the walls, the floor and the lips. the open top's fine
const glassCode = `
uniform vec2 page; // css px
uniform vec4 glass; // inside of the beaker, left top right bottom css px. bottom = where the round corners start
uniform float floor; // outside of the bottom, css px
uniform float lip; // how far the lips stick out past the walls at the top, css px
const float PAD = ${PAD.toFixed(1)};
vec2 css(vec2 uv) {
	vec2 p = uv * (page + 2.0 * PAD) - PAD;
	return vec2(p.x, page.y - p.y);
}
bool inGlass(vec2 p) {
	if (p.y < glass.y) return false;
	// round bottom corners start at glass.w. the box goes up past the rim so the top ones aren't round
	float bend = floor - glass.w;
	vec2 hs = vec2(glass.z - glass.x, floor - glass.y + bend) / 2.0;
	vec2 q = abs(p - vec2(glass.x, glass.y - bend) - hs) - hs + bend;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) < bend;
}
bool blocked(vec2 a, vec2 b) {
	bool ia = inGlass(a);
	if (ia != inGlass(b)) {
		vec2 o = ia ? b : a;
		return !(o.y < glass.y && o.x > glass.x && o.x < glass.z);
	}
	if ((a.y < glass.y) == (b.y < glass.y)) return false;
	return a.x > glass.x - lip && a.x < glass.z + lip && !(a.x > glass.x && a.x < glass.z);
}`;

// css px in, flip y so the top of the page is the top of the texture
const splatVert = `#version 300 es
in vec4 a; // x, y in css px, velocity in css px/s
uniform vec2 size; // page css px + PAD both sides
uniform float point; // blob diameter in texels
uniform float blob; // blob radius in css px
out vec2 dir;
out float stretch;
flat out vec2 centre;
const float PAD = ${PAD.toFixed(1)};
void main() {
	vec2 p = (a.xy + PAD) / size;
	gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
	float v = length(a.zw);
	stretch = 1.0 + min(v * ${STRETCH.toFixed(5)} / blob, ${LONGEST.toFixed(1)} - 1.0);
	dir = v > 0.0 ? a.zw / v : vec2(1.0, 0.0);
	gl_PointSize = point * stretch;
	centre = a.xy;
}`;

const splatFrag = `#version 300 es
precision highp float;
in vec2 dir;
in float stretch;
flat in vec2 centre;
uniform vec2 grid; // texels
out vec4 o;
${glassCode}
void main() {
	if (blocked(centre, css(gl_FragCoord.xy / grid))) discard;
	// (point coords go down like the page)
	vec2 q = (gl_PointCoord * 2.0 - 1.0) * stretch;
	float along = dot(q, dir) / stretch;
	float across = dot(q, vec2(-dir.y, dir.x));
	float r = along * along + across * across;
	if (r >= 1.0) discard;
	float w = (1.0 - r) * (1.0 - r) * (1.0 - r);
	o = vec4(w, 0.0, 0.0, 0.0);
}`;

const blurFrag = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 dir; // a third of sigma along x or y, in uv
out vec4 o;
${glassCode}
void main() {
	vec2 uv = gl_FragCoord.xy / vec2(textureSize(tex, 0));
	vec2 here = css(uv);
	vec4 sum = vec4(0.0);
	float total = 0.0;
	// taps a third of sigma apart out to 2.7 sigma, whatever size it is
	for (int i = -8; i <= 8; i++) {
		vec2 at = uv + dir * float(i);
		if (blocked(here, css(at))) continue;
		float w = exp(-float(i * i) / 18.0);
		sum += texture(tex, at) * w;
		total += w;
	}
	o = sum / total;
}`;

const showFrag = `#version 300 es
precision highp float;
uniform sampler2D tex; // blurred
uniform sampler2D raw; // not
uniform vec2 screen; // canvas px
uniform vec2 page; // css px
uniform float dpr;
uniform vec3 color;
uniform vec4 drain; // centre x y, radius x y, all css px from the top left
uniform float blob; // css px
out vec4 o;

const float EDGE = ${EDGE.toFixed(3)};
const float DROP = ${DROP.toFixed(3)};
const float BAND = ${BAND.toFixed(1)};
const vec2 ALONE = vec2(${ALONE.map((v) => v.toFixed(3)).join(', ')});
const float ALPHA = ${ALPHA.toFixed(3)};
const float PAD = ${PAD.toFixed(1)};

// 1 if theres no water at uv, either kind
float dry(vec2 uv, float aa) {
	return 1.0 - max(smoothstep(EDGE - aa, EDGE + aa, texture(tex, uv).r),
		smoothstep(DROP - aa, DROP + aa, texture(raw, uv).r));
}

void main() {
	// both bottom up so no flip here, just skip the padding
	vec2 uv = (gl_FragCoord.xy / screen * page + PAD) / (page + 2.0 * PAD);
	float d = texture(tex, uv).r;
	// drops on their own have barely anything round them
	float around = 0.0;
	for (int i = 0; i < 8; i++) {
		float k = float(i) * 0.785398;
		around += texture(tex, uv + vec2(cos(k), sin(k)) * blob / (page + 2.0 * PAD)).r;
	}
	float alone = 1.0 - smoothstep(ALONE.x, ALONE.y, around / 8.0);
	float r = texture(raw, uv).r * alone;

	// surface: fwidth keeps the edge about 1px soft whatever the zoom
	float aa = max(fwidth(d), 1e-4);
	float ar = max(fwidth(r), 1e-4);
	float water = max(smoothstep(EDGE - aa, EDGE + aa, d), smoothstep(DROP - ar, DROP + ar, r));

	// cartoon: one flat colour, lighter where theres air just above or beside, a bit darker where
	// its just under. by whats there not how thick it is, or the inside lit up wherever the
	// stream pushed the water apart
	vec2 s = BAND / (page + 2.0 * PAD); // uv goes up
	float top = max(max(dry(uv + vec2(0.0, s.y), aa), dry(uv + vec2(s.x, 0.0), aa)),
		max(dry(uv - vec2(s.x, 0.0), aa), max(dry(uv + s * 0.7, aa), dry(uv + vec2(-s.x, s.y) * 0.7, aa))));
	float under = max(dry(uv - vec2(0.0, s.y), aa), max(dry(uv - s * 0.7, aa), dry(uv - vec2(-s.x, s.y) * 0.7, aa)));
	vec3 c = color;
	c = mix(c, c * 0.8, under * (1.0 - top));
	c = mix(c, vec3(1.0), top * 0.5);

	float a = water * ALPHA;

	// drain hole behind the water
	vec2 p = vec2(gl_FragCoord.x, screen.y - gl_FragCoord.y) / dpr;
	float e = length((p - drain.xy) / max(drain.zw, vec2(1e-3)));
	float hole = drain.z > 0.0 ? 1.0 - smoothstep(1.0 - fwidth(e), 1.0, e) : 0.0;

	// premultiplied, black hole under the water
	o = vec4(c * a, a + hole * (1.0 - a));
}`;

export type Drain = { x: number; y: number; rx: number; ry: number };
export type Glass = { l: number; t: number; r: number; b: number; floor: number; lip: number };

export function fluid(canvas: HTMLCanvasElement, w: number, h: number) {
	const dpr = Math.min(window.devicePixelRatio, 2);
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	const gl = canvas.getContext('webgl2', {
		premultipliedAlpha: true,
		antialias: false,
		depth: false,
		stencil: false
	});
	if (!gl) throw new Error('no webgl2');
	if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no EXT_color_buffer_float');

	function program(vert: string, frag: string) {
		const p = gl.createProgram();
		for (const [type, src] of [
			[gl.VERTEX_SHADER, vert],
			[gl.FRAGMENT_SHADER, frag]
		] as const) {
			const s = gl.createShader(type);
			gl.shaderSource(s, src);
			gl.compileShader(s);
			if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
			gl.attachShader(p, s);
			gl.deleteShader(s); // goes once the program does
		}
		gl.bindAttribLocation(p, 0, 'a');
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
		const u = (name: string) => gl.getUniformLocation(p, name);
		return { p, u };
	}
	const splat = program(splatVert, splatFrag);
	const blur = program(quad, blurFrag);
	const show = program(quad, showFrag);

	// three half float targets, splat into a, blur a->b->c
	const tw = Math.ceil((w + 2 * PAD) * RES);
	const th = Math.ceil((h + 2 * PAD) * RES);
	function target() {
		const tex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.HALF_FLOAT, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const fb = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
			throw new Error('density framebuffer incomplete');
		return { tex, fb };
	}
	const a = target();
	const b = target();
	const c = target();

	const vao = gl.createVertexArray();
	const buf = gl.createBuffer();
	gl.bindVertexArray(vao);
	gl.bindBuffer(gl.ARRAY_BUFFER, buf);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
	gl.bindVertexArray(null);

	gl.disable(gl.DEPTH_TEST);
	gl.clearColor(0, 0, 0, 0);

	// x, y = sigma in texels
	function blurPass(from: WebGLTexture, to: WebGLFramebuffer, x: number, y: number) {
		gl.bindFramebuffer(gl.FRAMEBUFFER, to);
		gl.bindTexture(gl.TEXTURE_2D, from);
		gl.uniform2f(blur.u('dir'), x / 3 / tw, y / 3 / th);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	function setGlass(prog: { u: (name: string) => WebGLUniformLocation | null }, glass: Glass) {
		gl.uniform2f(prog.u('page'), w, h);
		gl.uniform4f(prog.u('glass'), glass.l, glass.t, glass.r, glass.b);
		gl.uniform1f(prog.u('floor'), glass.floor);
		gl.uniform1f(prog.u('lip'), glass.lip);
	}

	// pts = x, y (css px), velocity (css px/s) for each particle
	function draw(
		pts: Float32Array,
		n: number,
		radius: number,
		color: number[],
		drain: Drain,
		glass: Glass
	) {
		// splat
		gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
		gl.viewport(0, 0, tw, th);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.useProgram(splat.p);
		gl.uniform2f(splat.u('size'), w + 2 * PAD, h + 2 * PAD);
		gl.uniform1f(splat.u('point'), 2 * radius * KERNEL * RES);
		gl.uniform1f(splat.u('blob'), radius * KERNEL);
		gl.uniform2f(splat.u('grid'), tw, th);
		setGlass(splat, glass);
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, pts.subarray(0, n * 4), gl.STREAM_DRAW);
		gl.drawArrays(gl.POINTS, 0, n);
		gl.bindVertexArray(null);
		gl.disable(gl.BLEND);

		// blur, the viewport's still the texture size
		gl.useProgram(blur.p);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(blur.u('tex'), 0);
		setGlass(blur, glass);
		const sigma = radius * KERNEL * RES * BLUR;
		blurPass(a.tex, b.fb, sigma * WIDE, 0);
		blurPass(b.tex, c.fb, 0, sigma);

		// screen
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.useProgram(show.p);
		gl.bindTexture(gl.TEXTURE_2D, c.tex);
		gl.uniform1i(show.u('tex'), 0);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, a.tex);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(show.u('raw'), 1);
		gl.uniform2f(show.u('screen'), canvas.width, canvas.height);
		gl.uniform2f(show.u('page'), w, h);
		gl.uniform1f(show.u('dpr'), dpr);
		gl.uniform3f(show.u('color'), color[0] / 255, color[1] / 255, color[2] / 255);
		gl.uniform4f(show.u('drain'), drain.x, drain.y, drain.rx, drain.ry);
		gl.uniform1f(show.u('blob'), radius * KERNEL);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	function destroy() {
		for (const t of [a, b, c]) {
			gl.deleteTexture(t.tex);
			gl.deleteFramebuffer(t.fb);
		}
		gl.deleteBuffer(buf);
		gl.deleteVertexArray(vao);
		for (const s of [splat, blur, show]) gl.deleteProgram(s.p);
		// leave nothing on screen till the next one draws
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	return { draw, destroy };
}
