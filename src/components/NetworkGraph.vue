<template>
  <div class="w-full border border-surface-200 dark:border-surface-700 rounded relative" :style="{ height: height + 'px' }">
    <svg ref="svgRef" class="w-full h-full block relative"></svg>
    <div ref="tooltipRef" class="pointer-events-none hidden absolute z-20 bg-surface-0 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded shadow px-2 py-1 text-xs" style="max-width: 260px"></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue';
// Lazy import to keep bundle small; but vite will inline anyway for singlefile build
import * as d3 from 'd3';

const props = defineProps<{
  customer: any;
  allCustomers: any[];
  height?: number;
}>();

const height = props.height ?? 280;
const svgRef = ref<SVGSVGElement | null>(null);
const tooltipRef = ref<HTMLDivElement | null>(null);
let cleanup: (() => void) | null = null;

function buildEgoNetwork(center: any, all: any[]) {
  // Build from richer network.edges if available; fallback to relationsOut/In
  const byId = new Map(all.map((c) => [c.id, c]));

  const edgeObjs = Array.isArray(center.network?.edges) ? center.network.edges : [];
  const outIds: number[] = edgeObjs.length
    ? edgeObjs.map((e: any) => e.targetId)
    : (Array.isArray(center.relationsOut) ? center.relationsOut : []);
  const inIds: number[] = Array.isArray(center.relationsIn) ? center.relationsIn : [];

  const directIds = new Set<number>([...outIds, ...inIds]);
  const nodes: any[] = [center, ...[...directIds].map((id) => byId.get(id)).filter(Boolean)];

  // Add limited second-degree neighbors using their edges
  const secondDeg: number[] = [];
  for (const id of directIds) {
    const n = byId.get(id);
    if (!n) continue;
    const neighborEdgeTargets: number[] = Array.isArray(n.network?.edges) && n.network.edges.length
      ? n.network.edges.map((e: any) => e.targetId)
      : [ ...(n.relationsOut || []), ...(n.relationsIn || []) ];
    for (const nid of neighborEdgeTargets) {
      if (nid !== center.id && !directIds.has(nid) && secondDeg.length < 8) {
        secondDeg.push(nid);
      }
    }
  }
  for (const id of secondDeg) {
    const n = byId.get(id);
    if (n && !nodes.find((x) => x.id === n.id)) nodes.push(n);
  }

  const nodeSet = new Set(nodes.map((n) => n.id));
  let links: any[] = [];

  // Prefer rich edges among selected nodes
  for (const n of nodes) {
    if (Array.isArray(n.network?.edges) && n.network.edges.length) {
      for (const e of n.network.edges) {
        if (nodeSet.has(e.targetId)) links.push({ source: n.id, target: e.targetId, type: e.type, weight: e.weight, since: e.since, context: e.context });
      }
    } else {
      const outs: number[] = Array.isArray(n.relationsOut) ? n.relationsOut : [];
      for (const t of outs) {
        if (nodeSet.has(t)) links.push({ source: n.id, target: t });
      }
    }
  }

  // Enforce DAG: remove edges that would introduce a cycle
  const adj = new Map<number, Set<number>>();
  const hasPath = (src: number, dst: number, visited = new Set<number>()): boolean => {
    if (src === dst) return true;
    visited.add(src);
    const nbrs = adj.get(src);
    if (!nbrs) return false;
    for (const n of nbrs) {
      if (!visited.has(n) && hasPath(n, dst, visited)) return true;
    }
    return false;
  };
  const addEdge = (u: number, v: number) => {
    let s = adj.get(u);
    if (!s) { s = new Set(); adj.set(u, s); }
    s.add(v);
  };

  const dagLinks: any[] = [];
  for (const e of links) {
    const u = e.source as number;
    const v = e.target as number;
    // if there is already a path from v to u, adding u->v would make a cycle; skip it
    if (hasPath(v, u)) continue;
    dagLinks.push(e);
    addEdge(u, v);
  }
  links = dagLinks;

  const normNodes = nodes.map((n) => ({ id: n.id, name: n.name, status: n.status, role: n.profile?.role, dept: n.profile?.department, country: n.country?.name, company: n.company }));
  return { nodes: normNodes, links };
}

function render() {
  if (!svgRef.value) return;
  // Clear previous
  const svg = d3.select(svgRef.value);
  svg.selectAll('*').remove();

  const width = (svgRef.value!.clientWidth || 600);
  const h = (svgRef.value!.clientHeight || height);

  const { nodes, links } = buildEgoNetwork(props.customer, props.allCustomers);

  // Build DAG layers (left-to-right layout)
  const outAdj: Map<number, number[]> = new Map();
  const inDeg: Map<number, number> = new Map();
  (nodes as any).forEach((n: any) => { outAdj.set(n.id, []); inDeg.set(n.id, 0); });
  (links as any).forEach((e: any) => {
    outAdj.get(e.source)!.push(e.target);
    inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
  });
  // Kahn topo order
  const queue: number[] = [];
  inDeg.forEach((deg, id) => { if (deg === 0) queue.push(id); });
  const topo: number[] = [];
  while (queue.length) {
    const u = queue.shift()!;
    topo.push(u);
    for (const v of outAdj.get(u)!) {
      inDeg.set(v, (inDeg.get(v) || 0) - 1);
      if ((inDeg.get(v) || 0) === 0) queue.push(v);
    }
  }
  // Rank by longest path from sources
  const rank: Map<number, number> = new Map();
  topo.forEach((id) => rank.set(id, 0));
  topo.forEach((u) => {
    for (const v of outAdj.get(u)!) {
      const ru = rank.get(u) || 0;
      if ((rank.get(v) || 0) < ru + 1) rank.set(v, ru + 1);
    }
  });
  // group by layer
  const layers: number[][] = [];
  rank.forEach((r, id) => {
    if (!layers[r]) layers[r] = [];
    layers[r].push(id);
  });
  // Sort each layer to make the focused customer near center vertically
  layers.forEach((arr) => arr.sort((a,b) => (a===props.customer.id? -1 : b===props.customer.id ? 1 : a-b)));

  // sizing
  const layerCount = layers.length;
  const margin = { top: 10, right: 10, bottom: 10, left: 10 };
  const innerW = Math.max(1, width - margin.left - margin.right);
  const innerH = Math.max(1, h - margin.top - margin.bottom);
  const colGap = Math.min(160, Math.max(100, innerW / Math.max(1, layerCount - 1)));
  const rowGapBase = 44;

  // Assign x,y (initial)
  const pos: Map<number, {x:number, y:number}> = new Map();
  layers.forEach((layer, li) => {
    const yGap = Math.max(26, Math.min(90, innerH / Math.max(1, layer.length)));
    const startY = margin.top + yGap/2;
    const x = margin.left + li * colGap;
    layer.forEach((id, idx) => {
      const y = startY + idx * yGap;
      pos.set(id, { x, y });
    });
  });
  // Single-pass order refinement within each layer to reduce crossings
  layers.forEach((layer, li) => {
    const prev = li > 0 ? new Set(layers[li-1]) : null;
    const next = li < layers.length - 1 ? new Set(layers[li+1]) : null;
    const scored = layer.map((id) => {
      let ys: number[] = [];
      if (prev) {
        for (const v of (links as any)) if (v.target === id && prev.has(v.source)) ys.push(pos.get(v.source)!.y);
      }
      if (next) {
        for (const v of (links as any)) if (v.source === id && next.has(v.target)) ys.push(pos.get(v.target)!.y);
      }
      const score = ys.length ? ys.reduce((a,b)=>a+b,0)/ys.length : pos.get(id)!.y;
      return { id, score };
    });
    scored.sort((a,b)=>a.score-b.score);
    // recompute y positions in this layer
    const yGap = Math.max(26, Math.min(90, innerH / Math.max(1, layer.length)));
    const startY = margin.top + yGap/2;
    const x = margin.left + li * colGap;
    scored.forEach((s, idx) => {
      const y = startY + idx * yGap;
      pos.set(s.id, { x, y });
      layer[idx] = s.id;
    });
  });

  // defs for arrow markers
  const defs = svg.append('defs');
  defs
    .append('marker')
    .attr('id', 'arrow')
    .attr('viewBox', '0 -4 8 8')
    .attr('refX', 8)
    .attr('refY', 0)
    .attr('markerWidth', 6)
    .attr('markerHeight', 6)
    .attr('markerUnits', 'userSpaceOnUse')
    .attr('orient', 'auto')
    .append('path')
    .attr('d', 'M0,-3L8,0L0,3')
    .attr('fill', 'currentColor')
    .attr('stroke', 'currentColor')
    .attr('stroke-linejoin', 'round');

  const color = (d: any) => {
    switch (d.status) {
      case 'qualified': return '#16a34a';
      case 'new': return '#0ea5e9';
      case 'negotiation': return '#f59e0b';
      case 'proposal': return '#8b5cf6';
      case 'renewal': return '#64748b';
      case 'unqualified':
      default: return '#ef4444';
    }
  };

  // compute degree for sizing
  const degreeMap: Record<number, number> = {} as any;
  for (const l of links as any) {
    degreeMap[l.source] = (degreeMap[l.source] || 0) + (l.weight || 1);
    degreeMap[l.target] = (degreeMap[l.target] || 0) + (l.weight || 1);
  }
  (nodes as any).forEach((n: any) => n.degree = degreeMap[n.id] || 0);

  const g = svg.append('g');

  // zoom & pan behavior on the svg, transforms the main group
  const zoomed = (event: any) => {
    g.attr('transform', event.transform);
  };
  (svg as any).call(
    (d3 as any).zoom()
      .scaleExtent([0.6, 3])
      .on('zoom', zoomed)
  );

  const tooltip = d3.select(tooltipRef.value!);
  const showTip = (html: string, x: number, y: number) => {
    tooltip.html(html).classed('hidden', false);
    const bounds = (svgRef.value as any).getBoundingClientRect();
    const tipEl = tooltipRef.value!;
    // position with small offset, clamp within container
    const offset = 10;
    let left = x + offset;
    let top = y + offset;
    // ensure within container
    const maxLeft = bounds.width - tipEl.offsetWidth - 8;
    const maxTop = bounds.height - tipEl.offsetHeight - 8;
    left = Math.max(4, Math.min(maxLeft, left));
    top = Math.max(4, Math.min(maxTop, top));
    (tooltipRef.value as any).style.left = left + 'px';
    (tooltipRef.value as any).style.top = top + 'px';
  };
  const hideTip = () => tooltip.classed('hidden', true);

  // draw links (paths for nicer routing)
  const link = g.selectAll('path.link')
    .data(links)
    .enter()
    .append('path')
    .attr('class', 'link')
    .attr('fill', 'none')
    .attr('stroke', 'currentColor')
    .attr('stroke-opacity', (d: any) => Math.max(0.2, 0.55 - Math.min(250, Math.abs((pos.get(d.target)!.x - pos.get(d.source)!.x))) / 600))
    .attr('stroke-width', (d: any) => d.weight ? 0.6 + d.weight * 0.8 : 1.2)
    .attr('stroke-dasharray', (d: any) => d.type === 'collaborates_with' ? '2,2' : d.type === 'blocked_by' ? '6,3' : null)
    .attr('stroke-linecap', 'round')
    .attr('marker-end', 'url(#arrow)')
    .attr('pointer-events', 'stroke');

  // edge hover tooltip and emphasis (works alongside node highlight)
  link
    .on('mouseenter', (event: MouseEvent, d: any) => {
      d3.select(event.currentTarget as any)
        .attr('stroke-opacity', 0.95)
        .attr('stroke-width', (dw: any) => (dw.weight ? 1 + dw.weight : 1.8));
      // raise hovered link
      const nodeEl = event.currentTarget as SVGPathElement;
      nodeEl.parentNode?.appendChild(nodeEl);
    })
    .on('mousemove', (event: MouseEvent, d: any) => {
      d3.select(event.currentTarget as any)
        .attr('stroke-opacity', 0.9)
        .attr('stroke-width', (dw: any) => (dw.weight ? 1 + dw.weight : 1.8));
      const html = `<div><div class='font-semibold'>${d.type || 'relation'}</div>`+
        `<div class='text-muted-color'>weight: ${d.weight || 1}</div>`+
        (d.since ? `<div>since: ${d.since}</div>` : '')+
        (d.context ? `<div>context: ${d.context}</div>` : '')+
        `</div>`;
      const svgRect = (svgRef.value as any).getBoundingClientRect();
      showTip(html, (event as any).clientX - svgRect.left, (event as any).clientY - svgRect.top);
      // move to front for clarity
      const node = event.currentTarget as SVGPathElement;
      node.parentNode?.appendChild(node);
    })
    .on('mouseleave', (event: MouseEvent) => {
      const sel = d3.select(event.currentTarget as any);
      sel.attr('stroke-opacity', (dd: any) => Math.max(0.2, 0.55 - Math.min(250, Math.abs((pos.get(dd.target)!.x - pos.get(dd.source)!.x))) / 600))
         .attr('stroke-width', (dd: any) => dd.weight ? 0.6 + dd.weight * 0.8 : 1.2);
      hideTip();
    });

  // precompute adjacency maps for hover highlighting
  const outMap = new Map<number, Set<number>>();
  const inMap = new Map<number, Set<number>>();
  (nodes as any).forEach((n: any) => { outMap.set(n.id, new Set()); inMap.set(n.id, new Set()); });
  (links as any).forEach((e: any) => { outMap.get(e.source)!.add(e.target); inMap.get(e.target)!.add(e.source); });

  // draw nodes
  const node = g.selectAll('g.node')
    .data(nodes)
    .enter()
    .append('g')
    .attr('class', 'node');

  node.append('circle')
    .attr('r', (d: any) => d.id === props.customer.id ? 11 : 5 + Math.min(6, (d.degree || 0)))
    .attr('fill', (d: any) => color(d))
    .attr('stroke', '#111827')
    .attr('stroke-width', 1)
    .each(function(d: any){ (d as any).__radius = (d.id === props.customer.id ? 11 : 5 + Math.min(6, (d.degree || 0))); });

  // node hover tooltip + neighbor highlighting
  const dimOthers = (idsToKeep: Set<number>, linkIdsToKeep: Set<string>) => {
    // dim nodes
    node.select('circle')
      .attr('opacity', (nd: any) => idsToKeep.has(nd.id) ? 1 : 0.25)
      .attr('stroke-width', (nd: any) => idsToKeep.has(nd.id) ? 2 : 1);
    // dim links
    link
      .attr('stroke-opacity', (ld: any) => linkIdsToKeep.has(`${ld.source}|${ld.target}`) ? 0.95 : 0.12)
      .attr('stroke-width', (ld: any) => linkIdsToKeep.has(`${ld.source}|${ld.target}`) ? (ld.weight ? 1 + ld.weight : 1.8) : (ld.weight ? 0.6 + ld.weight * 0.5 : 1));
  };
  const clearDim = () => {
    node.select('circle')
      .attr('opacity', 1)
      .attr('stroke-width', 1);
    link
      .attr('stroke-opacity', (dd: any) => Math.max(0.2, 0.55 - Math.min(250, Math.abs((pos.get(dd.target)!.x - pos.get(dd.source)!.x))) / 600))
      .attr('stroke-width', (dd: any) => dd.weight ? 0.6 + dd.weight * 0.8 : 1.2);
  };

  node
    .on('mouseenter', (event: MouseEvent, d: any) => {
      const keepNodes = new Set<number>();
      const keepLinks = new Set<string>();

      // Always include the hovered node
      keepNodes.add(d.id);

      // Recursively collect ALL incoming ancestors and the edges along those paths
      const visited = new Set<number>();
      const dfsAncestors = (tid: number) => {
        if (visited.has(tid)) return;
        visited.add(tid);
        const parents = inMap.get(tid);
        if (!parents) return;
        for (const s of parents) {
          keepNodes.add(s);
          keepLinks.add(`${s}|${tid}`);
          dfsAncestors(s);
        }
      };
      dfsAncestors(d.id);

      // Optionally keep immediate outgoing neighbors for quick context
      for (const t of outMap.get(d.id) || []) {
        keepNodes.add(t);
        keepLinks.add(`${d.id}|${t}`);
      }

      dimOthers(keepNodes, keepLinks);
      // bring current group to front
      const gEl = event.currentTarget as SVGGElement;
      gEl.parentNode?.appendChild(gEl);
    })
    .on('mouseleave', () => {
      clearDim();
    })
    .on('mousemove', (event: MouseEvent, d: any) => {
      const html = `<div>`+
        `<div class='font-semibold mb-1'>${d.name}</div>`+
        (d.role ? `<div><span class='text-muted-color'>role:</span> ${d.role}</div>` : '')+
        (d.dept ? `<div><span class='text-muted-color'>dept:</span> ${d.dept}</div>` : '')+
        (d.company ? `<div><span class='text-muted-color'>company:</span> ${d.company}</div>` : '')+
        (d.country ? `<div><span class='text-muted-color'>country:</span> ${d.country}</div>` : '')+
        `</div>`;
      const svgRect = (svgRef.value as any).getBoundingClientRect();
      showTip(html, (event as any).clientX - svgRect.left, (event as any).clientY - svgRect.top);
    })
    .on('mouseleave', hideTip as any);

  node.append('text')
    .text((d: any) => (d.id === props.customer.id ? 'You' : ''))
    .attr('fill', 'currentColor')
    .attr('font-size', 10)
    .attr('dx', 10)
    .attr('dy', 3);

  // set static positions for LTR layout
  // compute small per-pair offset to separate parallel edges
  const pairCount = new Map<string, number>();
  const pairIndex = new Map<string, number>();
  (links as any).forEach((e: any) => {
    const key = `${e.source}|${e.target}`;
    pairCount.set(key, (pairCount.get(key) || 0) + 1);
  });
  (links as any).forEach((e: any) => {
    const key = `${e.source}|${e.target}`;
    const idx = (pairIndex.get(key) || 0);
    pairIndex.set(key, idx + 1);
    (e as any).__pairIdx = idx;
    (e as any).__pairTotal = pairCount.get(key) || 1;
  });

  const pathFor = (d: any) => {
    const p1 = pos.get(d.source)!; const p2 = pos.get(d.target)!;
    const dx = p2.x - p1.x; const dy = p2.y - p1.y;
    // offset for parallel edges, spread around center
    const total = (d as any).__pairTotal || 1;
    const idx = (d as any).__pairIdx || 0;
    // dynamic parallel spread based on vertical separation
    const sep = Math.abs(dy);
    const baseSpread = sep < 20 ? 4 : sep < 60 ? 6 : 10;
    const spread = Math.min(18, baseSpread * (total - 1));
    const offset = total > 1 ? (-spread/2 + (idx * (spread/(Math.max(1,total-1))))) : 0;

    // shorten at each end to touch node perimeter rather than center
    const r1 = (d.source === props.customer.id ? 11 : 5 + Math.min(6, (degreeMap[d.source] || 0)));
    const r2 = (d.target === props.customer.id ? 11 : 5 + Math.min(6, (degreeMap[d.target] || 0)));
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len; const uy = dy / len;
    const nx = -uy; const ny = ux; // normal for lateral offsets
    const sX = p1.x + ux * (r1 + 2);
    const sY = p1.y + uy * (r1 + 2);
    const tX = p2.x - ux * (r2 + 5); // slightly less to avoid overlapping node stroke
    const tY = p2.y - uy * (r2 + 5);

    // cubic bezier with gentle bend
    let bend = Math.max(-32, Math.min(32, dy * 0.18));
    if (Math.abs(dy) < 12) bend = 14 * (dy === 0 ? 1 : Math.sign(dy));
    const c1x = sX + dx * 0.33 + nx * offset; const c1y = sY + bend + ny * offset;
    const c2x = sX + dx * 0.66 + nx * offset; const c2y = tY - bend + ny * offset;

    return `M${sX},${sY} C${c1x},${c1y} ${c2x},${c2y} ${tX},${tY}`;
  };
  link.attr('d', pathFor as any);

  node.attr('transform', (d: any) => {
    const p = pos.get(d.id)!;
    (d as any).x = p.x; (d as any).y = p.y;
    return `translate(${p.x},${p.y})`;
  });

  // hide tooltip when leaving the svg area
  // network filter menu intentionally hidden per requirements
  svg.on('mouseleave', hideTip as any);

  cleanup = () => {
    svg.selectAll('*').remove();
  };
}

onMounted(async () => {
  await nextTick();
  render();
});

watch(() => [props.customer?.id, props.allCustomers?.length], async () => {
  await nextTick();
  render();
});

onBeforeUnmount(() => {
  if (cleanup) cleanup();
});
</script>
