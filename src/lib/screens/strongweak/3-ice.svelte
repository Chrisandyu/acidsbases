<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import Arrow from '$lib/components/Arrow.svelte';
	import Button from '$lib/components/Button.svelte';
	import Fraction from '$lib/components/Fraction.svelte';
	import { chem } from '$lib/chem';
	import { solve } from '$lib/fall';
	import { general } from '$lib/ingeneral';
	import magnet from '$lib/assets/magnet.png';
	import hammer from '$lib/assets/hammer.png';
	import pencil from '$lib/assets/pencil.png';

	// typed text -> number. takes 0.0038, 3.8e-3, 3.8x10^-3, −
	function num(s = '') {
		const t = s
			.replace(/\s/g, '')
			.replace(/[−–]/g, '-')
			.replace(/(x|×|\*)10\^/i, 'e');
		return t ? Number(t) : NaN;
	}
	const norm = (s = '') => s.replace(/\s/g, '').replace(/[−–]/g, '-').toLowerCase();
	const near = (a: number, b: number) => (s: string) => num(s) >= a && num(s) <= b;
	const oneOf =
		(...ok: string[]) =>
		(s: string) =>
			ok.includes(norm(s));

	// every blank: how to check it + what it shows once its right
	const blanks: Record<string, { test: (s: string) => boolean; show: string; w?: string }> = {
		I0: { test: (s) => num(s) === 0.8, show: '0.80' },
		I2: { test: (s) => num(s) === 0, show: '0' },
		I3: { test: (s) => num(s) === 0, show: '0' },
		C0: { test: oneOf('-x'), show: '−x' },
		C3: { test: oneOf('+x', 'x'), show: '+x' },
		E0: { test: oneOf('0.80-x', '0.8-x'), show: '0.80 − x', w: 'w-36' },
		E3: { test: oneOf('x', '+x', '0+x'), show: 'x' },
		x: { test: near(3.75e-3, 3.85e-3), show: '', w: 'w-40' },
		pH: { test: near(2.41, 2.43), show: '' }
	};
	const typed = $state<Record<string, string>>({});
	const ok = $state<Record<string, boolean>>({});
	const bad = $state<Record<string, boolean>>({});

	function type(key: string, value: string) {
		typed[key] = value;
		bad[key] = false;
		if (!blanks[key].test(value)) return;
		ok[key] = true;
		// the box turns into text, so move on to the next one
		tick().then(() => root.querySelector<HTMLInputElement>('input[data-blank]')?.focus());
	}
	// which box has our cursor. it lives at the end of the text, no moving it about
	let focused = $state<string | null>(null);
	function toEnd(e: Event, key: string) {
		const box = e.currentTarget as HTMLInputElement;
		focused = key;
		box.setSelectionRange(box.value.length, box.value.length);
	}
	const stay = (e: KeyboardEvent) =>
		['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) &&
		e.preventDefault();
	// enter or clicking away with something wrong in it
	function miss(key: string) {
		if (typed[key] && !ok[key]) bad[key] = true;
	}
	function idk(keys: string[]) {
		for (const k of keys) ok[k] = true;
	}
	const all = (keys: string[]) => keys.every((k) => ok[k]);
	const initial = ['I0', 'I2', 'I3'];
	const change = ['C0', 'C3'];
	const equilibrium = ['E0', 'E3']; // E2 is x, it goes in with the walkthrough

	// the walkthrough after the I row, one line each. spot = what the light is on, none = light opens up.
	// add = tacks onto the line before instead of replacing it, br = on its own line under it.
	// also = more lights that come in too
	type Talk = { say: string; spot: string | null; add?: boolean; br?: boolean; also?: string[] };
	const talk: Talk[] = [
		{ say: 'We have Ka', spot: 'ka' },
		{ say: 'and we are trying to find [H3O+] at equilibrium', spot: 'h3o', add: true },
		{ say: 'so we define it as x', spot: 'h3o', add: true, br: true, also: ['C2', 'E2'] },
		{
			say: 'Since we know Ka, if we write everything in terms of x we can solve for x and get the pH',
			spot: 'ka'
		},
		{ say: 'The amount of conjugate base at eq. is equal to the amount of H3O+ that has been created', spot: 'base' },
		{
			say: 'And the amount of leftover acid at eq. is the initial acid amount of acid minus the amount that disassociated',
			spot: 'acid'
		},
		{ say: 'So fill out the ice table!', spot: null }
	];

	// after the table: Ka slides down, then 1 [H3O+] -> x, 2 [CH3COO-] -> x, 3 [CH3COOH] -> 0.80 - x,
	// 4 Ka -> its number + the 5% rule
	let sub = $state(0);
	let started = $state(false);
	let lit = $state(false); // goes dark first, then the light comes in
	let line = $state(0); // which talk line
	function start() {
		started = true;
		setTimeout(() => (lit = true), 1200);
	}
	// debug: straight past the walkthrough, everything filled in
	function skip() {
		started = lit = true;
		for (const k of Object.keys(blanks)) ok[k] = true;
		line = talk.length;
		sub = 4;
	}

	const stage = $derived(
		!started
			? 0
			: !all(initial)
				? 1
				: line < talk.length
					? 2
					: !all(change) || !all(equilibrium)
						? 3
						: !ok.x
							? 4
							: !ok.pH
								? 5
								: 6
	);
	// x for H3O+ goes in once its been explained
	const xIn = $derived(stage > 2 || (stage === 2 && line >= 2));

	// what the light is on + what it says
	const target = $derived(
		!lit ? null : stage === 1 ? initial.find((k) => !ok[k])! : stage === 2 ? talk[line].spot : null
	);
	// the caption on screen: every line that goes together, the later ones fade in when its their turn
	const first = $derived.by(() => {
		let i = Math.min(line, talk.length - 1);
		while (talk[i].add) i--;
		return i;
	});
	const parts = $derived.by(() => {
		if (!lit) return [];
		if (stage === 1) return [{ say: 'How much of each initial reactant do we have?', spot: null }];
		if (stage !== 2) return [];
		let end = first + 1;
		while (talk[end]?.add) end++;
		return talk.slice(first, end);
	});
	const caption = $derived(stage === 2 ? talk[line].say : parts.map((t) => t.say).join(' '));

	// each line waits long enough to read it, click skips
	$effect(() => {
		if (stage !== 2) return;
		const wait = setTimeout(next, 3200 + caption.length * 75);
		return () => clearTimeout(wait);
	});
	const next = () => line++;
	// Ka gets its subscript
	const shown = (s: string) =>
		chem(s).replace(/Ka\b/g, '<span class="text-red">K<sub>a</sub></span>');

	// the spotlights. a full screen dark layer with round holes cut in it, eased every frame so they
	// follow scrolling too. each light flies in from its own spot offscreen. from = where it starts
	type From = (b: DOMRect, r: number) => [number, number];
	const offBR: From = (b, r) => [innerWidth + r, innerHeight + r];
	const offTL: From = (b, r) => [-r, -r];
	const offBL: From = (b, r) => [-r, innerHeight + r];
	const offTop: From = (b, r) => [b.x + b.width / 2, -r];
	type Want = { spot: string; from: From };
	// which lights should be on right now. the initial ones all shut once theyre filled, the walkthrough
	// one comes in fresh
	const wanted = $derived.by(() => {
		const w: Record<string, Want> = {};
		if (!lit) return w;
		if (stage === 1) {
			w.I0 = { spot: 'I0', from: offBR };
			if (ok.I0) w.I2 = { spot: 'I2', from: offTL };
			if (ok.I2) w.I3 = { spot: 'I3', from: offBL };
			// second light comes down from the top onto the 0.80M till they put it in
			if (!ok.I0) w.given = { spot: 'given', from: offTop };
		}
		if (stage === 2) {
			const t = talk[line];
			if (t.spot) w.main = { spot: t.spot, from: offBR };
			t.also?.forEach((spot, i) => (w[`also${i}`] = { spot, from: i ? offTL : offBL }));
		}
		return w;
	});

	// a = how dark. mask = the holes, worked out every frame
	let a = $state(0);
	let mask = $state('none');
	let root = $state<HTMLDivElement>();
	onMount(() => {
		// f = how open the hole is
		let lights: Record<string, { x: number; y: number; r: number; f: number }> = {};
		let raf = 0;
		let then = performance.now();
		function frame(now: number) {
			const dt = Math.min(0.05, (now - then) / 1000);
			then = now;
			const ease = (v: number, want: number, rate: number) =>
				v + (want - v) * (1 - Math.exp(-dt * rate));
			// hole big enough that the thing sits well inside the clear middle bit
			const size = (b: DOMRect) => (Math.hypot(b.width, b.height) / 2 + 30) / 0.7;
			const keys = Object.keys(wanted);
			// all dark first, then dark while anything's lit
			if ((started && !lit) || keys.length) a = ease(a, 1, 2.5);
			else if (a > 0.01) {
				// nothing left to light: zoom out at a steady speed till even the dark ring is past every
				// corner, only then fade
				let gone = true;
				for (const l of Object.values(lights)) {
					const far = Math.hypot(Math.max(l.x, innerWidth - l.x), Math.max(l.y, innerHeight - l.y));
					if (0.9 * l.r > far) continue;
					l.r += 3000 * dt;
					gone = false;
				}
				if (gone) a = ease(a, 0, 4);
			} else lights = {};
			for (const k of keys) {
				const w = wanted[k];
				const el = root!.querySelector(`[data-spot="${w.spot}"]`);
				if (!el) continue;
				const b = el.getBoundingClientRect();
				const x = b.x + b.width / 2;
				const y = b.y + b.height / 2;
				const r = size(b);
				if (!lights[k]) {
					const [sx, sy] = w.from(b, r);
					lights[k] = { x: sx, y: sy, r, f: 1 };
				}
				const l = lights[k];
				lights[k] = {
					x: ease(l.x, x, 3.5),
					y: ease(l.y, y, 3.5),
					r: ease(l.r, r, 6),
					f: ease(l.f, 1, 6)
				};
			}
			// lights that arent wanted any more shut where they are
			if (keys.length)
				for (const k of Object.keys(lights)) {
					if (wanted[k]) continue;
					lights[k].f = ease(lights[k].f, 0, 4);
					if (lights[k].f < 0.01) delete lights[k];
				}
			const shown = Object.values(lights);
			mask = shown.length ? shown.map((l) => hole(l, l.f)).join(', ') : 'none';
			raf = requestAnimationFrame(frame);
		}
		raf = requestAnimationFrame(frame);
		return () => cancelAnimationFrame(raf);
	});
	// cartoony stage light: clear middle then two flat rings, each a step darker. f closes it up
	const hole = (l: { x: number; y: number; r: number }, f = 1) => {
		const dark = (v: number) => `rgb(0 0 0 / ${1 - f * (1 - v)})`;
		return `radial-gradient(circle ${Math.max(1, l.r)}px at ${l.x}px ${l.y}px, ${dark(0)} 70%, ${dark(0.3)} 70.4% 80%, ${dark(0.62)} 80.4% 90%, black 90.4%)`;
	};
	// no scrolling while anything's playing or we're scrolling for them. typing in a box still works
	let locks = $state(0);
	let busy = $state(false); // the solution bits playing, debug buttons go
	const playing = $derived(locks > 0 || busy);
	$effect(() => {
		if (!playing) return;
		const block = (e: Event) => e.preventDefault();
		const keys = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLInputElement) return;
			if ([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key))
				e.preventDefault();
		};
		// dragging a text selection up or down scrolls the page too, so no selecting while it plays
		getSelection()?.removeAllRanges();
		root.addEventListener('wheel', block, { passive: false });
		root.addEventListener('touchmove', block, { passive: false });
		root.addEventListener('selectstart', block);
		addEventListener('keydown', keys);
		return () => {
			root.removeEventListener('wheel', block);
			root.removeEventListener('touchmove', block);
			root.removeEventListener('selectstart', block);
			removeEventListener('keydown', keys);
		};
	});
	async function locked(f: () => Promise<unknown>) {
		locks++;
		try {
			await f();
		} finally {
			locks--;
		}
	}
	// our own smooth scrolls, locked till theyre done
	const glideTo = (go: () => void) =>
		locked(async () => {
			go();
			await sleep(900);
		});

	// new thing in the light: bring it to the middle, and put the cursor in it if its a box
	$effect(() => {
		const key = target;
		if (!key) return;
		tick().then(() => {
			const el = root.querySelector(`[data-spot="${key}"]`);
			glideTo(() => el?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
			el?.querySelector('input')?.focus({ preventScroll: true });
		});
	});

	// each new bit after the table goes at the bottom, so just scroll all the way down
	const bottom = () => glideTo(() => root.scrollTo({ top: root.scrollHeight, behavior: 'smooth' }));
	$effect(() => {
		if (stage < 4) return;
		void sub;
		tick().then(bottom);
	});
	// the swaps go one at a time, first one waits for the slide
	$effect(() => {
		if (stage < 4 || sub >= 4) return;
		const wait = setTimeout(() => sub++, sub ? 2200 : PAUSE + 1600);
		return () => clearTimeout(wait);
	});
	// same colour in the E row + where it goes in Ka, so you can see where each one came from
	const tints: Record<string, [number, string]> = {
		E2: [1, 'text-blue'],
		E3: [2, 'text-green'],
		E0: [3, 'text-mauve']
	};
	const tint = (spot: string) => (tints[spot] && sub >= tints[spot][0] ? tints[spot][1] : '');
	// the Ka line comes down from the one at the top. fades in on the way so it doesnt sit right on
	// top of the original at the start
	// waits PAUSE ms after the table's done first
	const PAUSE = 800;
	function slide(node: HTMLElement) {
		const a = root.querySelector('[data-eq]')!.getBoundingClientRect();
		const b = node.getBoundingClientRect();
		node.animate(
			[
				{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)`, opacity: 0 },
				{ opacity: 1, offset: 0.15 },
				{ transform: 'none', opacity: 1 }
			],
			{ duration: 1100, delay: PAUSE, fill: 'backwards', easing: 'cubic-bezier(0.5, 0, 0.2, 1)' }
		);
	}
	// how wide each bit of the Ka line is before (a) + after (b) its swap
	const wide = $state<Record<string, number>>({});

	// their turn, ka from pH. a x 10^b
	const ka = $derived(num(typed.a) * 10 ** num(typed.b));
	let checked = $state<boolean | null>(null);
	const line_ =
		'border-b-2 bg-transparent text-center leading-[1.4em] outline-none transition-colors';
	const check = () => (checked = ka >= 1.7e-4 && ka <= 1.9e-4);
	// show solution: 1 = x line, 2 = + table (numbers get thrown in), 3 = + Ka
	let solved = $state(0);
	let tableB = $state<HTMLDivElement>();
	let magnetEl = $state<HTMLImageElement>();
	let hammerEl = $state<HTMLImageElement>();
	let pencilEl = $state<HTMLImageElement>();
	// the in general bit after it
	let generalOn = $state(false);
	// after the answer's shown, they press :) to get the in general bit
	let smile = $state(false);
	const onSmile = () =>
		locked(async () => {
			smile = false;
			await playGeneral();
		});
	let generalEl = $state<HTMLElement>();
	let ropesEl = $state<HTMLCanvasElement>();
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
	// the whole show solution run is locked, the gaps between bits too
	const reveal = () =>
		locked(async () => {
			solved = 1;
			await tick();
			bottom();
			await sleep(1500);
			solved = 2;
			await tick();
			bottom();
			await sleep(2000);
			await play();
		});
	// the numbers flying in. play again = the debug replay button
	async function play() {
		busy = true;
		try {
			// replay: the general bit goes too, it comes back after
			generalOn = false;
			smile = false;
			solved = 2;
			await solve({
				root,
				from: root.querySelector('[data-spot="table"]')!,
				to: tableB!,
				hammer: hammerEl!,
				magnet: magnetEl!
			});
			solved = 3;
			smile = true;
			await tick();
			bottom();
		} finally {
			busy = false;
		}
	}
	async function debugHammers() {
		skip();
		await tick();
		reveal();
	}
	// record = draw the rubbing out with the mouse instead of playing it
	const debugGeneral = (record = false) =>
		locked(async () => {
			skip();
			solved = 3;
			await tick();
			// the table's numbers only show once the hammer bit's put them there
			root.querySelectorAll<HTMLElement>('[data-piece]').forEach((el) => (el.style.opacity = '1'));
			bottom();
			await sleep(800);
			await playGeneral(record);
		});
	// no bottom() here, the page going down to it is the animation's job
	async function playGeneral(record = false) {
		busy = true;
		try {
			generalOn = true;
			await tick();
			await general({
				root,
				section: generalEl!,
				canvas: ropesEl!,
				magnet: magnetEl!,
				hammer: hammerEl!,
				pencil: pencilEl!,
				record
			});
		} finally {
			busy = false;
		}
	}
</script>

<!-- a blank, turns into the answer once its right. just a line so it sits into the table -->
{#snippet blank(key: string)}
	{#if ok[key]}
		<span in:fade>{@html blanks[key].show}</span>
	{:else}
		<span class="relative inline-flex">
			<input
				data-blank
				value={typed[key] ?? ''}
				oninput={(e) => type(key, e.currentTarget.value)}
				onkeydown={(e) => {
					stay(e);
					if (e.key === 'Enter') miss(key);
				}}
				onfocus={(e) => toEnd(e, key)}
				onpointerup={(e) => toEnd(e, key)}
				onblur={() => {
					focused = null;
					miss(key);
				}}
				aria-label={key}
				spellcheck="false"
				autocomplete="off"
				class="h-[1.4em] caret-transparent {blanks[key].w ?? 'w-24'} {line_} {bad[key]
					? 'border-red'
					: 'border-black/25 focus:border-peach-deep'}"
			/>
			{@render caret(key)}
		</span>
	{/if}
{/snippet}

<!-- our blinking cursor (the real one's hidden), always right after the text. the invisible copy of
 the text pushes it along. key restarts the blink so it stays solid while typing -->
{#snippet caret(key: string)}
	{#if focused === key}
		<span class="pointer-events-none absolute inset-0 flex items-center justify-center">
			<span class="invisible whitespace-pre">{typed[key] ?? ''}</span>
			{#key typed[key]}
				<span class="blink h-[1.1em] w-0.5 shrink-0 bg-black"></span>
			{/key}
		</span>
	{/if}
{/snippet}

<!-- one bit of the Ka line swapping for what goes in it. the old one fades out as the new one fades
 in, the width eases between them so the line doesnt jump. late = the new one waits for the room -->
{#snippet swap(n: number, from: string, to: string, late = false)}
	<span
		class="inline-grid grid-cols-[minmax(0,1fr)] justify-items-center whitespace-nowrap transition-[width] duration-500"
		style:width={wide[`${n}a`] && wide[`${n}b`] ? `${wide[`${n}${sub >= n ? 'b' : 'a'}`]}px` : undefined}
	>
		<span
			bind:offsetWidth={wide[`${n}a`]}
			class="[grid-area:1/1] transition-opacity duration-300 {sub >= n ? 'opacity-0' : ''}"
			>{@html from}</span
		>
		<span
			bind:offsetWidth={wide[`${n}b`]}
			class="[grid-area:1/1] transition-opacity {late
				? 'delay-500 duration-500'
				: 'delay-150 duration-500'} {sub >= n ? '' : 'opacity-0'}">{@html to}</span
		>
	</span>
{/snippet}

<!-- proper root sign, grows with whats inside. the svg's top end meets the bar -->
{#snippet sqrt(inner: string)}
	<span class="inline-flex items-stretch">
		<svg
			viewBox="0 0 24 48"
			preserveAspectRatio="none"
			class="w-[0.75em] shrink-0 overflow-visible"
			fill="none"
			stroke="currentColor"
			stroke-width="3"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path vector-effect="non-scaling-stroke" d="M2 29 L7 25.5 L13 45 L24 1.5" />
		</svg>
		<span class="border-t-[3px] border-current px-2 pt-1">{@html inner}</span>
	</span>
{/snippet}

<!-- big ice table. cells: html, '?key' for a blank, '' for nothing yet. spots names the cells for the light -->
{#snippet ice(
	names: string[],
	table: { letter: string; rest: string; cells: string[]; idk?: string[] }[],
	spots = false
)}
	<!-- spots = the main one. minmax(0,1fr) so what's in a cell never changes the column widths, both
	 tables come out the same so the numbers can drop from one into the other -->
	<div
		data-spot={spots ? 'table' : undefined}
		class="grid grid-cols-[auto_repeat(3,minmax(0,1fr)_auto)_minmax(0,1fr)] items-center text-center text-3xl text-black"
	>
		<span></span>
		{#each names as name, j (j)}
			{#if j}
				<span class="px-2">
					{#if j === 2}<Arrow reversible class="w-12" />{:else}+{/if}
				</span>
			{/if}
			<span class="py-2 font-bold">{@html chem(name)}</span>
		{/each}
		{#each table as row (row.letter)}
			<span
				data-row={row.letter}
				class="flex h-full items-center border-t-2 border-black/25 py-2.5 pr-8 text-left"
			>
				<b class="text-4xl text-peach-deep">{row.letter}</b><span class="text-lg"
					>{row.rest}</span
				>
			</span>
			{#each row.cells as cell, j (j)}
				{#if j}<span class="h-full border-t-2 border-black/25"></span>{/if}
				<span
					class="relative flex h-full items-center justify-center border-t-2 border-black/25 py-2.5"
				>
					<!-- fixed height so the row doesnt grow when a box shows up -->
					<span
						data-spot={spots && j !== 1 ? `${row.letter}${j}` : undefined}
						class="flex h-[1.6em] items-center px-1 transition-colors duration-500 {spots
							? tint(`${row.letter}${j}`)
							: ''}"
					>
						{#if j === 1}
							<!-- water is a liquid, it stays out of K -->
							—
						{:else if cell.startsWith('?')}
							{@render blank(cell.slice(1))}
						{:else if cell}
							<!-- the solution table's numbers start hidden, the show solution bit throws them in -->
							<span
								in:fade
								data-piece={spots ? undefined : `${row.letter}${j}`}
								class="inline-block {spots ? '' : 'opacity-0'}">{@html cell}</span
							>
						{/if}
					</span>
					<!-- one idk per row, hangs off the right so the columns dont change -->
					{#if row.idk && j === row.cells.length - 1}
						<button
							onclick={() => idk(row.idk!)}
							class="absolute top-1/2 left-full ml-6 -translate-y-1/2 text-xl whitespace-nowrap text-blue underline underline-offset-4"
							>idk</button
						>
					{/if}
				</span>
			{/each}
		{/each}
	</div>
{/snippet}

{#snippet idkButton(keys: string[])}
	<button onclick={() => idk(keys)} class="shrink-0 text-xl text-blue underline underline-offset-4"
		>idk</button
	>
{/snippet}

<div
	bind:this={root}
	class="h-full w-full overflow-x-hidden [scrollbar-gutter:stable] {playing
		? 'overflow-y-hidden'
		: 'overflow-y-auto'} [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)] pt-4 pb-10"
>
	<div
		class="mx-auto flex max-w-5xl flex-col gap-10 text-2xl leading-relaxed text-black"
	>
		<!-- question on the left, Ka on the right so the table fits on a laptop -->
		<div class="flex items-center justify-between gap-8">
			<section class="flex flex-col gap-2">
				<p class="text-3xl font-bold">
					What is the pH of <span data-spot="given">0.80M</span> of vinegar?
				</p>
				<p class="self-start">
					<span class="text-red">K<sub>a</sub></span> = 1.8 × 10<sup>−5</sup>
				</p>
			</section>

			<p class="text-3xl">
				<span data-eq class="inline-flex items-center gap-3 px-2">
					<span data-spot="ka" class="text-red">K<sub>a</sub></span> =
					<Fraction>
						{#snippet top()}<span data-spot="h3o">{@html chem('[H3O+]')}</span><span
								data-spot="base">{@html chem('[CH3COO-]')}</span
							>{/snippet}
						{#snippet bottom()}<span data-spot="acid">{@html chem('[CH3COOH]')}</span>{/snippet}
					</Fraction>
				</span>
			</p>
		</div>

		<section class="flex flex-col gap-3">
			{@render ice(
				['CH3COOH', 'H2O', 'H3O+', 'CH3COO-'],
				[
					{
						letter: 'I',
						rest: 'nitial',
						cells: stage >= 1 ? ['?I0', '', '?I2', '?I3'] : ['', '', '', '']
					},
					{
						letter: 'C',
						rest: 'hange',
						cells: [stage >= 3 ? '?C0' : '', '', xIn ? '+x' : '', stage >= 3 ? '?C3' : ''],
						idk: stage === 3 && !all(change) ? change : undefined
					},
					{
						letter: 'E',
						rest: 'quilibrium',
						cells: [
							stage >= 3 && all(change) ? '?E0' : '',
							'',
							xIn ? 'x' : '',
							stage >= 3 && all(change) ? '?E3' : ''
						],
						idk: stage === 3 && all(change) && !all(equilibrium) ? equilibrium : undefined
					}
				],
				true
			)}
			{#if stage === 0}
				<div class="mt-4 flex items-center gap-6 self-center">
					<Button color="peach" onclick={start}>start!</Button>
					<button onclick={debugHammers} class="text-sm text-black/40 underline">debug 1</button>
					<button onclick={() => debugGeneral()} class="text-sm text-black/40 underline"
						>debug 2</button
					>
					<!-- press, draw how the eraser goes with the mouse, let go: saved for the real thing -->
					<button onclick={() => debugGeneral(true)} class="text-sm text-black/40 underline"
						>record erase</button
					>
				</div>
			{/if}
		</section>

		<!-- Ka comes down, the E row goes into it, then solve -->
		{#if stage >= 4}
			<section data-stage="4" class="flex flex-col items-center gap-4">
				<p use:slide class="flex items-center gap-3 text-3xl">
					{@render swap(4, '<span class="text-red">K<sub>a</sub></span>', '1.8 × 10<sup>−5</sup>', true)}
					=
					<Fraction>
						<!-- the brackets stay, just whats in them swaps -->
						{#snippet top()}[{@render swap(
								1,
								chem('H3O+'),
								'<span class="text-blue">x</span>'
							)}][{@render swap(
								2,
								chem('CH3COO-'),
								'<span class="text-green">x</span>'
							)}]{/snippet}
						{#snippet bottom()}[{@render swap(
								3,
								chem('CH3COOH'),
								`<span class="text-mauve">0.80 <span class="transition-opacity duration-700 ${sub >= 4 ? 'opacity-30' : ''}">− x</span></span>`
							)}]{/snippet}
					</Fraction>
				</p>
				<p
					class="h-8 text-xl text-subtext0 transition-opacity duration-500 {sub >= 1 && sub < 4
						? ''
						: 'opacity-0'}"
				>
					(from the equilibrium row)
				</p>
				{#if sub >= 4}
					<!-- waits for the 1.8 x 10^-5 to go in -->
					<div in:fade={{ delay: 900 }} class="flex flex-col items-center gap-4">
						<p>
							<span class="text-red">K<sub>a</sub></span> is tiny so x is small compared to 0.80, so 0.80 −
							x ≈ 0.80
						</p>
						<p class="max-w-3xl text-center text-xl">
							<b class="text-green">5% rule</b>: if x is less than 5% of the initial acid/base, you can
							ignore it (i know, the rule is kinda arbitrary). Otherwise, you can solve
							the quadratic equation
						</p>
						<p class="mt-2 flex items-center gap-3 text-3xl">
							{#if ok.x}
								<span in:fade class="flex items-center gap-3">
									x = {@render sqrt('1.8 × 10<sup>−5</sup> × 0.80')}
									<span>= 3.8 × 10<sup>−3</sup> M</span>
								</span>
							{:else}
								x = {@render blank('x')} M
							{/if}
						</p>
						{#if stage === 4}{@render idkButton(['x'])}{/if}
						{#if ok.x}
							<!-- x over initial, the 5% check -->
							<p in:fade class="flex items-center gap-3 text-xl">
								<Fraction>
									{#snippet top()}x{/snippet}
									{#snippet bottom()}initial{/snippet}
								</Fraction>
								× 100 =
								<Fraction>
									{#snippet top()}3.8 × 10<sup>−3</sup>{/snippet}
									{#snippet bottom()}0.80{/snippet}
								</Fraction>
								× 100 = 0.48%
								<span class="text-green">&lt;&lt; 5% so ignoring x is ok</span>
							</p>
						{/if}
					</div>
				{/if}
			</section>
		{/if}

		{#if stage >= 5}
			<section in:fade data-stage="5" class="flex flex-col items-center gap-3">
				<p class="flex items-center gap-3 text-3xl">
					{#if ok.pH}
						<span in:fade>
							{@html chem('pH = −log[H3O+] = −log(3.8 × 10<sup>−3</sup>) = <b>2.42</b>')}
						</span>
					{:else}
						pH = {@render blank('pH')}
					{/if}
				</p>
				{#if stage === 5}{@render idkButton(['pH'])}{/if}
			</section>
		{/if}

		{#if stage >= 6}
			<div in:fade data-stage="6" class="flex flex-col gap-10">
				<hr class="rounded-full border-t-3 border-text" />

				<!-- their turn: backwards, Ka from pH -->
				<section class="flex flex-col gap-5">
					<p>
						{@html chem(
							'Ant stings have formic acid (HCOOH)<br> A 0.10 M solution of formic acid has pH of 2.38, find <span class="text-red">K<sub>a</sub></span>'
						)}
					</p>
					<div class="flex items-center gap-3">
						<span><span class="text-red">K<sub>a</sub></span> =</span>
						{#each ['a', 'b'] as part (part)}
							{#if part === 'b'}<span>× 10</span>{/if}
							<span class="relative inline-flex {part === 'a' ? '' : '-mt-6 text-xl'}">
								<input
									bind:value={typed[part]}
									disabled={solved > 0}
									oninput={() => (checked = null)}
									onkeydown={(e) => {
										stay(e);
										if (e.key === 'Enter') check();
									}}
									onfocus={(e) => toEnd(e, part)}
									onpointerup={(e) => toEnd(e, part)}
									onblur={() => (focused = null)}
									inputmode={part === 'a' ? 'decimal' : undefined}
									aria-label={part === 'a' ? 'number' : 'power of 10'}
									spellcheck="false"
									autocomplete="off"
									class="h-[1.4em] caret-transparent {line_} {part === 'a' ? 'w-24' : 'w-16'} {checked ===
									null
										? 'border-black/25 focus:border-peach-deep'
										: checked
											? 'border-green'
											: 'border-red'}"
								/>
								{@render caret(part)}
							</span>
						{/each}
						<span class="ml-2 text-xl {checked ? 'text-green' : 'text-red'}">
							{checked === null ? '' : checked ? 'yep!' : 'not quite'}
						</span>
					</div>
					<!-- check goes once the answer's out -->
					{#if !solved}
						<div class="flex items-center gap-6">
							<Button size="sm" color="maroon" onclick={check}>check</Button>
							<button onclick={reveal} class="text-xl text-blue underline underline-offset-4"
								>show solution</button
							>
						</div>
					{/if}
				</section>

				{#if solved}
					<section data-solution class="flex flex-col gap-6">
						<div in:fade>
							<p class="whitespace-nowrap">
								{@html chem('[H3O+] = 10<sup>−pH</sup> = 4.2 × 10<sup>−3</sup> M')}
							</p>
							<p>Then deduce eq values with initial values:</p>
						</div>
						{#if solved >= 2}
							<div in:fade bind:this={tableB}>
								{@render ice(
									['HCOOH', 'H2O', 'H3O+', 'HCOO-'],
									[
										{ letter: 'I', rest: 'nitial', cells: ['0.10', '', '0', '0'] },
										{ letter: 'C', rest: 'hange', cells: ['−x', '', '+x', '+x'] },
										{ letter: 'E', rest: 'quilibrium', cells: ['0.096', '', '0.0042', '0.0042'] }
									]
								)}
							</div>
						{/if}
						{#if solved >= 3}
							<p in:fade class="flex items-center justify-center gap-3 text-3xl">
								<span class="text-red">K<sub>a</sub></span> =
								<Fraction>
									{#snippet top()}(4.2 × 10<sup>−3</sup>)<sup>2</sup>{/snippet}
									{#snippet bottom()}0.10 − 0.0042{/snippet}
								</Fraction>
								=
								<Fraction>
									{#snippet top()}(4.2 × 10<sup>−3</sup>)<sup>2</sup>{/snippet}
									{#snippet bottom()}0.096{/snippet}
								</Fraction>
								= <b>1.8 × 10<sup>−4</sup></b>
							</p>
						{/if}
						{#if smile}
							<div in:fade class="flex justify-center">
								<Button color="peach" onclick={onSmile}>:)</Button>
							</div>
						{/if}
						{#if generalOn}
							<!-- all hidden to start, it gets dropped in. a bit of room underneath for the last rope's pegs -->
							<section bind:this={generalEl} class="relative flex flex-col gap-4 pt-12 pb-3">
								<canvas
									bind:this={ropesEl}
									class="pointer-events-none absolute -top-16 -left-24 h-[calc(100%+8rem)] w-[calc(100%+12rem)]"
								></canvas>
								<p><span data-word="general" class="inline-block opacity-0">In general:</span></p>
								<div class="flex justify-around">
									<div class="flex flex-col items-center gap-3">
										<p
											data-word="ka"
											class="flex items-center gap-3 text-3xl opacity-0"
										>
											<span class="text-red">K<sub>a</sub></span> =
											<Fraction>
												{#snippet top()}{@html chem('[H+]')}<sup>2</sup>{/snippet}
												{#snippet bottom()}[acid]<sub>0</sub> − {@html chem('[H+]')}{/snippet}
											</Fraction>
										</p>
										<p data-word="paren-ka" class="text-xl opacity-0">
											({@html chem('[H+]')} at eq and initial [acid])
										</p>
									</div>
									<div class="flex flex-col items-center gap-3">
										<p
											data-word="kb"
											class="flex items-center gap-3 text-3xl opacity-0"
										>
											<span class="text-blue">K<sub>b</sub></span> =
											<Fraction>
												{#snippet top()}{@html chem('[OH-]')}<sup>2</sup>{/snippet}
												{#snippet bottom()}[base]<sub>0</sub> − {@html chem('[OH-]')}{/snippet}
											</Fraction>
										</p>
										<p data-word="paren-kb" class="text-xl opacity-0">
											({@html chem('[OH-]')} at eq and initial [base])
										</p>
									</div>
								</div>
							</section>
						{/if}
					</section>
				{/if}
			</div>
		{/if}
	</div>
</div>

<!-- show solution props, fixed so they can come from off screen. the solution animation moves them -->
<img
	bind:this={hammerEl}
	src={hammer}
	alt=""
	style="visibility: hidden"
	class="pointer-events-none fixed top-0 left-0 z-50 [image-rendering:pixelated]"
/>
<img
	bind:this={pencilEl}
	src={pencil}
	alt=""
	style="visibility: hidden"
	class="pointer-events-none fixed top-0 left-0 z-50 [image-rendering:pixelated]"
/>
<img
	bind:this={magnetEl}
	src={magnet}
	alt=""
	style="visibility: hidden"
	class="pointer-events-none fixed z-50 [image-rendering:pixelated]"
/>

<!-- the spotlights: dark layer, masked so the holes show through. pointer-events-none so the box in
 the light still works -->
{#if a > 0.01}
	<div
		class="pointer-events-none fixed inset-0 z-40"
		style:background-color="rgb(10 10 16 / {0.75 * a})"
		style:mask-image={mask}
		style:mask-composite="intersect"
	></div>
{/if}

{#if stage === 2}
	<!-- click anywhere to hurry it along -->
	<button class="fixed inset-0 z-40 cursor-pointer" aria-label="next" onclick={next}></button>
{/if}

{#if caption}
	<!-- goes from white to black as the dark fades, so the last line still reads -->
	<div
		transition:fade={{ duration: 400 }}
		class="caption pointer-events-none fixed bottom-[3%] left-1/2 z-50 flex w-[min(84rem,94vw)] -translate-x-1/2 flex-col items-center gap-4 text-center"
		style:color="color-mix(in oklab, white {a * 100}%, var(--color-black))"
	>
		<!-- the whole line's there from the start (invisible) so nothing shifts when the next bit shows -->
		{#key stage === 2 ? first : -1}
			<p in:fade={{ duration: 300 }} class="text-4xl leading-snug font-semibold">
				{#each parts as part, i (i)}
					<span
						class="transition-opacity duration-500 {part.br ? 'block' : ''} {stage !== 2 ||
						first + i <= line
							? ''
							: 'opacity-0'}">{@html shown(part.say)}</span
					>{' '}
				{/each}
			</p>
		{/key}
		{#if stage === 1}
			<button
				onclick={() => idk([target!])}
				class="pointer-events-auto text-xl text-blue underline underline-offset-4">idk</button
			>
		{:else if stage === 2}
			<p class="text-xl underline underline-offset-4 opacity-70">click to skip</p>
		{/if}
	</div>
{/if}

<style>
	/* charges go the caption colour, not black */
	.caption :global(.charge) {
		color: inherit;
		text-shadow: none;
	}
</style>
