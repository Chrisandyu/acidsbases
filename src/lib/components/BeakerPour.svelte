<script lang="ts">
	import { untrack } from 'svelte';
	import { b2World, b2PolygonShape, b2EdgeShape } from '@box2d/core';
	import { b2ParticleSystemDef, b2ParticleGroupDef, b2ParticleFlag } from '@box2d/particles';
	import { phStops } from '$lib/palette';
	import { fluid } from '$lib/fluid';

	type Props = {
		// the beaker svg, viewBox 0 0 160 190, glass from (30, 40) down to y 182 and across to x 130
		beaker: SVGSVGElement | undefined;
		// how full, 1 = to the rim. going up pours that much more in from the top of the page
		fill: number;
		pH: number;
	};

	let { beaker, fill, pH }: Props = $props();

	const rim = 40; // beaker units
	const floor = 179.5; // inside of the bottom
	const out = 0.5; // beaker units the walls sit out past the middle of the glass line
	const reach = 0.3; // m around the mouse that gets dragged along
	const maxMove = 0.15; // m per step, bigger mouse jumps are ignored

	let canvas = $state<HTMLCanvasElement>();
	let size = $state({ w: 0, h: 0 });
	// only when it really changes, a new size rebuilds the world
	function resize() {
		if (size.w === window.innerWidth && size.h === window.innerHeight) return;
		size = { w: window.innerWidth, h: window.innerHeight };
	}
	$effect(resize);

	// fill and pH are read through these so changing them doesn't rebuild the world
	let pending = 0; // particles still to pour
	let perFill = 0; // particles for fill = 1
	let poured = 0;
	// every particle in beaker units (velocity's already the same on any size), so a rebuild puts the
	// water back where it was instead of starting over
	let kept: { x: number; y: number; vx: number; vy: number }[] = [];
	let keptDrain = 0;
	// switched tab or window, everything waits
	let away = false;
	const leave = () => (away = true);
	const back = () => (away = document.hidden);
	let liquid = [0, 0, 0];

	function rgb(name: string) {
		const hex = getComputedStyle(document.documentElement)
			.getPropertyValue(`--color-${name}`)
			.trim();
		return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	}
	function indicator(p: number) {
		const i = Math.max(
			1,
			phStops.findIndex(([at]) => at >= p)
		);
		const [a, ca] = phStops[i - 1];
		const [b, cb] = phStops[i];
		const t = (p - a) / (b - a);
		const [x, y] = [rgb(ca), rgb(cb)];
		// 70% colour, 30% white like the old beaker fill
		return x.map((v, k) => (v + (y[k] - v) * t) * 0.7 + 255 * 0.3);
	}
	$effect(() => {
		liquid = indicator(pH);
	});

	$effect(() => {
		// read fill first so this reruns whenever it changes
		const target = Math.round(fill * perFill);
		if (!perFill) return;
		if (target > poured) {
			pending += target - poured;
			poured = target;
		}
	});

	$effect(() => {
		const { w, h } = size;
		if (!w || !beaker) return;
		const box = beaker.getBoundingClientRect();
		const scale = box.width / 160;
		// px per box2d meter + particle size go with the beaker so the water acts the same on any screen
		// (100 and 5px at the normal 256px wide beaker)
		const ppm = box.width / 2.56;
		const radius = 0.05 * ppm;
		// beaker units -> box2d meters
		const at = (x: number, y: number) => ({
			x: (box.left + x * scale) / ppm,
			y: (box.top + y * scale) / ppm
		});

		// page sides, open top so the spout can come in
		const W = w / ppm;
		const H = h / ppm;

		// the world's measured in beakers, so on a small screen the page is a lot more metres tall
		// and spills fell so far + fast they broke up into specks. gravity goes with the page height
		// instead, so a spill takes the same time to reach the floor on any screen (10 on a 950px
		// tall screen with the big beaker, where it looked right)
		const world = b2World.Create({ x: 0, y: 95 / H });
		const ground = world.CreateBody();
		const side = (x: number) =>
			ground.CreateFixture({ shape: new b2EdgeShape().SetTwoSided({ x, y: -10 }, { x, y: H }) });
		side(0);
		side(W);

		// floor, with a gap in the middle where the drain is so water really falls through
		const floorBody = world.CreateBody();
		let gap = -1;
		function setGap(half: number) {
			if (Math.abs(half - gap) < 0.02) return;
			gap = half;
			for (let f = floorBody.GetFixtureList(); f; f = floorBody.GetFixtureList())
				floorBody.DestroyFixture(f);
			const mid = W / 2;
			const edge = (x1: number, x2: number) =>
				floorBody.CreateFixture({
					shape: new b2EdgeShape().SetTwoSided({ x: x1, y: H }, { x: x2, y: H })
				});
			edge(0, mid - half);
			edge(mid + half, W);
		}
		setGap(0);

		// thick boxes behind walls water can't clip through when zooming
		const wall = (x1: number, y1: number, x2: number, y2: number) => {
			const a = at(x1, y1);
			const b = at(x2, y2);
			const shape = new b2PolygonShape();
			shape.SetAsBox(
				Math.abs(b.x - a.x) / 2,
				Math.abs(b.y - a.y) / 2,
				{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
				0
			);
			ground.CreateFixture({ shape });
		};
		// the water's edge sits a bit inside its outer particles, so the walls go under the black
		// line (out past its middle) or theres a gap between the water and the glass
		const l = 30 - out;
		const r = 130 + out;
		const b = 182 + out;
		wall(l - 10, rim, l, 200); // left
		wall(r, rim, r + 10, 200); // right
		wall(l - 10, b, r + 10, b + 10); // bottom
		// round bottom corners, same curve as the glass
		const corner = (cx: number, from: number) => {
			const rad = 12 + out;
			for (let i = 0; i < 8; i++) {
				const t0 = from + (i / 8) * (Math.PI / 2);
				const t1 = from + ((i + 1) / 8) * (Math.PI / 2);
				ground.CreateFixture({
					shape: new b2EdgeShape().SetTwoSided(
						at(cx + rad * Math.cos(t0), 170 + rad * Math.sin(t0)),
						at(cx + rad * Math.cos(t1), 170 + rad * Math.sin(t1))
					)
				});
			}
		};
		corner(42, Math.PI / 2);
		corner(118, 0);

		const def = new b2ParticleSystemDef();
		def.radius = radius / ppm;
		def.pressureStrength = 0.2;
		def.dampingStrength = 0.5;
		def.viscousStrength = 0.15; // calms the surface but still lets it splash
		const water = world.CreateParticleSystem(def);
		const flags = b2ParticleFlag.b2_viscousParticle;

		if (kept.length) {
			for (const k of kept) {
				const p = at(k.x, k.y);
				// the page shrank out from under it
				if (p.x < 0 || p.x > W || p.y > H) continue;
				water.CreateParticle({ flags, position: p, velocity: { x: k.vx, y: k.vy } });
			}
		} else {
			// what's in the beaker to start with
			const start = untrack(() => Math.min(fill, 1));
			const shape = new b2PolygonShape();
			const top = floor - (floor - rim) * start;
			// kept off the round corners, anything started outside their curve gets stuck there
			const a = at(34, top);
			const c = at(126, floor - 0.5);
			shape.SetAsBox((c.x - a.x) / 2, (c.y - a.y) / 2, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, 0);
			const group = new b2ParticleGroupDef();
			group.shape = shape;
			group.flags = flags;
			water.CreateParticleGroup(group);
			perFill = water.GetParticleCount() / start;
			poured = Math.round(start * perFill);
			pending = 0;
		}

		// the mouse drags nearby water along with it. no solid ball, so nothing to teleport
		// or crawl back when the mouse leaves and returns
		let mouse = null;
		let last = null;
		const onMove = (e: PointerEvent) => (mouse = { x: e.clientX / ppm, y: e.clientY / ppm });
		window.addEventListener('pointermove', onMove);

		// spout: off the top of the page above the beaker
		const spoutX = (box.left + 80 * scale) / ppm;
		// one row of particles a frame, about a particle apart both ways. a little wobble and
		// jitter so it looks poured, but not so much they overlap (overlapping particles explode)
		const d = (2 * radius) / ppm;
		const speed = d * 60; // falls about one row per frame
		let width = 0;
		let t = 0;

		// drain: grows in the middle of the floor once water spills, pulls water in,
		// and the floor opens under it so it drops off the bottom of the page
		const drainX = W / 2;
		const drainY = H;
		const below = box.bottom / ppm; // anything lower than the beaker is spill
		let drain = keptDrain; // 0 closed 1 open

		function step() {
			t += 1 / 60;
			if (pending > 0) {
				// big pour =  wide stream
				width ||= Math.min(6, Math.max(3, Math.ceil(pending / 150)));
				const row = Math.min(width, pending);
				const wobble = Math.sin(t * 6) * 0.4 * d;
				for (let j = 0; j < row; j++) {
					water.CreateParticle({
						flags,
						position: {
							x: spoutX + wobble + (j - (row - 1) / 2 + (Math.random() - 0.5) * 0.3) * d,
							y: -d
						},
						velocity: { x: (Math.random() - 0.5) * 0.15, y: speed * (0.95 + Math.random() * 0.1) }
					});
				}
				pending -= row;
			} else width = 0;

			const n = water.GetParticleCount();
			const pos = water.GetPositionBuffer();
			const vel = water.GetVelocityBuffer();
			let spill = 0;
			for (let i = 0; i < n; i++) if (pos[i].y > below) spill++;
			drain += ((spill > 0 ? 1 : 0) - drain) * 0.015;
			setGap(drain > 0.05 ? ((70 * drain) / ppm) * 0.75 : 0);
			if (drain > 0.05) {
				for (let i = 0; i < n; i++) {
					const p = pos[i];
					if (p.y < below) continue;
					// gone once it's off the page
					if (p.y > H + 0.5) {
						water.DestroyParticle(i);
						continue;
					}
					const dx = drainX - p.x;
					const dy = drainY - p.y;
					// scuffed gravity
					const dist = Math.hypot(dx, dy) || 0.01;
					const near = Math.max(0, 1 - dist / 2.5);
					vel[i].x += (Math.sign(dx) * 0.04 + (dx / dist) * 0.3 * near) * drain;
					// not up though, or it pulls what's fallen through back up. (still sideways, stuff
					// sat a hair under the floor line got skipped + kept the hole open forever)
					if (p.y < drainY) vel[i].y += (dy / dist) * 0.3 * near * drain;
				}
			}

			if (mouse && last) {
				const mx = mouse.x - last.x;
				const my = mouse.y - last.y;
				if (Math.hypot(mx, my) < maxMove) {
					for (let i = 0; i < n; i++) {
						const falloff = 1 - Math.hypot(pos[i].x - mouse.x, pos[i].y - mouse.y) / reach;
						if (falloff <= 0) continue;
						vel[i].x += mx * 60 * 0.3 * falloff;
						vel[i].y += my * 60 * 0.3 * falloff;
					}
				}
			}
			last = mouse;
			world.Step(1 / 60, { velocityIterations: 6, positionIterations: 2, particleIterations: 3 });
		}

		// drawing is all in fluid.ts, this just hands it the particles
		let gl = fluid(canvas, w, h);
		// firefox can take the webgl away (background tab + low memory) and the water froze on
		// screen. say we want it back, then redo it
		const lost = (e: Event) => e.preventDefault();
		const restored = () => (gl = fluid(canvas!, w, h));
		canvas.addEventListener('webglcontextlost', lost);
		canvas.addEventListener('webglcontextrestored', restored);
		let pts = new Float32Array(0);
		// inside the glass in css px, down to where the round corners start, + the floor and how far
		// the lips stick out (same as the walls are thick)
		const px = (x: number, y: number) => ({ x: box.left + x * scale, y: box.top + y * scale });
		const glass = { l: px(l, 0).x, t: px(0, rim).y, r: px(r, 0).x, b: px(0, 170).y, floor: px(0, b).y, lip: 10 * scale };
		const put = (to: Float32Array, i: number, x: number, y: number, vx: number, vy: number) => {
			to[i * 4] = x;
			to[i * 4 + 1] = y;
			to[i * 4 + 2] = vx;
			to[i * 4 + 3] = vy;
		};

		let raf = 0;
		let then = performance.now();
		let behind = 0;
		function frame(now: number) {
			behind = away ? 0 : Math.min(behind + now - then, 100);
			then = now;
			for (; behind >= 1000 / 60; behind -= 1000 / 60) step();

			const n = water.GetParticleCount();
			const pos = water.GetPositionBuffer();
			const vel = water.GetVelocityBuffer();
			if (pts.length < n * 4) pts = new Float32Array(n * 8);
			for (let i = 0; i < n; i++) {
				const x = pos[i].x * ppm;
				const y = pos[i].y * ppm;
				const vx = vel[i].x * ppm;
				const vy = vel[i].y * ppm;
				put(pts, i, x, y, vx, vy);
			}
			// hole goes behind water
			const open = drain > 0.05 ? drain : 0;
			gl.draw(
				pts,
				n,
				radius,
				liquid,
				{ x: drainX * ppm, y: h - 4, rx: 70 * open, ry: 9 * open },
				glass
			);

			raf = requestAnimationFrame(frame);
		}
		raf = requestAnimationFrame(frame);

		return () => {
			cancelAnimationFrame(raf);
			const pos = water.GetPositionBuffer();
			const vel = water.GetVelocityBuffer();
			kept = [];
			for (let i = 0; i < water.GetParticleCount(); i++)
				kept.push({
					x: (pos[i].x * ppm - box.left) / scale,
					y: (pos[i].y * ppm - box.top) / scale,
					vx: vel[i].x,
					vy: vel[i].y
				});
			keptDrain = drain;
			window.removeEventListener('pointermove', onMove);
			canvas!.removeEventListener('webglcontextlost', lost);
			canvas!.removeEventListener('webglcontextrestored', restored);
			gl.destroy();
		};
	});
</script>

<svelte:window onresize={resize} onblur={leave} onfocus={back} />
<svelte:document onvisibilitychange={() => (document.hidden ? leave() : back())} />

<!-- the entire page -->
<canvas bind:this={canvas} class="pointer-events-none fixed inset-0 h-full w-full"></canvas>
