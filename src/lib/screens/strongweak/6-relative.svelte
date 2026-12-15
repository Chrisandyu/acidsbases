<script lang="ts">
	import { tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import Arrow from '$lib/components/Arrow.svelte';
	import { chem } from '$lib/chem';

	// each side is [acid, base]. why shows once they get it
	type Side = 'left' | 'right';
	const reactions: {
		left: string[];
		right: string[];
		wins: Side;
		oneWay?: boolean;
		why: string;
	}[] = [
		{
			left: ['HCl', 'H2O'],
			right: ['H3O+', 'Cl-'],
			wins: 'right',
			oneWay: true,
			why: 'HCl is a stronger acid than H3O+'
		},
		{
			left: ['CH3COOH', 'H2O'],
			right: ['H3O+', 'CH3COO-'],
			wins: 'left',
			why: 'H3O+ is a stronger acid than CH3COOH'
		},
		{
			left: ['H2O', 'NH3'],
			right: ['NH4+', 'OH-'],
			wins: 'left',
			why: 'NH4+ is a stronger acid than H2O/OH- is a stronger base than NH3'
		}
	];

	// what they picked per reaction, and if it was wrong
	const picks = $state<(Side | null)[]>(reactions.map(() => null));
	const wrong = $state<(Side | null)[]>(reactions.map(() => null));

	// all 3 right = show the why button
	const allDone = $derived(picks.every((p) => p !== null));

	let root: HTMLDivElement;

	async function pick(i: number, side: Side) {
		if (picks[i]) return;
		if (side === reactions[i].wins) picks[i] = side;
		else wrong[i] = side;
		// scroll down to the why now, then again once the next question's in
		await tick();
		root.scrollTo({ top: root.scrollHeight, behavior: 'smooth' });
		if (!picks[i]) return;
		await new Promise((r) => setTimeout(r, NEXT));
		root.scrollTo({ top: root.scrollHeight, behavior: 'smooth' });
	}

	let popup = $state(false);
	// gap between the why showing + the next question
	const NEXT = 1500;
	const shown = $state(reactions.map((_, i) => i === 0)); // the first one is there from the start
	let linkShown = $state(false);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (popup = false)} />

{#snippet species(i: number, side: Side, j: number, s: string)}
	{@const weaker = side === reactions[i].wins}
	<span class="relative">
		{@html chem(s)}
		<!-- labels show up once they get it right. absolute so they dont push the + around, and not
		 part of the hover so only the text itself is -->
		<span
			class="pointer-events-none absolute top-full left-1/2 flex -translate-x-1/2 flex-col items-center text-[1rem] leading-tight transition-opacity duration-500 {weaker
				? 'text-sapphire'
				: 'text-black/60'} {picks[i] ? 'opacity-100' : 'opacity-0'}"
		>
			<!-- two lines so neighbours dont run into each other -->
			<span>{weaker ? 'weaker' : 'stronger'}</span>
			<span>{j === 0 ? 'acid' : 'base'}</span>
		</span>
	</span>
{/snippet}

{#snippet side(i: number, which: Side)}
	{@const r = reactions[i]}
	{@const done = picks[i] !== null}
	<button
		onclick={() => pick(i, which)}
		disabled={done}
		class="flex items-baseline gap-4 leading-tight {which === 'left'
			? 'justify-self-end'
			: 'justify-self-start'} {done
			? r.wins === which
				? 'text-sapphire'
				: ''
			: wrong[i] === which
				? 'text-red'
				: 'cursor-pointer hover:text-sapphire'}"
	>
		{@render species(i, which, 0, r[which][0])}
		<span>+</span>
		{@render species(i, which, 1, r[which][1])}
	</button>
{/snippet}

<div
	bind:this={root}
	class="h-full w-full overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)] pt-4 pb-6"
>
	<div
		class="mx-auto flex max-w-6xl flex-col gap-10 text-2xl leading-relaxed text-black"
	>
		<!-- follows from ka x kb = kw -->
		<section class="flex flex-col items-center gap-3 text-center">
			<p class="max-w-10xl text-2xl font-bold">
			    The stronger an acid is, the weaker its conjugate base becomes
			</p>
			<p class="max-w-10xl text-2xl">
			    because
			</p>
			<p>
				<span class="text-red">K<sub>a</sub></span> × <span class="text-blue">K<sub>b</sub></span> =
				10<sup>-14</sup>, if K<sub>a</sub> is big K<sub>b</sub> is small
			</p>
		</section>

		<section class="flex flex-col items-center gap-5 text-center">
			<p class="max-w-8xl text-2xl">
				You can always predict the direction of any acid/base reaction with this rule:<br />
				Equilibrium always favours the side with the <b>weaker</b> acid and base
			</p>
			<p class="flex items-center gap-4 text-3xl">
				stronger acid + stronger base
				<Arrow reversible class="w-14" />
				<b class="text-sapphire">weaker acid + weaker base</b>
			</p>
		</section>

		<hr class="rounded-full border-t-3 border-text" />

		<!-- they click the side it favours. winner changes colour, no bold so nothing jumps. same 3 columns for every row so the arrows line up -->
		<section class="flex flex-col items-center gap-6">
			<p>Which side will there be more of at eq?</p>
			<div class="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 text-3xl">
				{#each reactions as r, i (i)}
					<!-- next one shows up once they get the one before, after the why's had its moment -->
					{#if i === 0 || picks[i - 1]}
						<!-- cant be clicked till its faded in, its there invisible during the delay -->
						<div
							in:fade={{ duration: 500, delay: i ? NEXT : 0 }}
							onintroend={() => (shown[i] = true)}
							class="col-span-3 grid grid-cols-subgrid items-center {shown[i]
								? ''
								: 'pointer-events-none'}"
						>
							{@render side(i, 'left')}
							<!-- hcl turns into a one way arrow once they get it -->
							<Arrow reversible={!(picks[i] && r.oneWay)} class="w-14" />
							{@render side(i, 'right')}
							<!-- room for the labels only once they're there, so nope sits right under -->
							<p
								class="col-span-3 min-h-8 text-center {i < reactions.length - 1 ? 'mb-8' : ''} text-xl text-black/75 {picks[
									i
								]
									? 'mt-12'
									: 'mt-1'}"
							>
								{#if picks[i]}
									<span in:fade>{@html chem(r.why)}</span>
								{:else if wrong[i]}
									<span in:fade class="text-red">nope</span>
								{/if}
							</p>
						</div>
					{/if}
				{/each}
			</div>
			<!-- only once theyve done all 3 -->
			{#if allDone}
				<button
					in:fade={{ duration: 500, delay: NEXT }}
					onintroend={() => (linkShown = true)}
					disabled={!linkShown}
					onclick={() => (popup = true)}
					class="mt-3 mb-6 text-xl text-sapphire underline underline-offset-4 hover:text-sapphire-dark"
				>
					why is stronger acid + weaker base → weaker acid + stronger base not possible?
				</button>
			{/if}
		</section>
	</div>
</div>

<!-- why the strong acid always comes with the strong base, drops down from the top -->
{#if popup}
	<button
		transition:fade={{ duration: 200 }}
		class="fixed inset-0 z-30 bg-black/20"
		aria-label="close"
		onclick={() => (popup = false)}
	></button>
	<div
		transition:fly={{ y: -300, duration: 400 }}
		class="fixed top-6 left-1/2 z-40 flex w-[min(56rem,90vw)] -translate-x-1/2 flex-col gap-5 rounded-2xl bg-rosewater-light px-10 py-7 text-xl leading-relaxed text-black shadow-sm"
	>
		<button
			onclick={() => (popup = false)}
			class="absolute top-3 right-5 text-3xl text-black/60 hover:text-black"
			aria-label="close">×</button
		>
		<!-- 7 fixed columns so the pair lines know where everything is (in rem, x16 for the svg) -->
		<!-- fixed heights too: 2.5rem top for red line, 3rem species, 1.5rem labels, 3rem for blue line = 160px -->
		<div class="relative mx-auto pt-8 pb-5 text-3xl">
			<div
				class="grid grid-cols-[8rem_2rem_8rem_5rem_8rem_2rem_8rem] grid-rows-[3rem_1.5rem] items-center text-center"
			>
				<span>HA</span><span>+</span><span>B</span>
				<span class="flex justify-center"><Arrow reversible class="w-14" /></span>
				<span>{@html chem('A-')}</span><span>+</span><span>{@html chem('HB+')}</span>
				<!-- pair numbers under each one -->
				{#each ['acid 1', '', 'base 2', '', 'base 1', '', 'acid 2'] as label, k (k)}
					<span class="text-[1rem] leading-6 text-black/70">{label}</span>
				{/each}
			</div>
		</div>
		<!-- their words -->
		<p>
			There are two acids and two bases. To clear up: stronger would mean the stronger of the two
			acids and vice-versa.
		</p>
		<p>
			If the first acid is strong, its conjugate base on the other side must be weaker (the
			conjugate base could not possibly be the one because that would mean that that first acid is
			weaker by <text class="text-red">K<sub>a</sub></text> × <span class="text-blue">K<sub>b</sub></span> = K<sub>w</sub>).
			Therefore the base on the left must be the stronger base and it's conjugate acid must be the
			weaker acid.
		</p>
	</div>
{/if}
