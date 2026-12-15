<script lang="ts">
	import { chem } from '$lib/chem';

	// y = log x (sign 1) or y = -log x (sign -1). axis labels go through chem so [H3O+] / K<sub>a</sub> work.
	// x is bindable so two graphs side by side can share the same dot
	type Props = { sign: 1 | -1; color: string; xLabel?: string; yLabel?: string; x?: number };
	let { sign, color, xLabel = 'x', yLabel = 'y', x = $bindable(5) }: Props = $props();

	// x from 0 to 10, y from -1.2 to 1.2
	const W = 360;
	const H = 260;
	const pad = { l: 16, r: 30, t: 30, b: 16 }; // room top + right for the labels
	const xs = (v: number) => pad.l + (v / 10) * (W - pad.l - pad.r);
	const ys = (v: number) => pad.t + ((1.2 - v) / 2.4) * (H - pad.t - pad.b);

	// runs past the edges so it looks like it keeps going. x grows by 3% a step so it's smooth near 0
	const points = $derived.by(() => {
		const out: string[] = [];
		for (let v = 0.0005; v <= 12; v *= 1.03) out.push(`${xs(v)},${ys(sign * Math.log10(v))}`);
		return out.join(' ');
	});

	// the dot follows the mouse over the graph
	function follow(e: PointerEvent, svg: SVGSVGElement) {
		const box = svg.getBoundingClientRect();
		const px = ((e.clientX - box.left) / box.width) * W;
		x = Math.min(12, Math.max(0.0005, ((px - pad.l) / (W - pad.l - pad.r)) * 10));
	}

	const id = $props.id();
</script>

<!-- labels are html on top so they can have sub/superscripts -->
<div class="relative w-full max-w-sm text-[1.1rem]">
	<svg
		viewBox="0 0 {W} {H}"
		class="w-full"
		role="img"
		aria-label="graph of {sign < 0 ? 'minus ' : ''}log"
		onpointermove={(e) => follow(e, e.currentTarget)}
	>
		<g stroke="black" stroke-width="2" stroke-linecap="round">
			<line x1={pad.l} y1={ys(0)} x2={W - pad.r} y2={ys(0)} />
			<line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} />
		</g>
		<!-- curve + dot get cut off where the axes end -->
		<clipPath id="axes-{id}">
			<rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} />
		</clipPath>
		<g clip-path="url(#axes-{id})">
			<polyline
				{points}
				fill="none"
				stroke={color}
				stroke-width="4"
				stroke-linecap="round"
			/>
			<circle cx={xs(x)} cy={ys(sign * Math.log10(x))} r="5" fill="black" />
		</g>
	</svg>
	<span
		class="absolute -translate-x-1/2 -translate-y-full leading-none whitespace-nowrap"
		style:left="{(pad.l / W) * 100}%"
		style:top="{((pad.t - 6) / H) * 100}%">{@html chem(yLabel)}</span
	>
	<span
		class="absolute -translate-y-1/2 leading-none whitespace-nowrap"
		style:left="{((W - pad.r + 6) / W) * 100}%"
		style:top="{(ys(0) / H) * 100}%">{@html chem(xLabel)}</span
	>
</div>
