<script lang="ts">
	// parked for buffers + common ion, not in modules.ts yet
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import ArrowButton from '$lib/components/ArrowButton.svelte';
	import LogGraph from '$lib/components/LogGraph.svelte';
	import { reveal } from '$lib/reveal';

	// pKa + pKb -> -log graph so bigger Ka = smaller pKa -> so low pKa = strong
	// each step goes under the last one
	let step = $state(0);
	const last = 2;

	let root = $state<HTMLDivElement>();
	async function next() {
		step++;
		await tick();
		reveal(root, root.querySelector(`[data-step="${step}"]`), root.firstElementChild.lastElementChild);
	}
</script>

<div bind:this={root} class="h-full w-full overflow-y-auto pt-4 pb-6">
	<div class="mx-auto flex max-w-5xl flex-col gap-10 text-2xl leading-relaxed text-black">
		<!-- pKa + pKb -->
		<section class="flex flex-col gap-6">
			<p>We can use logs to avoid scientific notation (like with pH/pOH):</p>
			<!-- ka left, kb right. only the p's and k's are coloured -->
			<div class="flex justify-center gap-10">
				<div class="eqs">
					<p><b class="text-red">pK<sub>a</sub></b> = −log <span class="text-red">K<sub>a</sub></span></p>
					<p>
						<span class="text-red">K<sub>a</sub></span> = 10<sup
							>−<span class="text-red">pK<sub>a</sub></span></sup
						>
					</p>
				</div>
				<div class="eqs">
					<p><b class="text-blue">pK<sub>b</sub></b> = −log <span class="text-blue">K<sub>b</sub></span></p>
					<p>
						<span class="text-blue">K<sub>b</sub></span> = 10<sup
							>−<span class="text-blue">pK<sub>b</sub></span></sup
						>
					</p>
				</div>
			</div>
		</section>

		<!-- 1: the graph -->
		{#if step >= 1}
			<section in:fade={{ duration: 500 }} data-step="1" class="flex flex-col items-center gap-4">
				<hr class="w-full rounded-full border-t-3 border-text" />
				<p>
					<span class="text-red">pK<sub>a</sub></span> = −log
					<span class="text-red">K<sub>a</sub></span>, larger
					<span class="text-red">K<sub>a</sub></span> = smaller
					<span class="text-red">pK<sub>a</sub></span>
				</p>
				<LogGraph sign={-1} color="var(--color-red)" xLabel="K<sub>a</sub>" yLabel="pK<sub>a</sub>" />
				<p class="text-xl text-subtext0">(same as pH = −log[H<sub>3</sub>O<sup>+</sup>])</p>
			</section>
		{/if}

		<!-- 2: so low pKa = strong -->
		{#if step >= 2}
			<section in:fade={{ duration: 500 }} data-step="2" class="flex flex-col items-center">
				<p class="rounded-xl border-3 border-black/60 px-8 py-3 text-3xl font-bold">
					lower <span class="text-red">pK<sub>a</sub></span> = stronger acid
				</p>
			</section>
		{/if}

		{#if step < last}
			<div class="mx-auto"><ArrowButton onclick={next} /></div>
		{/if}
	</div>
</div>

<style>
	/* equations, a bit bigger */
	.eqs {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		font-size: 1.15em;
		padding: 0.75rem 2.5rem;
	}
</style>
