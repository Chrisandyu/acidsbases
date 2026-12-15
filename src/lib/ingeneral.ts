// the in general bit on the ice slide, after the second solution. a hammer drops + bounces off the
// bottom of the screen which shoves the page down onto the ropes, the words + equations drop out of
// the sky onto their own ropes, a pencil gets chucked onto the equation ropes, the magnet's aura
// takes it + the eraser end rubs every rope out in one go. the words stay where they are.
// matter.js does all of it. each rope is strung so its top edge is right on the lowest ink of the
// thing that lands on it. they get steered in the air so they come down over home about upright,
// then they just bounce + settle on the rope however they settle, and get pinned once still
import Matter from 'matter-js';
import erase from './erase.json';

const { Engine, Bodies, Body, Composite, Constraint, Events } = Matter;

type V = { x: number; y: number };
type Rope = {
	x0: number;
	x1: number;
	top: number; // y of its top edge, where the ink touches
	w: number; // link width
	links: Matter.Body[];
	joins: Matter.Constraint[];
};
type Piece = {
	el: HTMLElement;
	home: V; // middle of the element
	mid: V; // middle of the ink, where the body goes
	off: V; // mid - home
	w: number;
	h: number;
	rope: Rope;
	body: Matter.Body;
	state: 'wait' | 'fly' | 'sit' | 'home';
	tilt: number; // angle its steered to land at
	still: number; // steps its been still for
	landed: number; // when it first touched its rope
	rested: number | null; // when its big bounces were done
	on: Set<Matter.Body>; // rope links its touching
	held: boolean; // the pencil's on it, it stays heavy + doesnt get pinned
};

const G = 2600; // gravity, px/s²
const STEP = 1000 / 60;
const SUB = 4; // matter steps per frame step, so nothing goes through the thin ropes
const SMALL = 90; // hammer height, same as the little ones in fall.ts
// the hammer picture (head down) as two boxes, fractions of its size: handle + head
const HANDLE = { l: 0.28, r: 0.7, t: 0, b: 0.74 };
const HEAD = { l: 0.03, r: 1, t: 0.72, b: 1 };
const HAM_BOUNCE = 0.72;
const HAM_SPIN = 0.05; // most it turns after the bounce, rad per 60th of a second
const FT = 400; // floor thickness
// ropes. links hang LH down from the line so fast things cant skip them, TAUT is the gap between
// links that the joins pull shut, thats what makes it springy
const LINK = 15;
const LH = 14;
const TAUT = 3;
const ROPE = { stiff: 0.9, air: 0.08, density: 0.005 };
const OUT = 50; // pegs this far past the ink
// heavier than the rope links or the rope flings the little ones about
const PIECE = { density: 0.002, bounce: 0.25, air: 0.01 };
const STEER_STOP = 20; // stop steering this far (px) above where it lands
// pinned where it is once its been this still for this many steps (+ its rope too), or after max s
const STILL = { speed: 0.05, spin: 0.002, steps: 15, max: 3 };
// once the big bounces are done (this slow, this long after landing) its weight fades out over
// FLOAT s with thick air, so the rope springs back to its straight line under it + it ends up
// sat at the right height without the little shakes. nothing pushes it about sideways
const CALM = { speed: 0.5, spin: 0.01, after: 0.5 };
const FLOAT = 0.5;
const PEN_H = 150; // picture's 98x697, eraser at the top
const PEN_W = (PEN_H * 98) / 697;
const PEN_DENSITY = 0.008;
const MAG = 110;
// rubbing out: pencil on a slant, point up + right, eraser down + left, closer to upright than 45°
const ERASE_A = Math.PI + 0.5;
const ERASER = 64 / 697; // how much of the picture's length is eraser, from the top
const CAM = { ease: 0.08, cap: 40, shove: 55 };
const GLOW = 'drop-shadow(0 0 2px #fff) drop-shadow(0 0 5px #fff) drop-shadow(0 0 10px #fff)';
// the hammer + words play this much faster than real time, the pencil bit is real speed
const SPEED = 1.15;
const cheap = { duration: 700, easing: 'linear', fill: 'forwards' } as const;

// what can hit what. piece i only hits rope i, the pencil only the equation ropes
const P = (i: number) => 1 << i;
const R = (i: number) => 1 << (5 + i);
const PEN = 1 << 10, HAM = 1 << 11, FLOOR = 1 << 12; // prettier-ignore
const KEYS = ['general', 'ka', 'kb', 'paren-ka', 'paren-kb'] as const;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sign = () => (Math.random() < 0.5 ? -1 : 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
// same angle within half a turn of 0
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export async function general(opts: {
	root: HTMLElement; // the scrolling bit
	section: HTMLElement; // the in general section, final layout inside
	canvas: HTMLCanvasElement; // ropes get drawn here
	hammer: HTMLImageElement; // gets copied
	magnet: HTMLImageElement;
	pencil: HTMLImageElement;
	record?: boolean; // no show, just the ropes up + the pencil on the mouse to draw the rubbing out
}) {
	const { root, section, canvas, hammer, magnet, pencil, record } = opts;
	let speed = SPEED;
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms / speed));

	// (the page stops them scrolling while its playing, the camera's ours)
	const most = root.scrollHeight - root.clientHeight;

	// page = coords inside the scrolling content
	const view = () => root.getBoundingClientRect();
	const toPage = (x: number, y: number) => {
		const v = view();
		return { x: x - v.x + root.scrollLeft, y: y - v.y + root.scrollTop };
	};
	const toScreen = (p: V) => {
		const v = view();
		return { x: p.x + v.x - root.scrollLeft, y: p.y + v.y - root.scrollTop };
	};
	const box = (el: Element) => {
		const b = el.getBoundingClientRect();
		const p = toPage(b.x, b.y);
		return { x: p.x, y: p.y, w: b.width, h: b.height, r: p.x + b.width, b: p.y + b.height };
	};

	// start fresh (replay)
	const els = KEYS.map((k) => section.querySelector<HTMLElement>(`[data-word="${k}"]`)!);
	for (const el of [...els, magnet, pencil]) {
		el.getAnimations().forEach((a) => a.cancel());
		el.style.transform = '';
	}
	for (const el of els) el.style.opacity = '0';
	// ropes as thick as the fraction bars, which are as thick as the letters. (computed, a box
	// round a bar thats still tilted from last time is taller)
	const ROPE_W = parseFloat(getComputedStyle(section.querySelector('.bg-current')!).height);

	// canvas covers the section, drawn in page coords
	const ink2d = canvas.getContext('2d')!;
	const cb = box(canvas);
	const dpr = devicePixelRatio;
	canvas.width = Math.round(cb.w * dpr);
	canvas.height = Math.round(cb.h * dpr);
	ink2d.setTransform(dpr, 0, 0, dpr, -cb.x * dpr, -cb.y * dpr);
	const wipe = () => {
		ink2d.save();
		ink2d.setTransform(1, 0, 0, 1, 0, 0);
		ink2d.clearRect(0, 0, canvas.width, canvas.height);
		ink2d.restore();
	};
	wipe();

	// boxes round just the ink of every bit of text in el (page coords), the fraction bar too
	const ctx = document.createElement('canvas').getContext('2d')!;
	function inks(el: HTMLElement) {
		const out: { l: number; r: number; t: number; b: number }[] = [];
		const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		const range = document.createRange();
		for (let n = walk.nextNode(); n; n = walk.nextNode()) {
			const text = n.textContent!;
			if (!text.trim()) continue;
			range.selectNodeContents(n);
			const b = range.getBoundingClientRect();
			// a 0 size inline-block sits on the baseline
			const probe = document.createElement('span');
			probe.style.cssText = 'display:inline-block;width:0;height:0';
			n.parentNode!.insertBefore(probe, n.nextSibling);
			const base = probe.getBoundingClientRect().y;
			probe.remove();
			const cs = getComputedStyle(n.parentElement!);
			ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
			const m = ctx.measureText(text);
			const tl = toPage(b.x - m.actualBoundingBoxLeft, base - m.actualBoundingBoxAscent);
			const br = toPage(b.x + m.actualBoundingBoxRight, base + m.actualBoundingBoxDescent);
			out.push({ l: tl.x, t: tl.y, r: br.x, b: br.y });
		}
		for (const bar of el.querySelectorAll('.bg-current')) {
			const b = box(bar);
			out.push({ l: b.x, t: b.y, r: b.r, b: b.b });
		}
		const l = Math.min(...out.map((k) => k.l));
		const r = Math.max(...out.map((k) => k.r));
		const t = Math.min(...out.map((k) => k.t));
		const b = Math.max(...out.map((k) => k.b));
		return { l, r, t, b };
	}

	const engine = Engine.create({ gravity: { x: 0, y: G / 1000 }, constraintIterations: 10 });
	const world = engine.world;
	const gy = engine.gravity.y * engine.gravity.scale;

	// a rope from peg to peg, its top edge at y top. a chain of links like matter's bridge demo
	function rope(x0: number, x1: number, top: number, category: number, mask: number): Rope {
		const n = Math.max(2, Math.round((x1 - x0) / LINK));
		const len = (x1 - x0) / n;
		const w = len - TAUT;
		const y = top + LH / 2;
		const group = Body.nextGroup(true);
		const links = Array.from({ length: n }, (_, i) =>
			Bodies.rectangle(x0 + (i + 0.5) * len, y, w, LH, {
				density: ROPE.density,
				frictionAir: ROPE.air,
				friction: 0.8,
				collisionFilter: { group, category, mask }
			})
		);
		// (matter turns these points with the bodies, so each join gets its own)
		const end = () => ({ x: w / 2, y: 0 });
		const start = () => ({ x: -w / 2, y: 0 });
		const joins = [
			...links.slice(1).map((l, i) =>
				Constraint.create({
					bodyA: links[i],
					pointA: end(),
					bodyB: l,
					pointB: start(),
					length: 0,
					stiffness: ROPE.stiff
				})
			),
			Constraint.create({
				pointA: { x: x0, y },
				bodyB: links[0],
				pointB: start(),
				length: 0,
				stiffness: 1
			}),
			Constraint.create({
				pointA: { x: x1, y },
				bodyB: links[n - 1],
				pointB: end(),
				length: 0,
				stiffness: 1
			})
		];
		Composite.add(world, [...links, ...joins]);
		return {
			x0,
			x1,
			top,
			w,
			links,
			joins
		};
	}

	// the pieces + their ropes, from where everything is with no animation
	const ink = els.map(inks);
	const [, ka, kb, pa, pb] = ink;
	// each column (equation + its brackets) gets two ropes the same length lined up under each
	// other, both columns the same, stopping short of the gap between them
	const cA = (ka.l + ka.r) / 2;
	const cB = (kb.l + kb.r) / 2;
	const gap = (Math.max(ka.r, pa.r) + Math.min(kb.l, pb.l)) / 2;
	const half = Math.min(
		Math.max(ka.r - ka.l, pa.r - pa.l, kb.r - kb.l, pb.r - pb.l) / 2 + OUT,
		gap - 3 - cA,
		cB - gap - 3
	);
	const spans: [number, number][] = [
		[ink[0].l - OUT, ink[0].r + OUT],
		[cA - half, cA + half],
		[cB - half, cB + half],
		[cA - half, cA + half],
		[cB - half, cB + half]
	];
	const pieces: Piece[] = els.map((el, i) => {
		const b = el.getBoundingClientRect();
		const home = toPage(b.x + b.width / 2, b.y + b.height / 2);
		const k = ink[i];
		const mid = { x: (k.l + k.r) / 2, y: (k.t + k.b) / 2 };
		const w = k.r - k.l;
		const h = k.b - k.t;
		const eq = i === 1 || i === 2;
		return {
			el,
			home,
			mid,
			off: { x: mid.x - home.x, y: mid.y - home.y },
			w,
			h,
			rope: rope(spans[i][0], spans[i][1], k.b, R(i), P(i) | (eq ? PEN : 0)),
			body: Bodies.rectangle(mid.x, mid.y, w, h, {
				density: PIECE.density,
				restitution: PIECE.bounce,
				friction: 0.8,
				frictionAir: PIECE.air,
				chamfer: { radius: Math.min(2, h / 4) },
				collisionFilter: { category: P(i), mask: R(i) }
			}),
			state: 'wait',
			tilt: 0,
			still: 0,
			landed: 0,
			rested: null,
			on: new Set(),
			held: false
		};
	});
	const ropes = pieces.map((p) => p.rope);

	// ropes dont sag on their own, only things on them push them down. things sat on them get
	// lighter + lighter (not while the pencil's on, it's all meant to be pushed down then)
	Events.on(engine, 'beforeUpdate', () => {
		for (const r of ropes) for (const l of r.links) l.force.y -= l.mass * gy;
		for (const p of pieces) {
			if (p.state !== 'sit' || p.body.isStatic) continue;
			const k = p.held || p.rested === null ? 0 : clamp((clock - p.rested) / FLOAT, 0, 1);
			p.body.force.y -= k * p.body.mass * gy;
			// thick air as it goes, so the rope lifting it doesnt fling it up off the top
			p.body.frictionAir = PIECE.air + k * 0.25;
		}
	});
	// first time something hits anything
	const touch = new Map<Matter.Body, () => void>();
	Events.on(engine, 'collisionStart', (ev) => {
		for (const pr of ev.pairs) {
			touch.get(pr.bodyA.parent)?.();
			touch.get(pr.bodyB.parent)?.();
		}
	});
	// whats sat on what, so a piece only goes light while its on its rope (not at the top of a bounce)
	const owner = new Map(pieces.map((p) => [p.body, p]));
	Events.on(engine, 'collisionStart', (ev) => {
		for (const pr of ev.pairs) {
			owner.get(pr.bodyA)?.on.add(pr.bodyB);
			owner.get(pr.bodyB)?.on.add(pr.bodyA);
		}
	});
	Events.on(engine, 'collisionEnd', (ev) => {
		for (const pr of ev.pairs) {
			owner.get(pr.bodyA)?.on.delete(pr.bodyB);
			owner.get(pr.bodyB)?.on.delete(pr.bodyA);
		}
	});
	const touched = (b: Matter.Body) =>
		new Promise<void>((done) =>
			touch.set(b, () => {
				touch.delete(b);
				done();
			})
		);

	// velocity in px/s, matter wants px per 60th of a second
	const push = (b: Matter.Body, v: V) => Body.setVelocity(b, { x: v.x / 60, y: v.y / 60 });
	// in the air: sideways speed so it gets over `to` right when it drops to it, + a spin that has it
	// at `angle` (give or take whole turns) then. done once its nearly there
	function steer(b: Matter.Body, to: V, angle: number) {
		const dy = to.y - b.position.y;
		// (going up is fine, the bounce off Kb's rope starts level with where it lands)
		if (dy < STEER_STOP && b.velocity.y > 0) return true;
		const g = G / 3600; // px per step²
		const vy = b.velocity.y;
		const t = (-vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * dy))) / g;
		Body.setVelocity(b, { x: (to.x - b.position.x) / t, y: vy });
		const turns = Math.round((b.angle + b.angularVelocity * t - angle) / (2 * Math.PI));
		Body.setAngularVelocity(b, (angle + 2 * Math.PI * turns - b.angle) / t);
		return false;
	}
	// on its rope: left alone to settle however it settles. pinned where it is once it + its rope
	// have been still a moment. not while the pencil's on the ropes, it's still pushing them about
	function settle(p: Piece) {
		const b = p.body;
		const still =
			b.speed < STILL.speed &&
			b.angularSpeed < STILL.spin &&
			p.rope.links.every((l) => l.speed < STILL.speed);
		p.still = still ? p.still + 1 : 0;
		if (p.held) return;
		const calm = p.on.size > 0 && b.speed < CALM.speed && b.angularSpeed < CALM.spin;
		if (p.rested === null && calm && clock - p.landed > CALM.after) p.rested = clock;
		const floated = p.rested !== null && clock - p.rested > FLOAT;
		if ((floated && p.still > STILL.steps) || clock - p.landed > STILL.max) pin(p);
	}
	function pin(p: Piece) {
		Body.setStatic(p.body, true);
		p.state = 'home';
	}
	function unpin(p: Piece) {
		Body.setStatic(p.body, false);
		p.state = 'sit';
		p.still = 0;
		p.landed = clock;
		p.rested = null;
	}
	function launch(p: Piece) {
		const b = p.body;
		const small = Math.min(1, 150 / p.w);
		Body.setPosition(b, { x: p.mid.x + rand(-50, 50), y: root.scrollTop - p.h / 2 - rand(20, 80) });
		Body.setAngle(b, rand(-0.5, 0.5) * small);
		push(b, { x: 0, y: rand(0, 250) });
		// wider things spin slower. steer keeps about this much spin
		Body.setAngularVelocity(b, (sign() * rand(1, 4) * 2) / Math.max(120, p.w));
		// lands on a corner, a bit off flat
		p.tilt = sign() * rand(0.1, 0.3) * small;
		p.state = 'fly';
		touch.set(b, () => {
			touch.delete(b);
			p.state = 'sit';
			p.landed = clock;
		});
		Composite.add(world, b);
		draw(p);
		p.el.style.opacity = '1';
	}

	// the loop: physics, jobs, draw, camera
	let clock = 0;
	const jobs = new Set<() => void>();
	const drawn = new Set<() => void>();
	let aim: number | null = null; // scrollTop we want
	let cap = CAM.cap;
	const want = () => clamp(aim!, 0, most);
	let raf = 0;
	let then = performance.now();
	let spare = 0;
	// physics goes in 60ths of a second but the screen doesnt always line up with that (some frames
	// got 2 steps, some 0 = juddery), so everything's drawn part way between the last two steps
	const prev = new Map<Matter.Body, { x: number; y: number; a: number }>();
	let alpha = 1;
	function pose(b: Matter.Body) {
		const p = prev.get(b);
		const now = { x: b.position.x, y: b.position.y, a: b.angle };
		if (!p) return now;
		return { x: lerp(p.x, now.x, alpha), y: lerp(p.y, now.y, alpha), a: lerp(p.a, now.a, alpha) };
	}
	function frame(now: number) {
		spare = Math.min(spare + (now - then) * speed, STEP * 4);
		then = now;
		while (spare >= STEP) {
			for (const b of Composite.allBodies(world))
				prev.set(b, { x: b.position.x, y: b.position.y, a: b.angle });
			clock += STEP / 1000;
			for (const p of pieces) {
				if (p.state === 'fly') steer(p.body, p.mid, p.tilt);
				else if (p.state === 'sit') settle(p);
			}
			jobs.forEach((job) => job());
			for (let i = 0; i < SUB; i++) Engine.update(engine, STEP / SUB);
			spare -= STEP;
		}
		alpha = spare / STEP;
		if (aim !== null) {
			const d = want() - root.scrollTop;
			root.scrollTop += Math.abs(d) < 2 ? d : clamp(d * CAM.ease, -cap, cap);
		}
		for (const p of pieces) draw(p);
		if (erasing) stamp(pose(pen!));
		drawRopes();
		drawn.forEach((d) => d());
		raf = requestAnimationFrame(frame);
	}
	const until = (job: () => boolean) =>
		new Promise<void>((done) => {
			const run = () => {
				if (!job()) return;
				jobs.delete(run);
				done();
			};
			jobs.add(run);
		});
	// t seconds, f gets 0..1
	const tween = (t: number, f: (s: number) => void) => {
		const t0 = clock;
		return until(() => {
			const s = Math.min(1, (clock - t0) / t);
			f(s);
			return s >= 1;
		});
	};
	// (gives up after a bit in case the browser wont put scrollTop exactly there)
	const arrived = () => {
		const t0 = clock;
		return until(() => Math.abs(want() - root.scrollTop) < 1 || clock - t0 > 3);
	};
	const allHome = () => pieces.every((p) => p.state === 'home');
	// waits on the physics clock not the real one. a cold page drops frames + the physics falls behind
	// real time, a real timer would give up on a pencil thats still in the air
	const after = (s: number) => {
		const t0 = clock;
		return until(() => clock - t0 > s);
	};

	function draw(p: Piece) {
		if (p.state === 'wait') return;
		const b = pose(p.body);
		const c = Math.cos(b.a);
		const s = Math.sin(b.a);
		// turns round the ink middle, the element's middle is a bit off that
		const x = b.x - (p.off.x * c - p.off.y * s);
		const y = b.y - (p.off.x * s + p.off.y * c);
		p.el.style.transform = `translate(${x - p.home.x}px, ${y - p.home.y}px) rotate(${b.a}rad)`;
	}
	// a smooth line through where the links join, from peg to peg. moved up so when its straight
	// its top edge is where the links' top edges are (what the ink touches). the joins not the link
	// corners, those jump about when neighbours are at different angles + the line gets steps in it
	let rubbing = false; // anything rubbed out yet
	// a join point on a link where its drawn. matter keeps the point turned to the body's angle now
	function joint(b: Matter.Body, pt: V) {
		const p = pose(b);
		const d = p.a - b.angle;
		const c = Math.cos(d);
		const s = Math.sin(d);
		return { x: p.x + pt.x * c - pt.y * s, y: p.y + pt.x * s + pt.y * c };
	}
	// ropes stay hidden till the camera's got them off screen. clicking :) moves the page about a bit
	// and the top one was showing for a moment before the hammer
	let ropesOn = false;
	function drawRopes() {
		wipe();
		if (!ropesOn) return;
		ink2d.strokeStyle = '#111';
		ink2d.lineWidth = ROPE_W;
		ink2d.lineCap = ink2d.lineJoin = 'round';
		const up = -LH / 2 + ROPE_W / 2;
		for (const r of ropes) {
			const pts = [{ x: r.x0, y: r.top + LH / 2 }];
			for (const j of r.joins.slice(0, r.links.length - 1)) {
				const a = joint(j.bodyA!, j.pointA);
				const b = joint(j.bodyB!, j.pointB);
				pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
			}
			pts.push({ x: r.x1, y: r.top + LH / 2 });
			// curves between the middles of each bit, through the joins
			ink2d.beginPath();
			ink2d.moveTo(pts[0].x, pts[0].y + up);
			for (let i = 1; i < pts.length - 1; i++) {
				const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
				ink2d.quadraticCurveTo(pts[i].x, pts[i].y + up, m.x, m.y + up);
			}
			ink2d.lineTo(pts.at(-1)!.x, pts.at(-1)!.y + up);
			ink2d.stroke();
		}
		if (!rubbing) return;
		ink2d.save();
		ink2d.setTransform(1, 0, 0, 1, 0, 0);
		ink2d.globalCompositeOperation = 'destination-out';
		ink2d.drawImage(scratch, 0, 0);
		ink2d.restore();
	}

	// a hammer dropped from above the screen (copied from fall.ts's throwHammer). its body is in
	// screen coords, not page ones, so the camera moving doesnt touch it
	const hammers: HTMLImageElement[] = [];
	function dropHammer(x: number) {
		const size = SMALL;
		const w = (size * 417) / 714;
		const el = hammer.cloneNode() as HTMLImageElement;
		el.style.width = `${w}px`;
		hammer.after(el);
		hammers.push(el);
		// picture's top left
		const at = { x: x - w / 2, y: -size * 1.5 };
		const part = (f: typeof HEAD) =>
			Bodies.rectangle(
				at.x + ((f.l + f.r) / 2) * w,
				at.y + ((f.t + f.b) / 2) * size,
				(f.r - f.l) * w,
				(f.b - f.t) * size
			);
		const body = Body.create({
			parts: [part(HANDLE), part(HEAD)],
			restitution: HAM_BOUNCE,
			friction: 0.7,
			frictionAir: 0,
			collisionFilter: { category: HAM, mask: FLOOR }
		});
		Body.setDensity(body, 0.004);
		// heavier to turn, so the bounce doesnt send it spinning
		Body.setInertia(body, body.inertia * 4);
		// the picture turns round the body's middle
		const d = { x: at.x - body.position.x, y: at.y - body.position.y };
		el.style.transformOrigin = `${-d.x}px ${-d.y}px`;
		// just let go, a bit off straight. any turning it does comes from the bounce
		Body.setAngle(body, rand(-0.25, 0.25));
		push(body, { x: sign() * rand(60, 130), y: rand(100, 300) });
		Composite.add(world, body);
		const show = () => {
			const s = pose(body);
			el.style.transform = `translate(${s.x + d.x}px, ${s.y + d.y}px) rotate(${s.a}rad)`;
			// gone off the bottom
			if (s.y < innerHeight + size * 2) return;
			Composite.remove(world, body);
			el.remove();
			drawn.delete(show);
		};
		show();
		el.style.visibility = 'visible';
		drawn.add(show);
		return body;
	}

	// the pencil, made when its thrown
	pencil.style.width = `${PEN_W}px`;
	let pen: Matter.Body | null = null;
	drawn.add(() => {
		if (!pen) return;
		const p = pose(pen);
		const s = toScreen(p);
		pencil.style.transform = `translate(${s.x - PEN_W / 2}px, ${s.y - PEN_H / 2}px) rotate(${p.a}rad)`;
	});
	// where the pencil's middle goes for the middle of its eraser to be at e, on the slant
	const toEraser = PEN_H / 2 - (PEN_H * ERASER) / 2;
	const by = (e: V) => ({
		x: e.x - toEraser * Math.sin(ERASE_A),
		y: e.y + toEraser * Math.cos(ERASE_A)
	});
	// what the eraser's rubbed out, a mask the same size as the rope canvas. every frame the eraser
	// end of the pencil (the actual eraser, not the glow) gets stamped on it, and between steps too
	// so theres no gaps. the ropes are drawn then this is cut out of them, so only rope thats been
	// under the eraser goes
	const scratch = document.createElement('canvas');
	scratch.width = canvas.width;
	scratch.height = canvas.height;
	const rubbed = scratch.getContext('2d')!;
	rubbed.setTransform(ink2d.getTransform());
	// stamped where the pencil's drawn, every frame its rubbing
	let erasing = false;
	let lastStamp: { x: number; y: number; a: number } | null = null;
	function stamp(now: { x: number; y: number; a: number }) {
		const from = lastStamp ?? now;
		const n = Math.max(1, Math.ceil(Math.hypot(now.x - from.x, now.y - from.y) / 2));
		for (let i = 1; i <= n; i++) {
			const t = i / n;
			rubbed.save();
			rubbed.translate(lerp(from.x, now.x, t), lerp(from.y, now.y, t));
			rubbed.rotate(lerp(from.a, now.a, t));
			rubbed.fillRect(-PEN_W / 2, -PEN_H / 2, PEN_W, PEN_H * ERASER);
			rubbed.restore();
		}
		lastStamp = now;
		rubbing = true;
	}

	// record mode: everything in place, the pencil on the mouse. press, draw the rubbing out, let go
	// and its saved (src/lib/erase.json). spots are from the section's top left, times in seconds
	async function recordRub() {
		for (const p of pieces) {
			Composite.add(world, p.body);
			pin(p);
			p.el.style.opacity = '1';
		}
		const sec = box(section);
		aim = sec.b - root.clientHeight + 70;
		await arrived();
		const held = Bodies.rectangle(0, 0, PEN_W, PEN_H, { isStatic: true });
		Body.setAngle(held, ERASE_A);
		pen = held;
		pencil.style.visibility = 'visible';
		const pts: [number, number, number][] = [];
		let down = false;
		let t0 = 0;
		const at = (e: PointerEvent) => toPage(e.clientX, e.clientY);
		const move = (e: PointerEvent) => {
			const p = at(e);
			Body.setPosition(held, by(p));
			if (!down) return;
			pts.push([(performance.now() - t0) / 1000, p.x - sec.x, p.y - sec.y]);
		};
		const press = (e: PointerEvent) => {
			e.preventDefault();
			down = true;
			t0 = performance.now();
			lastStamp = null;
			move(e);
			erasing = true;
		};
		addEventListener('pointermove', move);
		addEventListener('pointerdown', press);
		await new Promise<void>((done) => addEventListener('pointerup', () => done(), { once: true }));
		erasing = false;
		removeEventListener('pointermove', move);
		removeEventListener('pointerdown', press);
		await fetch('/api/erase', { method: 'POST', body: JSON.stringify({ pts }) });
	}

	raf = requestAnimationFrame(frame);
	try {
		if (record) {
			ropesOn = true;
			return await recordRub();
		}
		const sec = box(section);
		const h = root.clientHeight;
		// 1. end of the solution near the bottom of the screen
		aim = sec.y - h + 40;
		await arrived();
		ropesOn = true;
		await sleep(150);

		// 2. a hammer drops onto the very bottom of the window + bounces. its in front of the page,
		// the scrolling doesnt move it. the hit shoves the page down onto the ropes, then the floor
		// goes so it falls on out
		const ham = dropHammer(innerWidth / 2 + rand(-150, 150));
		const floor = Bodies.rectangle(innerWidth / 2, innerHeight + FT / 2, 4000, FT, {
			isStatic: true,
			collisionFilter: { category: FLOOR, mask: HAM }
		});
		Composite.add(world, floor);
		await Promise.race([touched(ham), after(3)]);
		// (a step later, so it gets its bounce off it first)
		await sleep(50);
		Composite.remove(world, floor);
		// some hits land it on a corner + it went off like a propeller, a slow turn at most
		Body.setAngularVelocity(ham, clamp(ham.angularVelocity, -HAM_SPIN, HAM_SPIN));
		aim = sec.b - h + 70;
		cap = CAM.shove;
		await arrived();
		cap = CAM.cap;
		await sleep(100);

		// 3. the words + equations drop out of the sky onto their ropes, any old order-ish
		const order = [
			pieces[0],
			...pieces.slice(1, 3).sort(() => Math.random() - 0.5),
			...pieces.slice(3).sort(() => Math.random() - 0.5)
		];
		for (const p of order) {
			launch(p);
			await sleep(rand(120, 250));
		}
		await until(allHome);

		speed = 1;
		// 4. pencil chucked in from the right like the hammers. it lands on Kb's rope first (Kb gets
		// knocked about), bounces up off it + over onto the rope holding Ka. the pencil's weight then
		// keeps that rope + Ka pushed down till the magnet takes it
		{
			const kaP = pieces[1];
			const kbP = pieces[2];
			const s = toPage(innerWidth + PEN_H, view().y + rand(0.1, 0.3) * h);
			// middle of Kb's rope
			const hop = {
				x: (ropes[2].x0 + ropes[2].x1) / 2 + rand(-30, 30),
				y: ropes[2].top - PEN_W / 2
			};
			// well in from the peg, any closer + it can tip off the end
			const to = { x: ropes[1].x1 - PEN_H - rand(0, 30), y: ropes[1].top - PEN_W / 2 };
			const lie = () => Math.PI / 2 + sign() * rand(0.08, 0.2);
			const b = Bodies.rectangle(s.x, s.y, PEN_W, PEN_H, {
				density: PEN_DENSITY,
				friction: 0.9,
				frictionStatic: 2,
				restitution: 0.2,
				frictionAir: 0,
				collisionFilter: { category: PEN, mask: R(2) }
			});
			Body.setAngle(b, rand(-0.8, 0.8));
			// thrown so its middle gets from a to b in T s
			const throwTo = (a: V, to: V, T: number) =>
				push(b, { x: (to.x - a.x) / T, y: (to.y - a.y - 0.5 * G * T * T) / T });
			throwTo(s, hop, rand(0.45, 0.55));
			Body.setAngularVelocity(b, sign() * rand(0.15, 0.3));
			Composite.add(world, b);
			pen = b;
			pencil.style.visibility = 'visible';
			// steered to land at about angle a on spot, till it hits something (or misses)
			async function fly(spot: V, a: number) {
				let flying = true;
				until(() => !flying || steer(b, spot, a));
				await Promise.race([touched(b), after(2.5)]);
				flying = false;
			}
			await fly(hop, lie());
			unpin(kbP);
			// bounces up off it + over to Ka's rope, a bit of a turn on it
			b.collisionFilter.mask = R(1);
			// no bounce off Ka's rope, it was hopping along it + ending up on top of the Ka
			b.restitution = 0;
			throwTo(b.position, to, rand(0.5, 0.6));
			// barely any spin, spinning fast it can land on its point + get flung off
			Body.setAngularVelocity(b, sign() * rand(0.02, 0.05));
			await fly(to, lie());
			kaP.held = true;
			unpin(kaP);
			// the rope catches it: all the sideways speed goes into it. then its just normal physics
			// (it can land on its point + tip over) right up till the magnet's aura takes it, no thick
			// air or freezing it, both looked fake
			Body.setVelocity(b, { x: 0, y: b.velocity.y });
			// keeps a bit of its spin so it rolls a little as it lands
			Body.setAngularVelocity(b, b.angularVelocity * 0.3);
			// the rope springing back can fling it up + off the end, so for a moment nothing going up.
			// falling + tipping over stay normal
			const t1 = clock;
			until(() => {
				if (b.velocity.y < 0) Body.setVelocity(b, { x: b.velocity.x, y: b.velocity.y * 0.6 });
				return clock - t1 > 0.8;
			});
		}
		const held = pen!;

		// 5. magnet comes down to the top of the screen like before + glows, its aura takes the pencil.
		// sets off as soon as the pencil lands, while its still settling
		const B = section.getBoundingClientRect();
		const stay = view().y + 8;
		magnet.style.width = `${MAG}px`;
		magnet.style.left = `${B.left + B.width / 2 - MAG / 2}px`;
		magnet.style.top = `${stay}px`;
		magnet.style.visibility = 'visible';
		const high = `translateY(${-stay - MAG - 40}px)`;
		await magnet.animate([{ transform: high }, { transform: 'translateY(0)' }], cheap).finished;
		magnet.animate([{ filter: 'none' }, { filter: GLOW }], { duration: 200, fill: 'forwards' });
		await pencil.animate([{ filter: 'none' }, { filter: GLOW }], {
			duration: 300,
			fill: 'forwards'
		}).finished;
		// the aura lifts it off: its weight's gone so the rope springs back up + takes Ka up with it,
		// Ka settles + gets pinned wherever it ends up. meanwhile the pencil goes to where the
		// rubbing out starts
		held.collisionFilter.mask = 0;
		Body.setStatic(held, true);
		// (from now, so it gets its full time to settle again)
		pieces[1].held = false;
		unpin(pieces[1]);
		const way = erase.pts.map(([t, x, y]) => ({ t, x: x + sec.x, y: y + sec.y }));
		const lift = (async () => {
			const from = { x: held.position.x, y: held.position.y, a: held.angle };
			const to = by(way[0]);
			const a1 = ERASE_A + 2 * Math.PI * Math.round((from.a - ERASE_A) / (2 * Math.PI));
			await tween(0.6, (s) => {
				const e = smooth(s);
				Body.setPosition(held, { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e) });
				Body.setAngle(held, lerp(from.a, a1, e));
			});
		})();
		{
			const t0 = clock;
			const calm = () => ropes.every((r) => r.links.every((l) => l.speed < 0.05));
			await until(() => allHome() && (calm() || clock - t0 > 4));
		}
		await lift;

		// 6. rubs them out along the path drawn with record erase, same timing as it was drawn
		{
			const t0 = clock;
			let i = 1;
			lastStamp = null;
			erasing = true;
			await until(() => {
				const t = clock - t0;
				while (i < way.length - 1 && way[i].t < t) i++;
				const [a, b] = [way[i - 1], way[i]];
				const u = clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
				Body.setPosition(held, by({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) }));
				return t >= way[way.length - 1].t;
			});
		}
		erasing = false;
		// (the frames only got part way to the last spot)
		stamp({ x: held.position.x, y: held.position.y, a: held.angle });

		// 7. aura off, pencil just drops off the screen, magnet goes
		magnet.animate([{ filter: GLOW }, { filter: 'none' }], { duration: 200, fill: 'forwards' });
		pencil.animate([{ filter: GLOW }, { filter: 'none' }], { duration: 200, fill: 'forwards' });
		Body.setStatic(held, false);
		// (it had thick air on from lying on the rope, it fell in slow motion)
		held.frictionAir = 0;
		Body.setVelocity(held, { x: 0, y: 0 });
		Body.setAngularVelocity(held, rand(-0.01, 0.01));
		await until(() => toScreen(held.position).y > innerHeight + PEN_H);
		Composite.remove(world, held);
		pen = null;
		pencil.style.visibility = 'hidden';
		await magnet.animate([{ transform: 'translateY(0)' }, { transform: high }], cheap).finished;
		magnet.style.visibility = 'hidden';
	} finally {
		cancelAnimationFrame(raf);
		Engine.clear(engine);
		wipe();
		for (const el of hammers) el.remove();
		for (const el of [magnet, pencil]) {
			el.getAnimations().forEach((a) => a.cancel());
			el.style.transform = '';
		}
		// pinned ones stay just where they settled, anything else goes home
		for (const p of pieces) if (p.state !== 'home') p.el.style.transform = '';
		for (const el of els) el.style.opacity = '1';
		magnet.style.visibility = pencil.style.visibility = 'hidden';
	}
}
