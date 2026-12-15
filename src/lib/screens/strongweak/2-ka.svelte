<script lang="ts">
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import ArrowButton from '$lib/components/ArrowButton.svelte';
	import Arrow from '$lib/components/Arrow.svelte';
	import Fraction from '$lib/components/Fraction.svelte';
	import { chem } from '$lib/chem';
	import { reveal } from '$lib/reveal';

	// student types out the general equation, then K fades in
	type Panel = {
		name: string;
		k: string;
		text: string; // text-red / text-blue
		border: string;
		species: string[]; // reactant, H2O, product, product
		answers: (string | null)[]; // null = still blank
		drafts: string[]; // whats typed so far
		note: string;
	};

	// HA and B come for free
	const blank = () => ({ answers: [null, null, null, null], drafts: ['', '', '', ''], note: '' });
	const panels: Panel[] = $state([
		{
			name: 'Acid',
			k: 'a',
			text: 'text-red',
			border: 'border-red',
			species: ['HA', 'H2O', 'H3O+', 'A-'],
			...blank(),
			answers: ['HA', null, null, null],
			drafts: ['HA', '', '', '']
		},
		{
			name: 'Base',
			k: 'b',
			text: 'text-blue',
			border: 'border-blue',
			species: ['B', 'H2O', 'BH+', 'OH-'],
			...blank(),
			answers: ['B', null, null, null],
			drafts: ['B', '', '', '']
		}
	]);

	const done = (p: Panel) => p.answers.every(Boolean);

	// the given answers (HA, B) go in their boxes when they show up, the base panel comes in later
	function given(box: HTMLDivElement, [p, j]: [Panel, number]) {
		if (p.answers[j]) box.innerHTML = chem(p.answers[j]!);
	}

	// the typing boxes, per panel. not $state, we write their html ourselves
	const boxes: Record<string, HTMLDivElement[]> = { a: [], b: [] };

	// what's typed, only formula characters (a stray < would break chem). all caps, every answer is
	const typed = (box: HTMLDivElement) =>
		box.textContent.replace(/[^A-Za-z0-9+\-()]/g, '').toUpperCase();

	// species on the same side as blank j that aren't filled yet (either order is fine)
	function open(p: Panel, j: number) {
		const side = j < 2 ? [0, 1] : [2, 3];
		return side.map((i) => p.species[i]).filter((s) => !p.answers.includes(s));
	}

	// our own it always sits at the end of the text,
	// x = px from the box's left edge. empty box = middle
	let caret = $state<{ k: string; j: number; x: number } | null>(null);

	function moveCaret(p: Panel, j: number) {
		const box = boxes[p.k][j];
		// real cursor to the end too, so typing always adds to the end
		const range = document.createRange();
		range.selectNodeContents(box);
		range.collapse(false);
		getSelection().removeAllRanges();
		getSelection().addRange(range);

		// measure with a separate range, reusing the one above would select all the text
		const text = document.createRange();
		text.selectNodeContents(box);
		const left = box.getBoundingClientRect().left;
		const x = box.textContent
			? text.getBoundingClientRect().right - left
			: box.getBoundingClientRect().width / 2;
		caret = { k: p.k, j, x };
	}

	// re-render what's typed with chem so it looks exactly like the answer: H3O+ -> H₃O⁺
	function type(p: Panel, j: number) {
		const box = boxes[p.k][j];
		// 4 characters max so it never runs out of the box (longest answer, H3O+, is 4)
		const text = typed(box).slice(0, 4);
		box.innerHTML = chem(text);
		p.drafts[j] = text;
		moveCaret(p, j);

		p.note = '';
		const match = open(p, j).find((s) => s === text);
		if (!match) return;
		p.answers[j] = match;
		// jump to the next empty box (wraps round), or leave if that was the last one.
		// a tick later, firefox puts the cursor back in this box if it's done during the typing
		const next =
			[...p.answers.keys()].find((i) => i > j && !p.answers[i]) ?? p.answers.indexOf(null);
		setTimeout(() => {
			if (next < 0) return box.blur();
			boxes[p.k][next].focus();
			moveCaret(p, next); // moves the real cursor too, focus() alone doesn't always
		});
	}

	// enter or leaving the box with a wrong answer
	function check(p: Panel, j: number) {
		if (!p.answers[j] && typed(boxes[p.k][j])) p.note = 'Incorrect';
	}

	function giveUp(p: Panel) {
		p.answers = [...p.species];
		p.species.forEach((s, j) => (boxes[p.k][j].innerHTML = chem(s)));
		p.drafts = [...p.species];
		p.note = '';
	}

	let split = $state(false);
	$effect(() => {
		if (!done(panels[0]) || split) return;
		const wait = setTimeout(() => (split = true), 700);
		return () => clearTimeout(wait);
	});

	// after the equations: 1 bigger Ka = stronger, 2 acids table, 3 bases table
	let step = $state(0);
	const last = 3;
	async function next() {
		step++;
		await tick();
		reveal(scroller, content.querySelector(`[data-step="${step}"]`), content.lastElementChild);
	}

	// the 7 strong acids AP wants memorised + some weak ones for scale. strong Ka's are rough, nobody
	// can measure them properly
	const strongAcids = [
		['HCl', 'hydrochloric', '~10<sup>7</sup>'],
		['HBr', 'hydrobromic', '~10<sup>9</sup>'],
		['HI', 'hydroiodic', '~10<sup>10</sup>'],
		['HNO3', 'nitric', '~20'],
		['H2SO4', 'sulfuric', '~10<sup>3</sup>'],
		['HClO4', 'perchloric', '~10<sup>10</sup>'],
		['HClO3', 'chloric', '~10']
	];
	const weakAcids = [
		['HF', 'hydrofluoric', '6.8 × 10<sup>−4</sup>'],
		['HCOOH', 'formic', '1.8 × 10<sup>−4</sup>'],
		['CH3COOH', 'acetic (vinegar)', '1.8 × 10<sup>−5</sup>'],
		['HClO', 'hypochlorous', '3.0 × 10<sup>−8</sup>'],
		['HCN', 'hydrocyanic', '4.9 × 10<sup>−10</sup>']
	];
	const hydroxides = ['LiOH', 'NaOH', 'KOH', 'Ca(OH)2', 'Sr(OH)2', 'Ba(OH)2'];
	const weakBases = [
		['CH3NH2', 'methylamine', '4.4 × 10<sup>−4</sup>'],
		['NH3', 'ammonia', '1.8 × 10<sup>−5</sup>'],
		['C5H5N', 'pyridine', '1.6 × 10<sup>−9</sup>'],
		['C6H5NH2', 'aniline', '3.9 × 10<sup>−10</sup>']
	];

	// autoscroll while the equations are being typed, the steps after scroll themselves
	let scroller = $state<HTMLDivElement>();
	let content = $state<HTMLDivElement>();
	$effect(() => {
		const watch = new ResizeObserver(() => {
			if (step === 0) scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
		});
		watch.observe(content);
		return () => watch.disconnect();
	});
</script>

{#snippet panel(p: Panel)}
	<div class="flex flex-col items-center gap-5">
		<p class="text-xl font-bold {p.text}">{p.name}</p>
		<p>Write the general equation</p>

		<!-- fixed width boxes so nothing shifts. a correct answer just locks + loses its border.
		 locked boxes stay contenteditable and just block typing: turning it off while focused makes firefox drop focus -->
		<div class="flex items-center gap-3 text-3xl">
			{#each p.species as _, j (j)}
				{#if j === 1 || j === 3}<span>+</span>{/if}
				{#if j === 2}<Arrow reversible class="w-12" />{/if}
				<!-- ? is a separate span, a css ::before placeholder stops firefox from typing in it -->
				<div class="relative">
					<div
						bind:this={boxes[p.k][j]}
						use:given={[p, j]}
						contenteditable="true"
						onbeforeinput={(e) => p.answers[j] && e.preventDefault()}
						role="textbox"
						tabindex={p.answers[j] ? -1 : 0}
						oninput={() => type(p, j)}
						onfocus={() => moveCaret(p, j)}
						onpointerup={() => moveCaret(p, j)}
						onkeydown={(e) => {
							// no moving the cursor around, it lives at the end
							if (
								['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
							)
								e.preventDefault();
							if (e.key !== 'Enter') return;
							e.preventDefault();
							check(p, j);
						}}
						onblur={() => {
							caret = null;
							check(p, j);
						}}
						spellcheck="false"
						class="peer h-[1.5em] w-24 overflow-hidden rounded-md border-2 border-dashed text-center leading-[1.4em] whitespace-nowrap caret-transparent transition-colors outline-none {p
							.answers[j]
							? 'border-transparent'
							: 'border-subtext0 focus:border-black/50'}"
					></div>
					{#if caret?.k === p.k && caret.j === j && !p.answers[j]}
						<!-- key restarts the blink, so it stays solid while typing -->
						{#key caret.x}
							<span
								class="blink pointer-events-none absolute top-1/2 h-[1.1em] w-0.5 -translate-y-1/2 bg-black"
								style:left="{caret.x}px"
							></span>
						{/key}
					{/if}
					{#if !p.drafts[j]}
						<span
							class="pointer-events-none absolute inset-0 flex items-center justify-center text-subtext0 peer-focus:hidden"
							>?</span
						>
					{/if}
				</div>
			{/each}
		</div>

		{#if !done(p)}
			<button onclick={() => giveUp(p)} class="text-lg text-blue underline underline-offset-4"
				>give up</button
			>
			<p class="h-7 text-lg text-red">{p.note}</p>
		{:else}
			<!-- K fades in once the reaction is built -->
			<div in:fade={{ duration: 500, delay: 100 }} class="flex flex-col items-center gap-2">
				<div class="rounded-xl border-3 px-7 py-4 text-3xl {p.border}">
					<b class={p.text}>K<sub>{p.k}</sub></b> =
					<Fraction>
						{#snippet top()}{@html chem(`[${p.species[2]}][${p.species[3]}]`)}{/snippet}
						{#snippet bottom()}{@html chem(`[${p.species[0]}]`)}{/snippet}
					</Fraction>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

<div
	bind:this={scroller}
	class="h-full w-full [scrollbar-gutter:stable] overflow-y-auto pt-4 pb-6"
>
	<div
		bind:this={content}
		class="mx-auto flex max-w-7xl flex-col gap-10 text-2xl text-black"
	>
		<p class="mx-auto max-w-5xl">
			We can quantify how strong an acid is with the equilibrium constant:
		</p>

		<!-- acid starts in the middle (pushed right half a column + half the gap) then slides left -->
		<div class="grid grid-cols-2 gap-x-(--gap) gap-y-2 [--gap:4rem]">
			<div
				class="transition-transform duration-500 ease-in-out"
				style:transform={split ? 'none' : 'translateX(calc(50% + var(--gap) / 2))'}
			>
				{@render panel(panels[0])}
			</div>
			{#if split}
				<div in:fade={{ delay: 300 }}>{@render panel(panels[1])}</div>
			{/if}

			{#if done(panels[1])}
				<p in:fade={{ delay: 500 }} class="col-span-2 text-center text-xl text-subtext0">
					{@html chem('(products over reactants)')}
				</p>
			{/if}
		</div>

		<!-- 1: bigger Ka = stronger -->
		{#if step >= 1}
			<section in:fade={{ duration: 500 }} data-step="1" class="mx-auto flex w-full max-w-5xl flex-col gap-5">
				<hr class="divider" />
				<h2 class="text-3xl font-bold">
					Bigger <span class="text-red">K<sub>a</sub></span> = stronger acid
				</h2>
				<p>
					{@html chem(
						'A stronger acid releases more H+ = more products = bigger K<sub>a</sub>'
					)}
				</p>
				<div class="flex justify-center gap-24 text-center">
					<p class="text-3xl">
						<b class="text-red">K<sub>a</sub></b> =
						<Fraction>
							{#snippet top()}<span class="text-[1.4em]">{@html chem('[H3O+][A-]')}</span>{/snippet}
							{#snippet bottom()}<span class="text-[0.7em]">[HA]</span>{/snippet}
						</Fraction>
					</p>
					<div class="flex flex-col items-center gap-2">
						<p class="text-3xl">
							<b class="text-red">K<sub>a</sub></b> =
							<Fraction>
								{#snippet top()}<span class="text-[0.7em]">{@html chem('[H3O+][A-]')}</span>{/snippet}
								{#snippet bottom()}<span class="text-[1.4em]">[HA]</span>{/snippet}
							</Fraction>
						</p>
						<p class="text-xl text-subtext0">(smaller Ka = weaker)</p>
					</div>
				</div>
				<p class="text-center text-xl text-subtext0">
					(bigger <span class="text-blue">K<sub>b</sub></span> = stronger base)
				</p>
			</section>
		{/if}

		<!-- 2: acids -->
		{#if step >= 2}
			<section in:fade={{ duration: 500 }} data-step="2" class="mx-auto flex w-full max-w-5xl flex-col gap-6">
				<hr class="divider border-red!" />
				<div class="grid grid-cols-2 gap-12">
					<div>
						<p class="font-bold text-red">The 7 strong acids</p>
						<table class="tbl strong">
							<thead><tr><th></th><th></th><th><span class="text-red">K<sub>a</sub></span></th></tr></thead>
							<tbody>
								{#each strongAcids as [formula, name, ka] (formula)}
									<tr>
										<td class="font-semibold">{@html chem(formula)}</td>
										<td class="text-xl whitespace-nowrap">
											{name}
											{#if formula === 'H2SO4'}
												<span class="block text-[1rem] text-subtext0"
													>{@html chem('(only the first H+ is strong)')}</span
												>
											{/if}
										</td>
										<td class="text-xl whitespace-nowrap tabular-nums">{@html ka}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div>
						<p class="font-bold">Weak acids</p>
						<table class="tbl">
							<thead><tr><th></th><th></th><th><span class="text-red">K<sub>a</sub></span></th></tr></thead>
							<tbody>
								{#each weakAcids as [formula, name, ka] (formula)}
									<tr>
										<td class="font-semibold">{@html chem(formula)}</td>
										<td class="text-xl whitespace-nowrap">{name}</td>
										<td class="text-xl whitespace-nowrap tabular-nums">{@html ka}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
				<p>
					<b class="text-red">Strong acid</b>: every molecule donates H<sup>+</sup>
				</p>
			</section>
		{/if}

		{#if step >= 3}
			<section in:fade={{ duration: 500 }} data-step="3" class="mx-auto flex w-full max-w-5xl flex-col gap-6">
				<hr class="divider border-blue!" />
				<div class="grid grid-cols-2 gap-8">
					<div class="card border-blue">
						<p class="font-bold text-blue">Strong base</p>
						<p class="mt-3 text-4xl font-bold">{@html chem('OH-')}</p>
						<p class="mt-3 text-xl">
							(so most metal hydroxides:
							{@html hydroxides.map((h) => chem(h)).join(', ')}…)
						</p>
					</div>
					<div>
						<p class="font-bold">Weak bases</p>
						<table class="tbl">
							<thead><tr><th></th><th></th><th><span class="text-blue">K<sub>b</sub></span></th></tr></thead>
							<tbody>
								{#each weakBases as [formula, name, kb] (formula)}
									<tr>
										<td class="font-semibold">{@html chem(formula)}</td>
										<td class="text-xl whitespace-nowrap">{name}</td>
										<td class="text-xl whitespace-nowrap tabular-nums">{@html kb}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

			</section>
		{/if}

		<!-- under whatever's showing, once both equations are done -->
		{#if done(panels[1]) && step < last}
			<div in:fade={{ delay: step ? 0 : 600 }} class="mx-auto">
				<ArrowButton onclick={next} />
			</div>
		{/if}
	</div>
</div>

<style>
	.divider {
		border-top: 3px solid var(--color-text);
		border-radius: 9999px;
	}
	/* OH- box, outline only */
	.card {
		display: flex;
		flex-direction: column;
		border-width: 3px;
		border-radius: 1rem;
		padding: 1.25rem 1.75rem;
	}
	/* plain tables, lines between rows. the strong one goes red */
	.tbl {
		--line: rgb(0 0 0 / 0.15);
		margin-top: 0.5rem;
		width: 100%;
		border-collapse: collapse;
	}
	.tbl td {
		padding: 0.35rem 1.25rem 0.35rem 0;
		border-top: 2px solid var(--line);
	}
	.tbl th {
		padding: 0 1.25rem 0.15rem 0;
		text-align: left;
		font-size: 1.25rem;
	}
	.tbl tr:last-child td {
		border-bottom: 2px solid var(--line);
	}
	.strong {
		--line: color-mix(in oklab, var(--color-red) 45%, transparent);
	}
	.strong td:first-child {
		color: var(--color-red);
	}
</style>
