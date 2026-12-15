// the show solution bit on the ice slide. the numbers in the new table are the real ones, moved about
// with transforms. matter.js does the physics: the hammers + the numbers
import Matter from 'matter-js';

const { Engine, Bodies, Body, Composite, Events, Vertices } = Matter;

type V = { x: number; y: number };
type P = { x: number; y: number; r: number }; // offset from home + rotation in deg
type Piece = { el: HTMLElement; home: V; off: V; w: number; h: number; body?: Matter.Body };

const G = 2600; // gravity, px/s²
const STEP = 1000 / 60;
// bars are this thick (going down from the line) so fast pieces cant go straight through them
const T = 400;
// everything plays this much faster than real time
const SPEED = 1.15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms / SPEED));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// bright + layered so it reads as white, not grey-blue on the pink
const GLOW = 'drop-shadow(0 0 2px #fff) drop-shadow(0 0 5px #fff) drop-shadow(0 0 10px #fff)';
const SMALL = 90; // hammer heights, px
const GIANT = 420;
// the hammer picture (head down), fractions of its size: handle box + head outline
const HANDLE = { l: 0.28, r: 0.7, t: 0, b: 0.74 };
// the head's real outline, its bottom left corner is cut off in the picture. a box there stuck out
// past the pixels + the giant one was hitting the table with thin air
const HEAD_PTS = [
	[0.115, 0.7], [0.928, 0.7], [0.998, 0.77], [0.998, 0.98], [0.945, 1], [0.266, 1], [0.01, 0.84], [0.01, 0.77]
]; // prettier-ignore

// what can hit what. bars are the table lines
const TABLE = 1, BAR_I = 2, BAR_C = 4, BAR_E = 8, P_I = 16, P_C = 32, P_E = 64, P_E2 = 128, WALL = 256, HAM = 512, FLOOR = 1024; // prettier-ignore
// spins are in radians per 60th of a second (matter's units), so keep them small

export async function solve(opts: {
	root: HTMLElement; // the scrolling bit
	from: HTMLElement; // the vinegar table
	to: HTMLElement; // the new one
	hammer: HTMLImageElement; // gets copied, one per hammer
	magnet: HTMLElement;
}) {
	const { root, from, to, hammer, magnet } = opts;

	// (the page stops them scrolling while its playing, the camera's ours)
	// pieces flying below the content make the page longer for a moment, the camera mustnt follow
	// that or the browser yanks it back up when they land (looks like the table shaking)
	const most = root.scrollHeight - root.clientHeight;

	// page = coords inside the scrolling content, so things stay put while the camera moves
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
		return { x: p.x, y: p.y, w: b.width, h: b.height, b: p.y + b.height };
	};

	// start fresh (replay)
	const pieces = [...to.querySelectorAll<HTMLElement>('[data-piece]')];
	const old = ['C0', 'C2', 'C3'].map((k) =>
		from.querySelector<HTMLElement>(`[data-spot="${k}"] > span`)!
	);
	for (const el of [...pieces, from, magnet]) {
		el.getAnimations().forEach((a) => a.cancel());
		el.style.transform = '';
	}
	for (const el of pieces) el.style.opacity = '0';
	for (const el of old) el.style.opacity = '';

	// each number gets a box round just its ink, so it sits right on the lines
	const ctx = document.createElement('canvas').getContext('2d')!;
	function measure(el: HTMLElement): Piece {
		const b = el.getBoundingClientRect();
		// a 0 size inline-block sits on the baseline
		const probe = document.createElement('span');
		probe.style.cssText = 'display:inline-block;width:0;height:0';
		el.append(probe);
		const base = probe.getBoundingClientRect().y;
		probe.remove();
		const cs = getComputedStyle(el);
		ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
		const m = ctx.measureText(el.textContent!.trim());
		const ink = {
			l: b.x - m.actualBoundingBoxLeft,
			r: b.x + m.actualBoundingBoxRight,
			t: base - m.actualBoundingBoxAscent,
			b: base + m.actualBoundingBoxDescent
		};
		const mid = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
		return {
			el,
			home: toPage(mid.x, mid.y),
			off: { x: (ink.l + ink.r) / 2 - mid.x, y: (ink.t + ink.b) / 2 - mid.y },
			w: ink.r - ink.l,
			h: ink.b - ink.t
		};
	}
	const piece: Record<string, Piece> = Object.fromEntries(
		pieces.map((el) => [el.dataset.piece!, measure(el)])
	);

	// physics. lines in the new table: under the I row, under C, and the bottom of E
	const engine = Engine.create({ gravity: { x: 0, y: G / 1000 } });
	const row = (k: string) => box(to.querySelector(`[data-row="${k}"]`)!);
	const tb = box(to.querySelector('.grid')!);
	const bar = (y: number, category: number, mask: number) =>
		Bodies.rectangle(tb.x + tb.w / 2, y + T / 2, tb.w, T, {
			isStatic: true,
			friction: 0.9,
			frictionStatic: 2,
			collisionFilter: { category, mask }
		});
	Composite.add(engine.world, [
		bar(row('C').y, BAR_I, P_I),
		bar(row('E').y, BAR_C, P_C),
		bar(row('E').b, BAR_E, P_E | P_E2),
		// walls at both ends so nothing rolls off the table
		...[tb.x - 30, tb.x + tb.w + 30].map((x) =>
			Bodies.rectangle(x, tb.y + tb.h / 2, 60, tb.h * 3, {
				isStatic: true,
				collisionFilter: { category: WALL, mask: P_I | P_C | P_E | P_E2 }
			})
		)
	]);
	function drop(p: Piece, at: V, category: number, mask: number) {
		p.body = Bodies.rectangle(at.x, at.y, p.w, p.h, {
			restitution: 0.4,
			friction: 0.9,
			frictionStatic: 2,
			frictionAir: 0.001,
			chamfer: { radius: 2 },
			collisionFilter: { category, mask }
		});
		Composite.add(engine.world, p.body);
		p.el.style.opacity = '1';
	}
	// velocity in px/s, matter wants px per 60th of a second
	const push = (b: Matter.Body, v: V) => Body.setVelocity(b, { x: v.x / 60, y: v.y / 60 });
	// where the body ends up when its ink sits on line y in its own column
	const landing = (p: Piece, y: number) => ({ x: p.home.x + p.off.x, y: y - p.h / 2 });

	// the loop: physics, whatever the current bit needs, draw everything, move the camera
	const live = () => Object.values(piece).filter((p) => p.body);
	const drawn = new Set<() => void>();
	let cam: (() => number) | null = null; // page y to keep in the middle
	let keep: (() => number[]) | null = null; // page ys that mustnt leave the screen
	const jobs = new Set<(dt: number) => void>();
	let physics = true;
	let raf = 0;
	let then = performance.now();
	let spare = 0;
	function frame(now: number) {
		spare = Math.min(spare + (now - then) * SPEED, STEP * 4);
		then = now;
		while (spare >= STEP) {
			if (physics) Engine.update(engine, STEP);
			jobs.forEach((job) => job(STEP / 1000));
			spare -= STEP;
		}
		if (cam) {
			// eases there but never faster than 40px a frame, and whatever's in keep stays on screen
			const h = view().height;
			const go = (cam() - (root.scrollTop + h / 2)) * 0.06;
			let top = root.scrollTop + Math.max(-40, Math.min(40, go));
			for (const y of keep?.() ?? []) top = Math.min(Math.max(top, y - h + 120), y - 120);
			root.scrollTop = Math.min(top, most);
		}
		if (physics) for (const p of live()) draw(p);
		drawn.forEach((d) => d());
		raf = requestAnimationFrame(frame);
	}
	// landing corner first makes them roll off sideways, so ease off the sideways bit + the spin a
	// little. thrown ones are left alone
	const thrown = new Set<Matter.Body>();
	jobs.add(() => {
		for (const p of live()) {
			const b = p.body!;
			if (thrown.has(b)) continue;
			Body.setVelocity(b, { x: b.velocity.x * 0.95, y: b.velocity.y });
			Body.setAngularVelocity(b, b.angularVelocity * 0.95);
		}
	});
	raf = requestAnimationFrame(frame);
	function draw(p: Piece) {
		const b = p.body!;
		const c = Math.cos(b.angle);
		const s = Math.sin(b.angle);
		// the ink is off centre in the element, so that offset turns with it
		const x = b.position.x - (p.off.x * c - p.off.y * s);
		const y = b.position.y - (p.off.x * s + p.off.y * c);
		p.el.style.transform = `translate(${x - p.home.x}px, ${y - p.home.y}px) rotate(${b.angle}rad)`;
	}
	// runs a job every step till it says its done
	const until = (job: (dt: number) => boolean) =>
		new Promise<void>((done) => {
			const run = (dt: number) => {
				if (!job(dt)) return;
				jobs.delete(run);
				done();
			};
			jobs.add(run);
		});
	// once nothings moving much (or it gave up waiting)
	function settled(ps: Piece[], most: number) {
		let still = 0;
		let waited = 0;
		return until((dt) => {
			waited += dt * 1000;
			const moving = ps.some((p) => !p.body || p.body.speed > 0.15 || p.body.angularSpeed > 0.01);
			still = moving ? 0 : still + 1;
			return still > 20 || waited > most;
		});
	}
	// the first time a hits something that passes the test, once matter's done with that hit
	function hits(a: Matter.Body, test: (other: Matter.Body) => boolean) {
		return new Promise<Matter.Body>((done) => {
			const look = (ev: Matter.IEventCollision<Matter.Engine>) => {
				for (const pr of ev.pairs) {
					const [x, y] = [pr.bodyA.parent, pr.bodyB.parent];
					const other = x === a ? y : y === a ? x : null;
					if (!other || !test(other)) continue;
					Events.off(engine, 'collisionStart', look);
					const after = () => {
						Events.off(engine, 'afterUpdate', after);
						done(other);
					};
					Events.on(engine, 'afterUpdate', after);
					return;
				}
			};
			Events.on(engine, 'collisionStart', look);
		});
	}
	// throw it up + over to its spot on line y. it goes through everything on the way
	function fling(p: Piece, y: number, mask: number, t: number) {
		const b = p.body!;
		const end = landing(p, y);
		push(b, { x: (end.x - b.position.x) / t, y: (end.y - b.position.y - 0.5 * G * t * t) / t });
		b.collisionFilter.mask = WALL;
		thrown.add(b);
		// just before it lands it gets its line back + stops skidding sideways like the rest
		until(() => {
			const gap = y - (b.position.y + p.h / 2);
			if (b.velocity.y <= 0 || gap < 2 || gap > 60) return false;
			b.collisionFilter.mask = mask;
			thrown.delete(b);
			return true;
		});
	}

	// the vinegar table as a body, just its outline (top, bottom, both ends) so hammers can hit any
	// side of it. it stays put
	// the old table, its sides where its lines end, top + bottom just round the text (its own box has
	// a lot of padding above + below the hammers were hitting thin air on)
	const a = (() => {
		const g = box(from);
		const range = document.createRange();
		const walk = document.createTreeWalker(from, NodeFilter.SHOW_TEXT);
		let t = Infinity;
		let b = -Infinity;
		for (let n = walk.nextNode(); n; n = walk.nextNode()) {
			if (!n.textContent!.trim()) continue;
			range.selectNodeContents(n);
			const r = range.getBoundingClientRect();
			t = Math.min(t, toPage(0, r.y).y);
			b = Math.max(b, toPage(0, r.bottom).y);
		}
		return { ...g, y: t, b, h: b - t };
	})();
	const table = Body.create({
		parts: [
			Bodies.rectangle(a.x + a.w / 2, a.y + 20, a.w, 40),
			Bodies.rectangle(a.x + a.w / 2, a.b - 20, a.w, 40),
			Bodies.rectangle(a.x + 20, a.y + a.h / 2, 40, a.h),
			Bodies.rectangle(a.x + a.w - 20, a.y + a.h / 2, 40, a.h)
		],
		friction: 0.6,
		collisionFilter: { category: TABLE, mask: HAM }
	});
	Body.setStatic(table, true);
	Composite.add(engine.world, table);

	// a hammer flying from start to end in t seconds (start + end are where its middle is)
	const hammers: { el: HTMLImageElement; body: Matter.Body }[] = [];
	function throwHammer(size: number, start: V, end: V, t: number, tilt: number, spin: number) {
		const w = (size * 417) / 714;
		const el = hammer.cloneNode() as HTMLImageElement;
		el.style.width = `${w}px`;
		hammer.after(el);
		// picture's top left
		const at = { x: start.x - w / 2, y: start.y - size / 2 };
		const part = (f: typeof HANDLE) =>
			Bodies.rectangle(
				at.x + ((f.l + f.r) / 2) * w,
				at.y + ((f.t + f.b) / 2) * size,
				(f.r - f.l) * w,
				(f.b - f.t) * size
			);
		const pts = HEAD_PTS.map(([x, y]) => ({ x: at.x + x * w, y: at.y + y * size }));
		const mid = Vertices.centre(pts);
		const head = Bodies.fromVertices(mid.x, mid.y, [pts]);
		const body = Body.create({
			parts: [part(HANDLE), head],
			restitution: 0.25,
			friction: 0.7,
			frictionAir: 0,
			// only the table, they were hitting each other in the air + bouncing off nothing
			collisionFilter: { category: HAM, mask: TABLE }
		});
		Body.setDensity(body, 0.004);
		// the picture turns round the body's middle
		const d = { x: at.x - body.position.x, y: at.y - body.position.y };
		el.style.transformOrigin = `${-d.x}px ${-d.y}px`;
		Body.setAngle(body, tilt);
		push(body, { x: (end.x - start.x) / t, y: (end.y - start.y - 0.5 * G * t * t) / t });
		Body.setAngularVelocity(body, spin);
		Composite.add(engine.world, body);
		hammers.push({ el, body });
		const show = () => {
			const s = toScreen(body.position);
			el.style.transform = `translate(${s.x + d.x}px, ${s.y + d.y}px) rotate(${body.angle}rad)`;
			// gone off the bottom
			if (s.y < innerHeight + size * 2) return;
			Composite.remove(engine.world, body);
			el.remove();
			drawn.delete(show);
		};
		show();
		el.style.visibility = 'visible';
		drawn.add(show);
		return body;
	}

	try {
		// 1. right up to the top
		cam = () => view().height / 2;
		await sleep(1800);

		// 2. hammers. some dropped on top at an angle, some chucked hard at the ends + from underneath.
		// the ones that dont land on top bounce off + fall away. nothing happens
		const edge = { l: toPage(-150, 0).x, r: toPage(innerWidth + 150, 0).x };
		const sky = root.scrollTop - 200;
		const ground = root.scrollTop + view().height + 120;
		const on = (f: number) => ({ x: a.x + f * a.w, y: a.y - 40 });
		const under = (f: number) => ({ x: a.x + f * a.w, y: a.b + 20 });
		const mid = (f: number) => a.y + f * a.h;
		throwHammer(SMALL, { x: on(0.3).x - 260, y: sky }, on(0.3), 0.75, -0.6, 0.05); // top
		await sleep(1000);
		throwHammer(
			SMALL,
			{ x: edge.r, y: mid(0.2) },
			{ x: a.x + a.w - 40, y: mid(0.5) },
			0.45,
			1.2,
			-0.25
		); // right end
		await sleep(700);
		throwHammer(SMALL, { x: on(0.4).x - 250, y: ground }, under(0.4), 0.5, -0.4, 0.2); // underneath
		await sleep(450);
		throwHammer(SMALL, { x: edge.l, y: mid(0.1) }, { x: a.x - 20, y: mid(0.6) }, 0.4, -1.3, 0.22); // left end
		await sleep(600);
		throwHammer(SMALL, { x: on(0.75).x + 220, y: sky }, on(0.75), 0.7, 0.8, -0.06); // top
		await sleep(300);
		throwHammer(
			SMALL,
			{ x: edge.r, y: mid(0.6) },
			{ x: a.x + a.w - 40, y: mid(0.75) },
			0.35,
			1.6,
			-0.3
		); // right end
		await sleep(500);
		throwHammer(SMALL, { x: on(0.75).x + 260, y: ground }, under(0.75), 0.5, 0.5, -0.2); // underneath
		await sleep(1300);

		// 3. then a giant one flies in from the right + whacks the end of the table. the other hammers go
		// flying + the xs get knocked up out of the table, then drop into the same columns in the new one
		const giant = throwHammer(
			GIANT,
			{ x: edge.r + GIANT * 0.4, y: mid(0.2) },
			{ x: a.x + a.w + GIANT * 0.05, y: mid(0.5) },
			0.55,
			1.45,
			-0.01
		);
		// (or after a bit, in case it somehow misses)
		await Promise.race([
			hits(giant, (o) => o === table),
			sleep(2500)
		]);
		for (const { body } of hammers) {
			body.collisionFilter.mask = 0;
			const side = Math.sign(body.position.x - (a.x + a.w / 2)) || 1;
			// knocked away, they keep whatever turn they already had, no extra spin put on
			if (body === giant) push(body, { x: 300, y: -450 });
			else push(body, { x: side * (350 + Math.random() * 350), y: -700 - Math.random() * 400 });
		}
		const xs = ['C0', 'C2', 'C3'].map((k) => piece[k]);
		xs.forEach((p, i) => {
			const o = old[i].getBoundingClientRect();
			const at = toPage(o.x + o.width / 2, o.y + o.height / 2);
			old[i].style.opacity = '0';
			drop(p, { x: at.x + p.off.x, y: at.y + p.off.y }, P_C, BAR_C | P_C | P_E2 | WALL);
			// the whack pops them up + spinning (away from the hit) so you see them go
			push(p.body!, { x: -120 - i * 40, y: -650 - i * 80 });
			Body.setAngularVelocity(p.body!, -0.08 - i * 0.03);
		});
		cam = () => xs.reduce((y, p) => y + p.body!.position.y, 0) / xs.length;
		keep = () => xs.map((p) => p.body!.position.y);
		// on the way down they drift over into their own column
		const lineC = row('E').y;
		const steer = () => {
			for (const p of xs) {
				const b = p.body!;
				const dy = lineC - p.h / 2 - b.position.y;
				if (dy < 40 || b.velocity.y < 0) continue;
				const g = G / 3600; // px per step²
				const t = (-b.velocity.y + Math.sqrt(b.velocity.y ** 2 + 2 * g * dy)) / g;
				Body.setVelocity(b, { x: (landing(p, lineC).x - b.position.x) / t, y: b.velocity.y });
			}
		};
		jobs.add(steer);
		await sleep(400);
		await settled(xs, 1500);
		jobs.delete(steer);
		keep = null;

		// 4. the rest come down fast from the top. some bounce off the bottom of the screen up into
		// place, the 0.096 clips the 0.10 on the way past, the left 0.0042 hits the +x + gets knocked home
		const b0 = box(to);
		cam = () => b0.y + b0.h / 2;
		await sleep(150);
		const top = root.scrollTop - 40;
		const floor = Bodies.rectangle(
			tb.x + tb.w / 2,
			root.scrollTop + view().height + T / 2,
			4000,
			T,
			{
				isStatic: true,
				collisionFilter: { category: FLOOR, mask: P_I | P_E }
			}
		);
		Composite.add(engine.world, floor);
		const rows = { I: row('C').y, E: row('E').b };
		const rest: [string, number, number, number, number][] = [
			['I0', -30, 0.012, P_I, BAR_I | WALL | P_I | P_E],
			['I2', 25, -0.01, P_I, FLOOR],
			['I3', -20, 0.014, P_I, BAR_I | WALL | P_I],
			['E3', -25, 0.01, P_E, FLOOR],
			['E0', 10, -0.008, P_E, BAR_E | WALL | P_E | P_I]
		];
		for (const [k, dx, spin, cat, mask] of rest) {
			const p = piece[k];
			drop(p, { x: p.home.x + p.off.x + dx, y: top }, cat, mask);
			push(p.body!, { x: 0, y: 1100 });
			Body.setAngularVelocity(p.body!, spin);
			const line = k[0] === 'I' ? rows.I : rows.E;
			const own = cat === P_I ? BAR_I | WALL | P_I : BAR_E | WALL | P_E;
			// off the bottom of the screen + back up
			if (mask === FLOOR) hits(p.body!, (o) => o === floor).then(() => fling(p, line, own, 0.9));
			await sleep(110);
		}
		// the 0.096 knocks the 0.10 then carries on down through it
		const e0 = piece.E0.body!;
		hits(e0, (o) => o === piece.I0.body).then(() => (e0.collisionFilter.mask &= ~P_I));
		await sleep(200);
		const e2 = piece.E2;
		const plus = piece.C3;
		drop(e2, { x: plus.body!.position.x, y: top }, P_E2, P_C | WALL);
		push(e2.body!, { x: 0, y: 1100 });
		Body.setAngularVelocity(e2.body!, 0.015);
		hits(e2.body!, (o) => o === plus.body).then(() => {
			fling(e2, rows.E, BAR_E | WALL | P_E, 0.9);
			Body.setAngularVelocity(e2.body!, -0.06);
			// and the +x gets bumped + spun
			push(plus.body!, { x: 120, y: -380 });
			Body.setAngularVelocity(plus.body!, 0.08);
		});
		await sleep(1500);
		await settled(Object.values(piece), 4000);

		// 5. magnet comes down from above the screen to the top of it, glows, everything floats upright
		physics = false;
		cam = null;
		const now = new Map<HTMLElement, P>();
		for (const p of Object.values(piece)) {
			const m = new DOMMatrix(getComputedStyle(p.el).transform);
			now.set(p.el, { x: m.e, y: m.f, r: (Math.atan2(m.b, m.a) * 180) / Math.PI });
		}
		const B = to.getBoundingClientRect();
		const size = 110;
		const stay = view().y + 8;
		magnet.style.width = `${size}px`;
		magnet.style.left = `${B.left + B.width / 2 - size / 2}px`;
		magnet.style.top = `${stay}px`;
		magnet.style.visibility = 'visible';
		const high = `translateY(${-stay - size - 40}px)`;
		// steady speed, like a cheap cartoon
		const cheap = { duration: 700 / SPEED, easing: 'linear', fill: 'forwards' } as const;
		await magnet.animate([{ transform: high }, { transform: 'translateY(0)' }], cheap).finished;
		magnet.animate([{ filter: 'none' }, { filter: GLOW }], { duration: 200, fill: 'forwards' });
		await Promise.all(
			[...now].map(async ([el, p], i) => {
				await sleep(i * 70);
				el.animate([{ filter: 'none' }, { filter: GLOW }], { duration: 300, fill: 'forwards' });
				const frames = Array.from({ length: 41 }, (_, j) => {
					const t = j / 40;
					const x = lerp(p.x, 0, t);
					const y = lerp(p.y, 0, t) - 26 * 4 * t * (1 - t);
					return { transform: `translate(${x}px, ${y}px) rotate(${lerp(p.r, 0, t)}deg)` };
				});
				await el.animate(frames, { duration: 700 / SPEED, fill: 'forwards' }).finished;
			})
		);
		await sleep(500);
		magnet.animate([{ filter: GLOW }, { filter: 'none' }], { duration: 200, fill: 'forwards' });
		await magnet.animate([{ transform: 'translateY(0)' }, { transform: high }], cheap).finished;
		magnet.style.visibility = 'hidden';
		await Promise.all(
			[...now.keys()].map(
				(el) => el.animate([{ filter: GLOW }, { filter: 'none' }], { duration: 500 }).finished
			)
		);
	} finally {
		// all back in place, clear up. vinegar table gets its xs back
		cancelAnimationFrame(raf);
		Engine.clear(engine);
		for (const h of hammers) h.el.remove();
		for (const el of [...pieces, from, magnet]) {
			el.getAnimations().forEach((a) => a.cancel());
			el.style.transform = '';
		}
		magnet.style.visibility = 'hidden';
		for (const el of old) el.style.opacity = '';
		for (const el of pieces) el.style.opacity = '1';
	}
}
