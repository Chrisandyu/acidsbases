<script lang="ts">
	import type { Snippet } from 'svelte';

	// top over bottom
	let { top, bottom }: { top: Snippet; bottom: Snippet } = $props();

	// the line is as thick as the letters' upright strokes: draw a | in the same font + weight as the
	// text and measure how wide it is (at a big size, the measuring rounds to whole px). if the top +
	// bottom are different sizes it goes with the thinner. em of the fraction so it scales with it
	let el = $state<HTMLSpanElement>();
	let line = $state(0);
	$effect(() => {
		document.fonts.ready.then(() => {
			pen ??= document.createElement('canvas').getContext('2d')!;
			const stem = (half: Element) => {
				const walk = document.createTreeWalker(half, NodeFilter.SHOW_TEXT);
				let n = walk.nextNode();
				while (n && !n.textContent!.trim()) n = walk.nextNode();
				const cs = getComputedStyle(n ? n.parentElement! : half);
				pen!.font = `${cs.fontWeight} 500px ${cs.fontFamily}`;
				const m = pen!.measureText('|');
				return ((m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 500) * parseFloat(cs.fontSize);
			};
			const px = Math.min(stem(el!.children[0]), stem(el!.children[2]));
			line = px / parseFloat(getComputedStyle(el!).fontSize);
		});
	});
</script>

<script module lang="ts">
	// one canvas for every fraction to measure with
	let pen: CanvasRenderingContext2D | undefined;
</script>

<span bind:this={el} class="inline-flex flex-col items-center align-middle">
	<span class="px-2 pb-[0.12em]">{@render top()}</span>
	<!-- filled block not a border, firefox rounds borders down to whole pixels -->
	<span class="w-full bg-current" style:height="{line}em"></span>
	<!-- relative so stuff can be drawn over the bottom (auto page crosses it out) -->
	<span class="relative px-2 pt-[0.12em]">{@render bottom()}</span>
</span>
