import { select } from 'd3-selection';
import 'd3-transition';
import { type ZoomBehavior, zoom, zoomIdentity } from 'd3-zoom';
import { type KeyboardEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BADGE_RADIUS,
  EDGE_FONT_SIZE,
  type GraphBadge,
  type GraphLayout,
  type GraphNode,
  layoutGraph,
  pathTo,
} from '../core/graphLayout.ts';
import { unansweredPositions } from '../core/expansion.ts';
import { START_KEY } from '../core/position.ts';
import type { PositionKey, Repertoire, RepertoireMove } from '../core/types.ts';
import { ExpandPanel } from '../panels/ExpandPanel.tsx';
import { IncompleteLines } from '../panels/IncompleteLines.tsx';
import type { Expansion } from '../panels/useExpansion.ts';

const MAX_SCALE = 3;
/** Below this, labels are too small to read. */
const READABLE_SCALE = 0.65;
const FIT_MARGIN = 24;

interface GraphScreenProps {
  repertoire: Repertoire;
  currentPosition: PositionKey;
  onOpen: (key: PositionKey, path: RepertoireMove[]) => void;
  expansion: Expansion;
}

export function GraphScreen({ repertoire, currentPosition, onOpen, expansion }: GraphScreenProps) {
  const layout = useMemo(() => layoutGraph(repertoire), [repertoire]);
  const incompleteLines = useMemo(
    () =>
      unansweredPositions(repertoire)
        .map((key) => pathTo(layout, key))
        .sort((a, b) => a.length - b.length),
    [repertoire, layout],
  );
  const [hoveredLink, setHoveredLink] = useState<number>();
  /** Stays highlighted after panning, when the badge is no longer under the pointer. */
  const [followedLink, setFollowedLink] = useState<number>();
  const activeLink = hoveredLink ?? followedLink;
  const svg = useRef<SVGSVGElement>(null);
  const content = useRef<SVGGElement>(null);
  const zoomer = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);

  const fitAll = useCallback(() => {
    const { scale, x, y } = fit(layout, svg.current!);
    zoomer.current!.transform(select(svg.current!), centeredOn(svg.current!, x, y, scale));
  }, [layout]);

  const initialPosition = useRef(currentPosition);
  useEffect(() => {
    const element = svg.current!;
    const whole = fit(layout, element);
    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([Math.min(whole.scale, READABLE_SCALE), MAX_SCALE])
      .on('zoom', ({ transform }) => content.current!.setAttribute('transform', transform));
    zoomer.current = behavior;

    const selection = select(element).call(behavior).on('dblclick.zoom', null);
    // Open large graphs at a readable size around the board's position instead.
    const focus =
      whole.scale >= READABLE_SCALE
        ? whole
        : {
            ...(layout.nodes.get(initialPosition.current) ?? layout.nodes.get(START_KEY)!),
            scale: READABLE_SCALE,
          };
    behavior.transform(selection, centeredOn(element, focus.x, focus.y, focus.scale));
    return () => {
      selection.interrupt().on('.zoom', null);
    };
  }, [layout]);

  const openNode = useCallback(
    (key: PositionKey) => onOpen(key, pathTo(layout, key)),
    [layout, onOpen],
  );

  const followBadge = useCallback(
    (badge: GraphBadge) => {
      const partner = layout.nodes.get(badge.partner)!;
      const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      setFollowedLink(badge.number);
      zoomer.current!.translateTo(
        select(svg.current!).transition().duration(animate ? 500 : 0),
        partner.x,
        partner.y,
      );
    },
    [layout],
  );

  return (
    <div className="graph-screen">
      <svg ref={svg} className="graph" role="group" aria-label={`Graph of ${repertoire.name}`}>
        <g ref={content}>
          <Rings radii={layout.ringRadii} />
          <Edges layout={layout} />
          {[...layout.nodes.values()].map((node) => (
            <Node
              key={node.key}
              node={node}
              current={node.key === currentPosition}
              activeLink={
                node.badges.some((badge) => badge.number === activeLink) ? activeLink : undefined
              }
              onOpen={openNode}
              onHoverBadge={setHoveredLink}
              onFollowBadge={followBadge}
              layout={layout}
            />
          ))}
        </g>
      </svg>
      <button type="button" onClick={fitAll}>
        Show all
      </button>
      <div className="graph-panels">
        <ExpandPanel repertoire={repertoire} expansion={expansion} />
        <IncompleteLines
          lines={incompleteLines}
          onOpen={(line) => onOpen(line.at(-1)!.to, line)}
        />
      </div>
    </div>
  );
}

const Rings = memo(function Rings({ radii }: { radii: number[] }) {
  return radii.slice(1).map((radius) => <circle key={radius} className="ring" r={radius} />);
});

const Edges = memo(function Edges({ layout }: { layout: GraphLayout }) {
  return (
    <>
      {layout.edges.map(({ move, points }) => (
        <path
          key={move.id}
          className="edge"
          d={`M${points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}`}
        />
      ))}
      {/* After every line, so none runs over a label. */}
      {layout.edges.map(
        ({ move, label }) =>
          label && (
            <text key={move.id} className="edge-label" fontSize={EDGE_FONT_SIZE} {...label}>
              {move.san}
            </text>
          ),
      )}
    </>
  );
});

interface NodeProps {
  node: GraphNode;
  layout: GraphLayout;
  current: boolean;
  /** Set only when one of this node's badges is active. */
  activeLink: number | undefined;
  onOpen: (key: PositionKey) => void;
  onHoverBadge: (number: number | undefined) => void;
  onFollowBadge: (badge: GraphBadge) => void;
}

/** Memoized so that hovering a badge redraws two nodes, not the whole graph. */
const Node = memo(function Node(props: NodeProps) {
  const { node, layout, current, activeLink } = props;
  const classes = [
    'node',
    node.movedBy ?? 'start',
    current && 'current',
    activeLink !== undefined && 'highlighted',
  ];

  return (
    <g transform={`translate(${node.x},${node.y})`}>
      <g
        className={classes.filter(Boolean).join(' ')}
        role="button"
        tabIndex={0}
        aria-label={node.label}
        onClick={() => props.onOpen(node.key)}
        onKeyDown={onActivate(() => props.onOpen(node.key))}
      >
        <circle r={layout.nodeRadius} />
        <text fontSize={node.fontSize}>{node.label}</text>
      </g>
      {node.badges.map((badge) => {
        const description = describeBadge(badge, node, layout);
        return (
          <g
            key={badge.number}
            className={`badge${badge.number === activeLink ? ' highlighted' : ''}`}
            transform={`translate(${badge.x - node.x},${badge.y - node.y})`}
            role="button"
            tabIndex={0}
            aria-label={description}
            onMouseEnter={() => props.onHoverBadge(badge.number)}
            onMouseLeave={() => props.onHoverBadge(undefined)}
            onClick={() => props.onFollowBadge(badge)}
            onKeyDown={onActivate(() => props.onFollowBadge(badge))}
          >
            <title>{description}</title>
            <circle r={BADGE_RADIUS} />
            <text>{badge.number}</text>
          </g>
        );
      })}
    </g>
  );
});

function describeBadge({ number, move, partner }: GraphBadge, node: GraphNode, layout: GraphLayout) {
  const other = layout.nodes.get(partner)!.label;
  return move.from === node.key
    ? `Link ${number}: ${move.san} from here leads to ${other}`
    : `Link ${number}: ${move.san} leads here from ${other}`;
}

function onActivate(action: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    action();
  };
}

/** The view that shows the whole graph, without enlarging small ones. */
function fit({ bounds }: GraphLayout, { clientWidth, clientHeight }: SVGSVGElement) {
  const width = bounds.right - bounds.left + 2 * FIT_MARGIN;
  const height = bounds.bottom - bounds.top + 2 * FIT_MARGIN;
  return {
    scale: Math.min(1, clientWidth / width, clientHeight / height),
    x: (bounds.left + bounds.right) / 2,
    y: (bounds.top + bounds.bottom) / 2,
  };
}

function centeredOn({ clientWidth, clientHeight }: SVGSVGElement, x: number, y: number, scale: number) {
  return zoomIdentity
    .translate(clientWidth / 2, clientHeight / 2)
    .scale(scale)
    .translate(-x, -y);
}
