// Web Drafter: a small shape editor with straight edges and bezier curves.
//
//   import { createDrafter } from '@tcarisland/web-drafter';
//   const drafter = createDrafter(element, { onChange: (shapes) => {} });
//   drafter.destroy();
//
// Everything lives inside `element`: the toolbar, canvas and side panel are
// built there, and keyboard shortcuts only apply while the drafter has focus.

// ---------------------------------------------------------------- tiny SVG helper
//
// Just enough of an SVG.js-like chaining API for the renderer below.

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgNode(parent, tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach((k) => node.setAttribute(k, attrs[k]));
  parent.appendChild(node);
  return wrap(node);
}

function wrap(node) {
  const set = (k, v) => { if (v !== undefined && v !== null) node.setAttribute(k, v); };
  const w = {
    node,
    attr(k, v) { set(k, v); return w; },
    addClass(c) { node.classList.add(c); return w; },
    fill(f) {
      if (typeof f === 'string') set('fill', f);
      else { set('fill', f.color); set('fill-opacity', f.opacity); }
      return w;
    },
    stroke(s) {
      if (typeof s === 'string') { set('stroke', s); return w; }
      set('stroke', s.color); set('stroke-opacity', s.opacity); set('stroke-width', s.width);
      set('stroke-linejoin', s.linejoin); set('stroke-linecap', s.linecap); set('stroke-dasharray', s.dasharray);
      return w;
    },
    // circles and rects only
    center(x, y) {
      if (node.tagName === 'circle') { set('cx', x); set('cy', y); }
      else { set('x', x - node.getAttribute('width') / 2); set('y', y - node.getAttribute('height') / 2); }
      return w;
    },
    move(x, y) { set('x', x); set('y', y); return w; },
    rotate(deg) {
      const cx = +node.getAttribute('x') + node.getAttribute('width') / 2;
      const cy = +node.getAttribute('y') + node.getAttribute('height') / 2;
      set('transform', `rotate(${deg} ${cx} ${cy})`);
      return w;
    }
  };
  return w;
}

function svgLayer(svg) {
  const g = svgNode(svg, 'g').node;
  return {
    node: g,
    clear() { while (g.firstChild) g.removeChild(g.firstChild); },
    path(d) { return svgNode(g, 'path', { d }); },
    circle(size) { return svgNode(g, 'circle', { r: size / 2 }); },
    rect(width, height) { return svgNode(g, 'rect', { width, height }); },
    line(x1, y1, x2, y2) { return svgNode(g, 'line', { x1, y1, x2, y2 }); }
  };
}

// ---------------------------------------------------------------- markup

const TEMPLATE = `
  <header class="wd-toolbar">
    <span class="wd-brand">Web Drafter</span>
    <div class="wd-tools" role="group" aria-label="Tools">
      <button type="button" data-tool="move" title="Move shapes (V)">Move <kbd>V</kbd></button>
      <button type="button" data-tool="transform" title="Resize and rotate shapes (R)">Transform <kbd>R</kbd></button>
      <button type="button" data-tool="draw" title="Draw shapes (P)">Draw <kbd>P</kbd></button>
      <button type="button" data-tool="edit" title="Edit points and curves (A)">Edit <kbd>A</kbd></button>
    </div>
    <span class="wd-sep"></span>
    <button type="button" class="wd-btn-finish" title="Finish the shape (Enter or double-click)">Finish</button>
    <button type="button" class="wd-btn-cancel" title="Cancel the shape (Esc)">Cancel</button>
    <button type="button" class="wd-btn-undo" title="Undo (Cmd/Ctrl+Z)">Undo</button>
    <button type="button" class="wd-btn-redo" title="Redo (Cmd/Ctrl+Shift+Z or Ctrl+Y)">Redo</button>
    <button type="button" class="wd-btn-delete" title="Delete the selection (Delete)">Delete</button>
    <button type="button" class="wd-btn-copy" title="Copy the selected shapes (Cmd/Ctrl+C)">Copy</button>
    <button type="button" class="wd-btn-paste" title="Paste (Cmd/Ctrl+V)">Paste</button>
    <button type="button" class="wd-btn-curve" title="Give the straight edges at the selected points curve handles (Edit tool)">Curve points</button>
    <button type="button" class="wd-btn-straighten" title="Remove the curve handles from the edges at the selected points (Edit tool)" hidden>Straighten points</button>
    <span class="wd-sep"></span>
    <label class="wd-check"><input type="checkbox" class="wd-snap" checked> Snap to grid</label>
    <span class="wd-spacer"></span>
    <button type="button" class="wd-btn-clear">Clear all</button>
    <button type="button" class="wd-btn-export wd-primary">Export SVG</button>
  </header>

  <div class="wd-main">
    <div class="wd-canvas"></div>

    <aside class="wd-panel">
      <section>
        <h2>Style</h2>
        <p class="wd-muted wd-style-target"></p>
        <div class="wd-field"><span>Fill</span><input type="color" class="wd-fill"></div>
        <div class="wd-field"><span>Fill opacity</span><input type="range" class="wd-fill-opacity" min="0" max="1" step="0.05"><output data-for="fill-opacity"></output></div>
        <div class="wd-field"><span>Stroke</span><input type="color" class="wd-stroke"></div>
        <div class="wd-field"><span>Stroke opacity</span><input type="range" class="wd-stroke-opacity" min="0" max="1" step="0.05"><output data-for="stroke-opacity"></output></div>
        <div class="wd-field"><span>Stroke width</span><input type="range" class="wd-stroke-width" min="0" max="20" step="1"><output data-for="stroke-width"></output></div>
      </section>

      <section class="wd-grow">
        <h2>Shapes</h2>
        <p class="wd-muted wd-empty">None yet. Click on the canvas to start one.</p>
        <ul class="wd-polylist"></ul>
      </section>

      <section class="wd-details" hidden>
        <h2 class="wd-details-title"></h2>
        <ol class="wd-details-points"></ol>
      </section>
    </aside>
  </div>

  <footer class="wd-statusbar">
    <span class="wd-hint"></span>
    <span class="wd-coords"></span>
  </footer>
`;

// ---------------------------------------------------------------- the editor

/**
 * Build a drafter inside `root`.
 * options:
 *   shapes     initial shapes, as returned by getShapes()
 *   onChange   called with the shapes whenever they change
 *   filename   name for "Export SVG" downloads (default "drawing.svg")
 */
export function createDrafter(root, options = {}) {
  root.classList.add('web-drafter');
  if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '0');
  root.innerHTML = TEMPLATE;

  const GRID = 10;          // snap size in px
  const CLOSE_RADIUS = 10;  // how close to the first node a click must be to close the shape
  const HANDLE_RADIUS = 8;  // how close the pointer must be to grab a node or handle
  const EDGE_RADIUS = 6;    // how close a double-click must be to an edge to insert a node
  const DRAG_THRESHOLD = 3; // px the mouse must travel before a press counts as a drag
  const PASTE_OFFSET = 20;  // px each paste is shifted from the previous one
  const HISTORY_LIMIT = 200;
  const ROTATE_RADIUS = 24; // how far outside a box corner a press still rotates
  const ROTATE_SNAP = Math.PI / 12; // Shift snaps rotation to 15° steps

  const TOOLS = {
    move: { key: 'v', label: 'Move' },
    transform: { key: 'r', label: 'Transform' },
    draw: { key: 'p', label: 'Draw' },
    edit: { key: 'a', label: 'Edit' }
  };

  const $ = (name) => root.querySelector('.wd-' + name);

  // ---------------------------------------------------------------- state
  //
  // A shape is a closed path of nodes. Each node is
  //   { p: [x, y], in: [dx, dy] | null, out: [dx, dy] | null, smooth: bool }
  // where `in` and `out` are bezier control handles relative to p. A node with
  // no handles is a sharp corner; a segment where neither end has a handle is a
  // straight line. `smooth` means dragging one handle mirrors the other.

  const state = {
    tool: 'draw',
    shapes: [],        // finished shapes, back to front: { id, name, nodes, style }
    current: null,     // shape being drawn: { nodes, style }
    selection: [],     // ids of selected shapes
    nodeSel: [],       // selected nodes in the edit tool: { id, i }
    handleSel: [],     // selected bezier handles: { id, i, side }
    nextId: 1,
    style: { fill: '#ffcc00', fillOpacity: 0.5, stroke: '#cc00cc', strokeOpacity: 1, strokeWidth: 2 }
  };
  const history = [];   // snapshots for undo
  const redoStack = [];
  let clipboard = null; // { shapes, pastes }
  let pointer = null;   // { raw, pos, shift, alt } while the mouse is over the canvas or dragging
  let drag = null;      // active drag, see the mousedown handlers
  let hover = null;     // { kind: 'node' | 'handle', id, i, side } under the pointer (edit tool)
  let flashTimer = null;
  let pivot = null;     // transform tool origin point [x, y]; null means the selection's center
  let xfHover = null;   // transform-tool part under the pointer: { type: 'scale' | 'rotate' | 'pivot', hx, hy }

  const canvasEl = $('canvas');
  const svgEl = svgNode(canvasEl, 'svg', { width: '100%', height: '100%' }).node;
  const shapesLayer = svgLayer(svgEl);
  const overlayLayer = svgLayer(svgEl);
  overlayLayer.node.setAttribute('pointer-events', 'none');

  const controls = {
    fill: $('fill'),
    fillOpacity: $('fill-opacity'),
    stroke: $('stroke'),
    strokeOpacity: $('stroke-opacity'),
    strokeWidth: $('stroke-width')
  };

  // ---------------------------------------------------------------- geometry

  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const neg = (v) => [-v[0], -v[1]];
  const len = (v) => Math.hypot(v[0], v[1]);
  const dist = (a, b) => len(sub(a, b));
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const round = (v) => Math.round(v * 100) / 100;
  const fmt = (pt) => round(pt[0]) + ' ' + round(pt[1]);

  const newNode = (p) => ({ p, in: null, out: null, smooth: false });
  const hasCurve = (n) => !!(n.in || n.out);
  const handlePos = (n, side) => (n[side] ? add(n.p, n[side]) : n.p);

  // two nodes are enough for a closed shape if there is a curve between them
  const canClose = (nodes) => nodes.length >= 3 || (nodes.length === 2 && nodes.some(hasCurve));

  // the four control points of the segment from node a to node b
  const segment = (a, b) => [a.p, handlePos(a, 'out'), handlePos(b, 'in'), b.p];

  function bezierAt(P, t) {
    const a = lerp(P[0], P[1], t), b = lerp(P[1], P[2], t), c = lerp(P[2], P[3], t);
    return lerp(lerp(a, b, t), lerp(b, c, t), t);
  }

  // de Casteljau split of segment P at t
  function splitBezier(P, t) {
    const q0 = lerp(P[0], P[1], t), q1 = lerp(P[1], P[2], t), q2 = lerp(P[2], P[3], t);
    const r0 = lerp(q0, q1, t), r1 = lerp(q1, q2, t);
    return { q0, r0, s: lerp(r0, r1, t), r1, q2 };
  }

  // points along a closed shape's outline, `steps` per segment
  function outlinePoints(nodes, steps) {
    const pts = [];
    nodes.forEach((a, i) => {
      const P = segment(a, nodes[(i + 1) % nodes.length]);
      for (let k = 0; k < steps; k++) pts.push(bezierAt(P, k / steps));
    });
    return pts;
  }

  function segmentD(a, b) {
    if (!a.out && !b.in) return 'L' + fmt(b.p);
    return 'C' + fmt(handlePos(a, 'out')) + ' ' + fmt(handlePos(b, 'in')) + ' ' + fmt(b.p);
  }

  function pathD(nodes, closed) {
    if (!nodes.length) return '';
    let d = 'M' + fmt(nodes[0].p);
    for (let i = 1; i < nodes.length; i++) d += segmentD(nodes[i - 1], nodes[i]);
    if (closed && nodes.length > 1) d += segmentD(nodes[nodes.length - 1], nodes[0]) + 'Z';
    return d;
  }

  // Shift lock: keep pos on the horizontal or vertical line through `from`,
  // whichever is closer to where the pointer is
  function lockAxis(from, pos) {
    return Math.abs(pos[0] - from[0]) >= Math.abs(pos[1] - from[1])
      ? [pos[0], from[1]]
      : [from[0], pos[1]];
  }

  // Shift on a handle: snap its angle to 45° steps, keep its length
  function lockAngle(v) {
    const a = Math.round(Math.atan2(v[1], v[0]) / (Math.PI / 4)) * (Math.PI / 4);
    const l = len(v);
    return [round(Math.cos(a) * l), round(Math.sin(a) * l)];
  }

  // the opposite handle of a smooth node: same length as before, pointing away from v
  function lockLength(opposite, v) {
    const l = len(opposite), lv = len(v) || 1;
    return [round(-v[0] / lv * l), round(-v[1] / lv * l)];
  }

  // { x0, y0, x1, y1 } from two corners
  function rectOf(a, b) {
    return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
  }
  const inRect = (p, r) => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;

  // ---------------------------------------------------------------- helpers

  const copyStyle = (s) => Object.assign({}, s);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const findShape = (id) => state.shapes.find((s) => s.id === id) || null;
  const isSelected = (id) => state.selection.includes(id);
  const selectedShapes = () => state.shapes.filter((s) => isSelected(s.id)); // back to front
  const isNodeSel = (id, i) => state.nodeSel.some((k) => k.id === id && k.i === i);
  const snapOn = () => $('snap').checked;
  const snap = (v) => (snapOn() ? Math.round(v / GRID) * GRID : Math.round(v));
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  // drop selected nodes and handles whose shape is gone or no longer selected
  function pruneNodeSel() {
    state.nodeSel = state.nodeSel.filter((k) => {
      const s = findShape(k.id);
      return s && isSelected(k.id) && k.i < s.nodes.length;
    });
    state.handleSel = state.handleSel.filter((h) => {
      const s = findShape(h.id);
      return s && isSelected(h.id) && s.nodes[h.i] && s.nodes[h.i][h.side];
    });
  }

  const isHandleSel = (id, i, side) => state.handleSel.some((h) => h.id === id && h.i === i && h.side === side);
  const otherSide = (side) => (side === 'in' ? 'out' : 'in');

  // a click on a point: Shift toggles it in the selection (points and handles
  // together), a plain click on an unselected point selects only it.
  // Returns whether the press should go on to drag the selection.
  function pickNode(id, i, shift) {
    if (shift) {
      state.nodeSel = isNodeSel(id, i)
        ? state.nodeSel.filter((k) => !(k.id === id && k.i === i))
        : state.nodeSel.concat({ id, i });
      return isNodeSel(id, i);
    }
    if (!isNodeSel(id, i)) {
      state.nodeSel = [{ id, i }];
      state.handleSel = [];
    }
    return true;
  }

  // the same for a handle
  function pickHandle(id, i, side, shift) {
    if (shift) {
      state.handleSel = isHandleSel(id, i, side)
        ? state.handleSel.filter((h) => !(h.id === id && h.i === i && h.side === side))
        : state.handleSel.concat({ id, i, side });
      return isHandleSel(id, i, side);
    }
    if (!isHandleSel(id, i, side)) {
      state.handleSel = [{ id, i, side }];
      state.nodeSel = [];
    }
    return true;
  }

  function readPointer(e) {
    const r = canvasEl.getBoundingClientRect();
    const raw = [e.clientX - r.left, e.clientY - r.top];
    return { raw, pos: raw.map(snap), shift: e.shiftKey, alt: e.altKey, mod: e.metaKey || e.ctrlKey };
  }

  const lastNode = () => state.current.nodes[state.current.nodes.length - 1];

  // where a draw-tool press at p would put the next node
  function drawPos(p) {
    return state.current && p.shift ? lockAxis(lastNode().p, p.pos) : p.pos;
  }

  // the point the Shift axis lock is anchored to right now, or null
  function lockOrigin() {
    if (!pointer || !pointer.shift) return null;
    if (drag) return drag.moved && (drag.type === 'shapes' || drag.type === 'nodes') ? drag.origin : null;
    if (state.tool === 'draw' && state.current && !nearFirstNode(pointer)) return lastNode().p;
    return null;
  }

  function shapeIdAt(e) {
    const id = e.target.getAttribute && e.target.getAttribute('data-id');
    return id ? Number(id) : null;
  }

  function nearFirstNode(p) {
    const c = state.current;
    return !!c && canClose(c.nodes) && dist(p.raw, c.nodes[0].p) <= CLOSE_RADIUS;
  }

  // what the edit tool would grab at raw, front-most selected shape first;
  // a handle wins over a node
  function grabAt(raw) {
    const shapes = selectedShapes().reverse();
    let best = null, bestD = HANDLE_RADIUS;
    shapes.forEach((s) => s.nodes.forEach((n, i) => ['in', 'out'].forEach((side) => {
      if (!n[side]) return;
      const d = dist(handlePos(n, side), raw);
      if (d < bestD) { best = { kind: 'handle', id: s.id, i, side }; bestD = d; }
    })));
    if (best) return best;
    shapes.forEach((s) => s.nodes.forEach((n, i) => {
      const d = dist(n.p, raw);
      if (d < bestD) { best = { kind: 'node', id: s.id, i }; bestD = d; }
    }));
    return best;
  }

  // the handle of a selected shape under raw (any tool), or null
  function handleAt(raw) {
    const g = grabAt(raw);
    return g && g.kind === 'handle' ? g : null;
  }

  // nearest node of any shape, front-most first: { kind: 'node', id, i }, or null
  function nodeOnAnyShape(raw) {
    let best = null, bestD = HANDLE_RADIUS;
    state.shapes.slice().reverse().forEach((s) => s.nodes.forEach((n, i) => {
      const d = dist(n.p, raw);
      if (d < bestD) { best = { kind: 'node', id: s.id, i }; bestD = d; }
    }));
    return best;
  }

  // nearest point on a selected shape's outline: { id, i (segment start), t }, or null
  function edgeAt(raw) {
    let best = null, bestD = EDGE_RADIUS;
    selectedShapes().forEach((s) => {
      const nodes = s.nodes;
      nodes.forEach((a, i) => {
        const P = segment(a, nodes[(i + 1) % nodes.length]);
        for (let k = 0; k <= 64; k++) {
          const d = dist(bezierAt(P, k / 64), raw);
          if (d <= bestD) { best = { id: s.id, i, t: k / 64 }; bestD = d; }
        }
      });
    });
    return best;
  }

  function snapshot() {
    return JSON.stringify({
      shapes: state.shapes, current: state.current, selection: state.selection,
      nodeSel: state.nodeSel, nextId: state.nextId
    });
  }

  function pushHistory(before = snapshot()) {
    redoStack.length = 0;
    history.push(before);
    if (history.length > HISTORY_LIMIT) history.shift();
  }

  function flash(msg) {
    $('hint').textContent = msg;
    $('hint').classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashTimer = null; renderStatus(); }, 2500);
  }

  // ---------------------------------------------------------------- actions: tools and drawing

  function setTool(tool) {
    if (tool === state.tool) return;
    // leaving the draw tool: keep a shape that can be finished, drop one that can't
    if (state.current) {
      if (canClose(state.current.nodes)) finish();
      else cancel();
    }
    state.nodeSel = [];
    state.handleSel = [];
    state.tool = tool;
    hover = null;
    xfHover = null;
    pivot = null;
    syncStyleControls();
    render();
  }

  function removeLastNode() {
    if (!state.current) return;
    pushHistory();
    state.current.nodes.pop();
    if (!state.current.nodes.length) state.current = null;
    syncStyleControls();
    render();
  }

  function finish(opts) {
    const c = state.current;
    if (!c) return;
    if (!canClose(c.nodes)) { flash('A shape needs at least 3 points, or 2 with a curve.'); return; }
    if (!(opts && opts.noHistory)) pushHistory();
    const id = state.nextId++;
    state.shapes.push({ id, name: 'Shape ' + id, nodes: c.nodes, style: c.style });
    state.current = null;
    syncStyleControls();
    render();
  }

  // Esc: cancel the shape being drawn, else drop the handle or point selection, else the shape selection
  function cancel() {
    if (state.current) {
      pushHistory();
      state.current = null;
      syncStyleControls();
      render();
    } else if (state.handleSel.length) {
      state.handleSel = [];
      render();
    } else if (state.nodeSel.length) {
      state.nodeSel = [];
      render();
    } else if (state.selection.length) {
      setSelection([]);
    }
  }

  // ---------------------------------------------------------------- actions: selection

  function setSelection(ids, nodeSel) {
    if (ids.length && state.current) return; // don't interrupt a shape in progress
    state.selection = ids;
    pivot = null;
    if (nodeSel) state.nodeSel = nodeSel;
    pruneNodeSel();
    hover = null;
    syncStyleControls();
    render();
  }

  function toggleShape(id) {
    setSelection(isSelected(id) ? state.selection.filter((x) => x !== id) : state.selection.concat(id));
  }

  function selectAll() {
    if (state.current) return;
    const ids = state.shapes.map((s) => s.id);
    const nodes = state.tool === 'edit'
      ? [].concat(...state.shapes.map((s) => s.nodes.map((_, i) => ({ id: s.id, i }))))
      : [];
    setSelection(ids, nodes);
  }

  // marquee: shapes whose outline passes through the box (move tool),
  // or nodes inside the box (edit tool)
  function selectInRect(r, additive) {
    if (state.tool === 'edit') {
      if (!additive) state.handleSel = [];
      const hits = [];
      state.shapes.forEach((s) => s.nodes.forEach((n, i) => { if (inRect(n.p, r)) hits.push({ id: s.id, i }); }));
      const nodes = additive
        ? state.nodeSel.concat(hits.filter((h) => !isNodeSel(h.id, h.i)))
        : hits;
      const ids = state.shapes.map((s) => s.id)
        .filter((id) => (additive && isSelected(id)) || nodes.some((k) => k.id === id));
      setSelection(ids, nodes);
    } else {
      const hits = state.shapes.filter((s) => outlinePoints(s.nodes, 16).some((p) => inRect(p, r))).map((s) => s.id);
      setSelection(additive ? state.selection.concat(hits.filter((id) => !isSelected(id))) : hits);
    }
  }

  // ---------------------------------------------------------------- actions: shapes

  function deleteShapes(ids, verb) {
    if (!ids.length) return;
    pushHistory();
    const first = findShape(ids[0]);
    state.shapes = state.shapes.filter((s) => !ids.includes(s.id));
    state.selection = state.selection.filter((id) => !ids.includes(id));
    pruneNodeSel();
    syncStyleControls();
    render();
    flash((verb || 'Deleted') + ' ' + (ids.length === 1 ? first.name : ids.length + ' shapes') + '. Undo with ⌘/Ctrl+Z.');
  }

  function translateNodes(nodes, dx, dy) {
    return nodes.map((n) => Object.assign({}, n, { p: [n.p[0] + dx, n.p[1] + dy] }));
  }

  function nudge(dx, dy) {
    if (state.handleSel.length || (state.tool === 'edit' && state.nodeSel.length)) {
      pushHistory();
      state.nodeSel.forEach((k) => {
        const n = findShape(k.id).nodes[k.i];
        n.p = [n.p[0] + dx, n.p[1] + dy];
      });
      // a handle whose point also moved has already come along
      state.handleSel.forEach((h) => {
        if (isNodeSel(h.id, h.i)) return;
        const n = findShape(h.id).nodes[h.i];
        n[h.side] = [n[h.side][0] + dx, n[h.side][1] + dy];
        n.smooth = false;
      });
    } else if (state.selection.length) {
      pushHistory();
      selectedShapes().forEach((s) => { s.nodes = translateNodes(s.nodes, dx, dy); });
      if (pivot) pivot = [pivot[0] + dx, pivot[1] + dy];
    } else {
      return;
    }
    render();
  }

  function clearAll() {
    if (!state.shapes.length && !state.current) return;
    pushHistory();
    state.shapes = [];
    state.current = null;
    state.selection = [];
    state.nodeSel = [];
    syncStyleControls();
    render();
    flash('Cleared. Undo with ⌘/Ctrl+Z.');
  }

  // ---------------------------------------------------------------- actions: points

  function removeNode(shape, i) {
    const rest = shape.nodes.filter((_, k) => k !== i);
    if (!canClose(rest)) { flash('A shape needs at least 3 points, or 2 with a curve.'); return; }
    pushHistory();
    shape.nodes = rest;
    state.nodeSel = [];
    hover = null;
    render();
  }

  // Delete: remove the selected points, and straighten the edges of the
  // selected handles (each handle goes with its partner at the edge's other
  // end). A shape left with too few points to close is removed entirely; one
  // that would only lose curves that way keeps them.
  function deleteSelectedNodes() {
    const nPoints = state.nodeSel.length;
    if (!nPoints && !state.handleSel.length) return;
    pushHistory();
    let removed = 0, kept = 0, nHandles = 0;
    selectedShapes().forEach((s) => {
      const handles = state.handleSel.filter((h) => h.id === s.id);
      const nodes = clone(s.nodes), N = nodes.length;
      handles.forEach((h) => {
        const j = h.side === 'out' ? (h.i + 1) % N : (h.i - 1 + N) % N;
        nodes[h.i][h.side] = null;
        nodes[j][otherSide(h.side)] = null;
        nodes[h.i].smooth = nodes[j].smooth = false;
      });
      const keep = nodes.filter((_, i) => !isNodeSel(s.id, i));
      if (keep.length === N && !handles.length) return;
      if (canClose(keep)) {
        s.nodes = keep;
        nHandles += handles.length;
      } else if (keep.length < N) {
        state.shapes = state.shapes.filter((x) => x !== s);
        removed++;
      } else {
        kept++;
      }
    });
    state.nodeSel = [];
    state.handleSel = [];
    state.selection = state.selection.filter((id) => findShape(id));
    hover = null;
    syncStyleControls();
    render();
    const what = [nPoints && plural(nPoints, 'point'), nHandles && plural(nHandles, 'handle')].filter(Boolean).join(' and ');
    flash((what ? 'Deleted ' + what : 'Nothing deleted') +
      (removed ? ' and ' + plural(removed, 'shape') + ' left too small' : '') +
      (kept ? '. ' + plural(kept, 'shape') + ' kept their curves: a shape needs at least 3 points, or 2 with a curve' : '') +
      '. Undo with ⌘/Ctrl+Z.');
  }

  // remove a handle and its partner at the other end of the same edge,
  // so the edge becomes a straight line
  function removeHandle(shape, i, side) {
    const nodes = shape.nodes, N = nodes.length;
    const j = side === 'out' ? (i + 1) % N : (i - 1 + N) % N;
    const otherSide = side === 'out' ? 'in' : 'out';
    const after = clone(nodes);
    after[i][side] = null;
    after[j][otherSide] = null;
    if (!canClose(after)) { flash('A shape needs at least 3 points, or 2 with a curve.'); return; }
    pushHistory();
    [[i, side], [j, otherSide]].forEach(([k, sd]) => {
      nodes[k][sd] = null;
      nodes[k].smooth = false;
    });
    state.handleSel = [];
    hover = null;
    render();
  }

  // the edges touching the selected points, each once: { id, i (segment start) }
  function edgesAtSelectedNodes() {
    const edges = [];
    state.nodeSel.forEach((k) => {
      const s = findShape(k.id);
      if (!s) return;
      const N = s.nodes.length;
      [(k.i - 1 + N) % N, k.i].forEach((start) => {
        if (!edges.some((x) => x.id === k.id && x.i === start)) edges.push({ id: k.id, i: start });
      });
    });
    return edges;
  }

  const edgeEnds = (x) => {
    const nodes = findShape(x.id).nodes;
    return [nodes[x.i], nodes[(x.i + 1) % nodes.length]];
  };
  const isStraight = (x) => { const [a, b] = edgeEnds(x); return !a.out && !b.in; };

  // Edit tool: give every straight edge that touches a selected point curve
  // handles a third of the way along it. The outline doesn't change until a
  // handle is dragged.
  function curveSelectedNodes() {
    const straight = edgesAtSelectedNodes().filter(isStraight);
    if (!straight.length) { flash('The selected points have no straight edges to curve.'); return; }
    pushHistory();
    straight.forEach((x) => {
      const [a, b] = edgeEnds(x);
      const third = sub(b.p, a.p).map((v) => round(v / 3));
      a.out = third;
      b.in = neg(third);
    });
    state.handleSel = [];
    hover = null;
    render();
    flash('Added curve handles to ' + plural(straight.length, 'edge') + '. Drag them to bend.');
  }

  // Edit tool, the inverse: remove the handles from every curved edge that
  // touches a selected point, so those edges become straight lines
  function straightenSelectedNodes() {
    const curved = edgesAtSelectedNodes().filter((x) => !isStraight(x));
    if (!curved.length) { flash('The selected points have no curved edges to straighten.'); return; }
    // a shape that would be left too small to close keeps its curves
    const after = {};
    curved.forEach((x) => {
      if (!after[x.id]) after[x.id] = clone(findShape(x.id).nodes);
      const nodes = after[x.id];
      nodes[x.i].out = null;
      nodes[(x.i + 1) % nodes.length].in = null;
    });
    if (Object.keys(after).some((id) => !canClose(after[id]))) {
      flash('A shape needs at least 3 points, or 2 with a curve.');
      return;
    }
    pushHistory();
    curved.forEach((x) => {
      const [a, b] = edgeEnds(x);
      a.out = null;
      b.in = null;
      a.smooth = b.smooth = false;
    });
    state.handleSel = [];
    hover = null;
    render();
    flash('Straightened ' + plural(curved.length, 'edge') + '.');
  }

  // Alt-click on an edge in the draw tool: give the edge's ends bezier handles
  // (a third of the way along it), so it can be bent by dragging them
  function curveSegment(shape, i) {
    const nodes = shape.nodes;
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    if (a.out && b.in) { flash('That edge is already a curve. Drag its handles to bend it.'); return; }
    pushHistory();
    const third = sub(b.p, a.p).map((v) => round(v / 3));
    if (!a.out) a.out = third;
    if (!b.in) b.in = neg(third);
    state.nodeSel = [];
    state.handleSel = [];
    hover = null;
    render();
    flash('Drag the new handles to bend the edge.');
  }

  // split the segment starting at node i at t, without changing the outline
  function insertNode(shape, i, t) {
    pushHistory();
    const nodes = shape.nodes;
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    const P = segment(a, b);
    let node;
    if (!a.out && !b.in) {
      node = newNode(bezierAt(P, t).map(round));
    } else {
      const s = splitBezier(P, t);
      const at = s.s.map(round);
      a.out = a.out ? sub(s.q0, a.p).map(round) : null;
      b.in = b.in ? sub(s.q2, b.p).map(round) : null;
      node = { p: at, in: sub(s.r0, at).map(round), out: sub(s.r1, at).map(round), smooth: true };
    }
    nodes.splice(i + 1, 0, node);
    state.nodeSel = [{ id: shape.id, i: i + 1 }];
    hover = null;
    render();
  }

  // corner -> smooth curve through its neighbours, smooth/curved -> corner
  function toggleSmooth(shape, i) {
    pushHistory();
    const nodes = shape.nodes, n = nodes[i];
    if (hasCurve(n)) {
      n.in = n.out = null;
      n.smooth = false;
    } else {
      const N = nodes.length;
      const prev = nodes[(i - 1 + N) % N].p, next = nodes[(i + 1) % N].p;
      const dir = sub(next, prev), l = len(dir) || 1;
      const unit = [dir[0] / l, dir[1] / l];
      const lin = dist(n.p, prev) / 3, lout = dist(n.p, next) / 3;
      n.in = [round(-unit[0] * lin), round(-unit[1] * lin)];
      n.out = [round(unit[0] * lout), round(unit[1] * lout)];
      n.smooth = true;
    }
    render();
  }

  // ---------------------------------------------------------------- actions: transform
  //
  // The transform tool draws a box around the selection with 8 resize squares
  // and an origin point (the pivot). Dragging a square resizes from the
  // opposite side, or from the origin with Cmd/Ctrl (or Alt); dragging just
  // outside a corner rotates around the origin. Transforms are baked into the
  // nodes, so the box is always upright around what is selected.

  const BOX_HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

  // the selection's bounding box, curves included: { x0, y0, x1, y1 }, or null
  function selectionBox() {
    const pts = [].concat(...selectedShapes().map((s) => outlinePoints(s.nodes, 16)));
    if (!pts.length) return null;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }

  // the point of box b at (hx, hy), each -1 (left/top), 0 (middle) or 1 (right/bottom)
  const boxPoint = (b, hx, hy) => [
    hx < 0 ? b.x0 : hx > 0 ? b.x1 : (b.x0 + b.x1) / 2,
    hy < 0 ? b.y0 : hy > 0 ? b.y1 : (b.y0 + b.y1) / 2
  ];

  const pivotPos = (b) => pivot || boxPoint(b, 0, 0);

  // which resize squares a box shows: no middle ones when it is too small for them
  const boxHandles = (b) => BOX_HANDLES.filter(([hx, hy]) =>
    (hx && hy) || (hx ? b.y1 - b.y0 : b.x1 - b.x0) >= 24);

  // the transform-tool part under raw: pivot, then resize squares, then rotate zones
  function xformAt(raw) {
    if (state.tool !== 'transform' || state.current) return null;
    const b = selectionBox();
    if (!b) return null;
    if (dist(raw, pivotPos(b)) <= HANDLE_RADIUS) return { type: 'pivot' };
    const handles = boxHandles(b).sort((u, v) => Math.abs(v[0] * v[1]) - Math.abs(u[0] * u[1])); // corners first
    const h = handles.find(([hx, hy]) => dist(raw, boxPoint(b, hx, hy)) <= HANDLE_RADIUS);
    if (h) return { type: 'scale', hx: h[0], hy: h[1] };
    if (inRect(raw, b)) return null;
    const c = BOX_HANDLES.find(([hx, hy]) => hx && hy && dist(raw, boxPoint(b, hx, hy)) <= ROTATE_RADIUS);
    if (c) return { type: 'rotate', hx: c[0], hy: c[1] };
    // just outside a flat side also rotates
    const dx = raw[0] < b.x0 ? b.x0 - raw[0] : raw[0] > b.x1 ? raw[0] - b.x1 : 0;
    const dy = raw[1] < b.y0 ? b.y0 - raw[1] : raw[1] > b.y1 ? raw[1] - b.y1 : 0;
    if (!dx && dy && dy <= ROTATE_RADIUS) return { type: 'rotate', hx: 0, hy: raw[1] < b.y0 ? -1 : 1 };
    if (!dy && dx && dx <= ROTATE_RADIUS) return { type: 'rotate', hx: raw[0] < b.x0 ? -1 : 1, hy: 0 };
    return null;
  }

  // where the origin goes for a press at p: onto a box corner, edge middle or
  // the center when close to one, else the grid
  function pivotTarget(p, b) {
    const pts = BOX_HANDLES.concat([[0, 0]]).map(([hx, hy]) => boxPoint(b, hx, hy));
    const near = pts.find((q) => dist(q, p.raw) <= HANDLE_RADIUS);
    return near ? near.slice() : p.pos.slice();
  }

  // apply the linear map m = [a, b, c, d] around center c0 to shapes'
  // original nodes: p -> c0 + m(p - c0); handles (relative) -> m(handle)
  function applyLinear(orig, m, c0) {
    const L = (v) => [round(m[0] * v[0] + m[1] * v[1]), round(m[2] * v[0] + m[3] * v[1])];
    Object.keys(orig).forEach((id) => {
      const s = findShape(Number(id));
      if (!s) return;
      s.nodes = orig[id].map((n) => Object.assign({}, n, {
        p: add(c0, L(sub(n.p, c0))).map(round),
        in: n.in && L(n.in),
        out: n.out && L(n.out)
      }));
    });
    return (q) => add(c0, L(sub(q, c0))); // the map, for drawing the box while dragging
  }

  // Shift+H / Shift+V: mirror the selection around the origin point
  function flipSelection(horizontal) {
    const b = selectionBox();
    if (!b || state.current) return;
    pushHistory();
    const orig = {};
    selectedShapes().forEach((s) => { orig[s.id] = clone(s.nodes); });
    applyLinear(orig, horizontal ? [-1, 0, 0, 1] : [1, 0, 0, -1], pivotPos(b));
    render();
    flash('Flipped ' + (horizontal ? 'horizontally' : 'vertically') + '.');
  }

  // ---------------------------------------------------------------- actions: clipboard

  function copySelection(cut) {
    const shapes = selectedShapes();
    if (!shapes.length) return false;
    // after a cut the first paste goes back in place, after a copy it is offset
    clipboard = { shapes: clone(shapes), pastes: cut ? -1 : 0 };
    // also put the SVG on the system clipboard, for pasting into other apps
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(svgMarkup(shapes)).catch(() => {});
    }
    if (cut) deleteShapes(shapes.map((s) => s.id), 'Cut');
    else flash('Copied ' + (shapes.length === 1 ? shapes[0].name : shapes.length + ' shapes') + '.');
    renderButtons();
    return true;
  }

  function paste() {
    if (!clipboard || state.current) return;
    pushHistory();
    clipboard.pastes++;
    const off = PASTE_OFFSET * clipboard.pastes;
    const ids = clipboard.shapes.map((s) => {
      const id = state.nextId++;
      state.shapes.push({ id, name: 'Shape ' + id, nodes: translateNodes(clone(s.nodes), off, off), style: copyStyle(s.style) });
      return id;
    });
    if (state.tool === 'draw') state.tool = 'move';
    state.selection = ids;
    pivot = null;
    state.nodeSel = [];
    syncStyleControls();
    render();
    flash('Pasted ' + plural(ids.length, 'shape') + '.');
  }

  // ---------------------------------------------------------------- actions: undo, redo and export

  function undo() { restoreHistory(history, redoStack); }
  function redo() { restoreHistory(redoStack, history); }

  function restoreHistory(from, to) {
    if (!from.length || drag) return;
    to.push(snapshot());
    Object.assign(state, JSON.parse(from.pop()));
    state.handleSel = [];
    hover = null;
    clearTimeout(flashTimer);
    flashTimer = null;
    syncStyleControls();
    render();
  }

  function svgMarkup(shapes) {
    const r = canvasEl.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    const paths = shapes.map((s) =>
      `  <path id="${s.name.replace(/\s+/g, '-').toLowerCase()}"` +
      ` d="${pathD(s.nodes, true)}"` +
      ` fill="${s.style.fill}" fill-opacity="${s.style.fillOpacity}"` +
      ` stroke="${s.style.stroke}" stroke-opacity="${s.style.strokeOpacity}"` +
      ` stroke-width="${s.style.strokeWidth}" stroke-linejoin="round"/>`
    ).join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${paths}\n</svg>\n`;
  }

  function exportSvg() {
    if (!state.shapes.length) return;
    const url = URL.createObjectURL(new Blob([svgMarkup(state.shapes)], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = options.filename || 'drawing.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------------------------------------------------------- style panel

  function styleTarget() {
    const sel = selectedShapes();
    if (sel.length) return sel[sel.length - 1].style;
    if (state.current) return state.current.style;
    return state.style;
  }

  function updateOutputs() {
    root.querySelectorAll('output').forEach((o) => {
      const input = $(o.dataset.for);
      o.textContent = o.dataset.for === 'stroke-width' ? input.value + 'px' : Math.round(input.value * 100) + '%';
    });
  }

  function syncStyleControls() {
    const s = styleTarget();
    Object.keys(controls).forEach((k) => { controls[k].value = s[k]; });
    const sel = selectedShapes();
    $('style-target').textContent = sel.length === 1 ? 'Editing ' + sel[0].name
      : sel.length > 1 ? 'Editing ' + sel.length + ' shapes'
      : state.current ? 'Editing the shape being drawn'
      : 'Used for new shapes';
    updateOutputs();
  }

  let styleEditing = false;
  Object.keys(controls).forEach((k) => {
    const input = controls[k];
    input.addEventListener('input', () => {
      const sel = selectedShapes();
      if (!styleEditing && (sel.length || state.current)) { pushHistory(); styleEditing = true; }
      const v = input.type === 'color' ? input.value : parseFloat(input.value);
      state.style[k] = v; // last used style becomes the default for new shapes
      sel.forEach((s) => { s.style[k] = v; });
      if (state.current) state.current.style[k] = v;
      updateOutputs();
      render();
    });
    input.addEventListener('change', () => { styleEditing = false; });
  });

  // ---------------------------------------------------------------- rendering

  function strokeOf(s) {
    return { color: s.stroke, opacity: s.strokeOpacity, width: s.strokeWidth, linejoin: 'round', linecap: 'round' };
  }

  function renderShapes() {
    shapesLayer.clear();
    state.shapes.forEach((s) => {
      shapesLayer.path(pathD(s.nodes, true))
        .fill({ color: s.style.fill, opacity: s.style.fillOpacity })
        .stroke(strokeOf(s.style))
        .attr('data-id', s.id)
        .addClass('shape');
    });
  }

  const isHovered = (id, i, kind, side) =>
    !!hover && hover.id === id && hover.i === i && hover.kind === kind && (kind === 'node' || hover.side === side);

  function renderHandles(nodes, id) {
    nodes.forEach((n, i) => {
      ['in', 'out'].forEach((side) => {
        if (!n[side]) return;
        const h = handlePos(n, side);
        overlayLayer.line(n.p[0], n.p[1], h[0], h[1]).stroke({ color: '#2d6cdf', width: 1 });
        const hot = isHovered(id, i, 'handle', side) ||
          (drag && drag.type === 'handle' && drag.id === id && drag.index === i && drag.side === side);
        const picked = id !== null && isHandleSel(id, i, side);
        overlayLayer.circle(hot || picked ? 10 : 8).center(h[0], h[1])
          .fill(hot || picked ? '#2d6cdf' : '#fff').stroke({ color: picked ? '#0b3a8f' : '#2d6cdf', width: 1.5 });
      });
    });
  }

  function renderTransformBox() {
    const xforming = drag && (drag.type === 'scale' || drag.type === 'rotate') && drag.map;
    const b = xforming ? drag.box : selectionBox();
    if (!b) return;
    const blue = '#2d6cdf';
    // while resizing or rotating, the starting box follows the transform
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([hx, hy]) => {
      const q = boxPoint(b, hx, hy);
      return xforming ? drag.map(q) : q;
    });
    overlayLayer.path('M' + corners.map(fmt).join('L') + 'Z').fill('none').stroke({ color: blue, width: 1 });
    if (!xforming) {
      boxHandles(b).forEach(([hx, hy]) => {
        const q = boxPoint(b, hx, hy);
        const hot = xfHover && xfHover.type === 'scale' && xfHover.hx === hx && xfHover.hy === hy;
        overlayLayer.rect(hot ? 10 : 8, hot ? 10 : 8).center(q[0], q[1])
          .fill(hot ? blue : '#fff').stroke({ color: blue, width: 1.5 });
      });
    }
    // the origin point: a ring with a cross through it
    const o = xforming ? drag.pivot0 : pivotPos(b);
    const fromOrigin = xforming && drag.type === 'scale' ? drag.fromOrigin : true;
    const hotO = (xfHover && xfHover.type === 'pivot') || (drag && drag.type === 'pivot');
    if (fromOrigin) {
      overlayLayer.line(o[0] - 10, o[1], o[0] + 10, o[1]).stroke({ color: blue, width: 1 });
      overlayLayer.line(o[0], o[1] - 10, o[0], o[1] + 10).stroke({ color: blue, width: 1 });
      overlayLayer.circle(hotO ? 12 : 10).center(o[0], o[1])
        .fill({ color: '#fff', opacity: 0.6 }).stroke({ color: blue, width: 1.5 });
    }
  }

  function renderOverlay() {
    overlayLayer.clear();

    const origin = lockOrigin();
    if (origin) {
      const target = drag ? drag.target : drawPos(pointer);
      const w = canvasEl.clientWidth, h = canvasEl.clientHeight;
      const guide = target[1] === origin[1]
        ? overlayLayer.line(0, origin[1], w, origin[1])
        : overlayLayer.line(origin[0], 0, origin[0], h);
      guide.stroke({ color: '#2d6cdf', width: 1, dasharray: '6 4' });
    }

    selectedShapes().forEach((s) => {
      overlayLayer.path(pathD(s.nodes, true)).fill('none').stroke({ color: '#000', width: 1, dasharray: '4 3' });
      if (state.tool === 'transform') return;
      renderHandles(s.nodes, s.id);
      if (state.tool === 'move') return;
      s.nodes.forEach((n, i) => {
        const picked = isNodeSel(s.id, i);
        const size = isHovered(s.id, i, 'node') ? 12 : 9;
        const marker = n.smooth ? overlayLayer.circle(size) : overlayLayer.rect(size, size);
        marker.center(n.p[0], n.p[1])
          .fill(picked ? '#2d6cdf' : '#fff')
          .stroke({ color: picked ? '#0b3a8f' : '#000', width: 1 });
      });
    });

    if (state.tool === 'transform' && !state.current) renderTransformBox();

    if (drag && drag.type === 'marquee' && drag.moved) {
      const r = rectOf(drag.startRaw, pointer.raw);
      overlayLayer.rect(r.x1 - r.x0, r.y1 - r.y0).move(r.x0, r.y0)
        .fill({ color: '#2d6cdf', opacity: 0.08 }).stroke({ color: '#2d6cdf', width: 1, dasharray: '4 3' });
    }

    const c = state.current;
    if (c) {
      const closing = drag ? !!drag.closing : !!pointer && nearFirstNode(pointer);
      let nodes = c.nodes;
      if (pointer && !drag && !closing) nodes = nodes.concat([newNode(drawPos(pointer))]);
      const closedD = pathD(nodes, true);
      if (nodes.length >= 2) {
        overlayLayer.path(closedD).fill({ color: c.style.fill, opacity: c.style.fillOpacity }).stroke('none');
      }
      overlayLayer.path(closing ? closedD : pathD(nodes, false)).fill('none').stroke(strokeOf(c.style));
      renderHandles(c.nodes, null);
      c.nodes.forEach((n, i) => {
        if (i === 0 && canClose(c.nodes)) {
          overlayLayer.circle(closing ? 16 : 12).center(n.p[0], n.p[1])
            .fill(closing ? '#2ecc71' : '#fff').stroke({ color: '#000', width: 1 });
        } else {
          overlayLayer.circle(6).center(n.p[0], n.p[1]).fill('#fff').stroke({ color: '#000', width: 1 });
        }
      });
    } else if (pointer && state.tool === 'draw' && !drag && !hover && drawEdgeAt(pointer.raw)) {
      // where a click would add a point to the selected shape
      const e = drawEdgeAt(pointer.raw), s = findShape(e.id);
      const at = bezierAt(segment(s.nodes[e.i], s.nodes[(e.i + 1) % s.nodes.length]), e.t);
      overlayLayer.circle(9).center(at[0], at[1]).fill('#2ecc71').stroke({ color: '#000', width: 1 });
    } else if (pointer && state.tool === 'draw' && !hover) {
      overlayLayer.rect(6, 6).center(pointer.pos[0], pointer.pos[1]).rotate(45)
        .fill({ color: '#fff', opacity: 0.5 }).stroke({ color: '#000', width: 1 });
    }
  }

  function renderList() {
    const list = $('polylist');
    list.innerHTML = '';
    $('empty').hidden = state.shapes.length > 0;
    state.shapes.slice().reverse().forEach((s) => { // front-most first
      const li = document.createElement('li');
      if (isSelected(s.id)) li.className = 'selected';

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = s.style.fill;
      swatch.style.borderColor = s.style.stroke;

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = s.name;

      const count = document.createElement('span');
      count.className = 'muted';
      count.textContent = s.nodes.length + ' pts';

      const remove = document.createElement('button');
      remove.className = 'remove';
      remove.title = 'Delete ' + s.name;
      remove.textContent = '×';
      remove.addEventListener('click', (e) => { e.stopPropagation(); deleteShapes([s.id]); });

      li.append(swatch, name, count, remove);
      li.addEventListener('click', (e) => {
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleShape(s.id);
        else setSelection(isSelected(s.id) && state.selection.length === 1 ? [] : [s.id]);
      });
      list.appendChild(li);
    });
  }

  function renderDetails() {
    const sel = selectedShapes();
    $('details').hidden = !sel.length;
    if (!sel.length) return;
    if (sel.length > 1) {
      $('details-title').textContent = sel.length + ' shapes selected';
      $('details-points').innerHTML = '';
      return;
    }
    const s = sel[0];
    $('details-title').textContent = s.name + ' points';
    $('details-points').innerHTML = s.nodes.map((n, i) =>
      `<li${isNodeSel(s.id, i) ? ' class="picked"' : ''}>x ${round(n.p[0])}, y ${round(n.p[1])}` +
      `${n.smooth ? ' · smooth' : hasCurve(n) ? ' · curve' : ''}</li>`
    ).join('');
  }

  function toolHint() {
    const c = state.current;
    if (drag && drag.type === 'marquee') return 'Release to select. Hold Shift when you start to add to the selection.';
    if (drag && drag.type === 'handle') return drag.alt
      ? 'Moving only this half of the curve.'
      : 'Shift snaps the angle to 45°. Hold Alt to move only this half of the curve.';
    if (drag && drag.type === 'scale') return 'Shift keeps the proportions. Hold ⌘/Ctrl (or Alt) to resize from the origin point. Esc cancels.';
    if (drag && drag.type === 'rotate') return 'Rotating around the origin point. Shift snaps to 15°. Esc cancels.';
    if (drag && drag.type === 'pivot') return 'Drop the origin point. It snaps to the box corners, edge middles and center.';
    if (state.handleSel.length === 1 && !state.nodeSel.length && !c) return 'Handle selected. Drag it to bend the edge, Shift-click more points or handles, Delete makes the edge straight again.';
    if (state.handleSel.length && !c) {
      const what = [state.nodeSel.length && plural(state.nodeSel.length, 'point'), plural(state.handleSel.length, 'handle')].filter(Boolean).join(' and ');
      return what + ' selected. Drag to move them, arrows nudge, Shift-click adds or removes. Delete removes points and straightens the handles\' edges.';
    }
    switch (state.tool) {
      case 'move':
        return state.selection.length
          ? 'Drag to move (Shift locks horizontal/vertical), arrows nudge. Shift-click adds or removes. ⌘C / ⌘X / ⌘V copy, cut, paste.'
          : 'Click a shape to select it, Shift-click for more, or drag on empty space to select an area.';
      case 'transform':
        return state.selection.length
          ? 'Drag a square to resize, just outside the box to rotate, the ⊕ to move the origin (Alt-click places it, double-click recenters). Shift+H / Shift+V flips.'
          : 'Click a shape to resize or rotate it, Shift-click for more, or drag on empty space to select an area.';
      case 'edit':
        if (state.nodeSel.length) return plural(state.nodeSel.length, 'point') +
          ' selected. Drag to move (Shift locks), arrows nudge, Delete removes. Shift-click adds or removes points and handles. Curve / Straighten points adds or removes their edges\' curve handles.';
        return state.selection.length
          ? 'Click a point, Shift-click or drag an area for more. Double-click a point: corner ↔ smooth; an edge: add a point. Alt-click an edge to curve it.'
          : 'Click a shape to edit it, or drag an area to select points.';
      default:
        if (drag && drag.type === 'pen') return drag.alt
          ? 'Moving only the outgoing half of the curve.'
          : 'Drag to shape the curve. Shift snaps the angle to 45°. Hold Alt to move only the outgoing half.';
        if (!c && state.selection.length) return 'Click an edge of the selected shape to add a point, Alt-click it to make it a curve. Drag handles to bend. Click elsewhere to start a new shape.';
        if (!c) return 'Click to place a corner, or click and drag to place a curve.';
        if (!canClose(c.nodes)) return `Click for a corner, drag for a curve (${c.nodes.length} so far). Shift locks horizontal/vertical. Backspace removes the last point, Esc cancels.`;
        return 'Click the first point, press Enter or double-click to finish. Click and drag for curves, Shift locks horizontal/vertical.';
    }
  }

  function renderStatus() {
    if (!flashTimer) {
      $('hint').classList.remove('flash');
      $('hint').textContent = toolHint();
    }
    if (drag && drag.moved && drag.readout) { $('coords').textContent = drag.readout; return; }
    let pos = pointer && pointer.pos;
    if (drag && drag.moved && drag.target) pos = drag.target;
    else if (pointer && state.tool === 'draw') pos = drawPos(pointer);
    $('coords').textContent = pos ? `x ${round(pos[0])}  y ${round(pos[1])}` + (lockOrigin() ? '  (locked)' : '') : '';
  }

  function renderButtons() {
    const c = state.current;
    $('btn-finish').disabled = !c || !canClose(c.nodes);
    $('btn-cancel').disabled = !c;
    $('btn-undo').disabled = !history.length;
    $('btn-redo').disabled = !redoStack.length;
    $('btn-delete').disabled = !state.selection.length && !state.nodeSel.length && !state.handleSel.length;
    $('btn-copy').disabled = !state.selection.length;
    $('btn-paste').disabled = !clipboard || !!c;
    // in the edit tool with points selected, offer whichever of curve / straighten applies (both if mixed)
    const edges = state.tool === 'edit' ? edgesAtSelectedNodes() : [];
    const anyStraight = edges.some(isStraight), anyCurved = edges.some((x) => !isStraight(x));
    $('btn-curve').hidden = edges.length > 0 && !anyStraight;
    $('btn-curve').disabled = !anyStraight;
    $('btn-straighten').hidden = !anyCurved;
    $('btn-clear').disabled = !state.shapes.length && !c;
    $('btn-export').disabled = !state.shapes.length;
    root.querySelectorAll('[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === state.tool);
      b.setAttribute('aria-pressed', b.dataset.tool === state.tool);
    });
    canvasEl.className = 'wd-canvas ' + (snapOn() ? 'grid ' : '') + 'tool-' + state.tool +
      (hover ? ' on-handle' : '') + (drag && drag.moved && drag.type !== 'marquee' ? ' dragging' : '') + xformCursor();
  }

  // cursor class for the transform part being dragged or hovered
  function xformCursor() {
    const t = drag && ['scale', 'rotate', 'pivot'].includes(drag.type) ? drag : xfHover;
    if (!t) return '';
    if (t.type === 'pivot') return ' xf-move';
    if (t.type === 'rotate') return ' xf-rotate-' + (t.hy < 0 ? 'n' : t.hy > 0 ? 's' : '') + (t.hx < 0 ? 'w' : t.hx > 0 ? 'e' : '');
    if (t.hx && t.hy) return t.hx === t.hy ? ' xf-nwse' : ' xf-nesw';
    return t.hx ? ' xf-ew' : ' xf-ns';
  }

  let lastShapesJson = JSON.stringify(state.shapes);
  function notifyChange() {
    if (!options.onChange) return;
    const json = JSON.stringify(state.shapes);
    if (json === lastShapesJson) return;
    lastShapesJson = json;
    options.onChange(JSON.parse(json));
  }

  function render() {
    notifyChange();
    renderShapes();
    renderOverlay();
    renderList();
    renderDetails();
    renderStatus();
    renderButtons();
  }

  // ---------------------------------------------------------------- pointer: pressing

  // Draw tool: a press places a node; dragging before release pulls out its handles.
  function penDown(p, e) {
    const c = state.current;
    const base = { type: 'pen', startRaw: p.raw, moved: false, alt: e.altKey };

    if (!c && state.selection.length && penEditDown(p, e)) return;

    if (!c) {
      pushHistory();
      state.selection = [];
      state.nodeSel = [];
      state.current = { nodes: [newNode(p.pos)], style: copyStyle(state.style) };
      drag = Object.assign(base, { index: 0, origin: p.pos, target: p.pos, historyDone: true });
      syncStyleControls();
      render();
      return;
    }
    if (nearFirstNode(p)) {
      // closes on release; dragging first shapes the closing curve
      const first = c.nodes[0];
      drag = Object.assign(base, { index: 0, closing: true, origin: first.p, target: first.p, historyDone: false });
      render();
      return;
    }
    const pos = drawPos(p);
    if (dist(lastNode().p, pos) < 3) {
      // pressing on the last node again: dragging pulls out just its outgoing handle
      drag = Object.assign(base, { index: c.nodes.length - 1, outOnly: true, origin: lastNode().p, target: pos, historyDone: false });
      return;
    }
    pushHistory();
    c.nodes.push(newNode(pos));
    drag = Object.assign(base, { index: c.nodes.length - 1, origin: pos, target: pos, historyDone: true });
    render();
  }

  // the edge of a selected shape near raw, ignoring the parts right next to its
  // points (a press there grabs the point instead)
  function drawEdgeAt(raw) {
    if (state.current || !state.selection.length || grabAt(raw)) return null;
    return edgeAt(raw);
  }

  // start dragging the selected points of the shapes, from the node at `at`
  function startNodesDrag(p, at, historyDone) {
    const orig = {};
    state.nodeSel.concat(state.handleSel).forEach((k) => { if (!orig[k.id]) orig[k.id] = clone(findShape(k.id).nodes); });
    drag = { type: 'nodes', startRaw: p.raw, moved: false, origin: at.slice(), target: at.slice(), orig, historyDone };
  }

  // Draw tool with a shape selected: a press on one of its points drags it,
  // on an edge adds a point there (Alt: makes the edge a curve instead).
  // Returns true if it handled the press.
  function penEditDown(p, e) {
    const grab = grabAt(p.raw);
    if (grab && grab.kind === 'node') {
      if (pickNode(grab.id, grab.i, e.shiftKey)) startNodesDrag(p, findShape(grab.id).nodes[grab.i].p, false);
      render();
      return true;
    }
    const edge = drawEdgeAt(p.raw);
    if (!edge) return false;
    const shape = findShape(edge.id);
    if (e.altKey) { curveSegment(shape, edge.i); return true; }
    insertNode(shape, edge.i, edge.t);
    state.handleSel = [];
    // keep the mouse down to drag the new point straight away
    startNodesDrag(p, shape.nodes[edge.i + 1].p, true);
    return true;
  }

  // any tool: press on a handle of a selected shape selects it (Shift: adds
  // or removes it) and starts dragging. A lone handle is dragged on its own,
  // with angle snapping and mirroring; with other points or handles selected
  // they all move together.
  function startHandleDrag(grab, p, e) {
    const n = findShape(grab.id).nodes[grab.i];
    if (!pickHandle(grab.id, grab.i, grab.side, e.shiftKey && !e.altKey)) { render(); return; }
    if (state.handleSel.length > 1 || state.nodeSel.length) {
      startNodesDrag(p, handlePos(n, grab.side), false);
      render();
      return;
    }
    drag = {
      type: 'handle', id: grab.id, index: grab.i, side: grab.side, alt: e.altKey,
      startRaw: p.raw, moved: false, origin: handlePos(n, grab.side)
    };
    drag.target = drag.origin;
    render();
  }

  // Transform tool: press on the origin, a resize square or a rotate zone, or
  // Alt-click to place the origin. Returns true if it handled the press.
  function transformDown(p, e) {
    const b = selectionBox();
    if (!b) return false;
    const hit = xformAt(p.raw);
    if (!hit) {
      if (!e.altKey) return false;
      pivot = pivotTarget(p, b);
      render();
      return true;
    }
    const orig = {};
    selectedShapes().forEach((s) => { orig[s.id] = clone(s.nodes); });
    const o = pivotPos(b);
    drag = Object.assign({ startRaw: p.raw, moved: false, box: b, pivot0: o.slice(), pivotBefore: pivot && pivot.slice(), orig }, hit);
    if (hit.type === 'pivot') drag.historyDone = true; // the origin isn't part of the drawing
    if (hit.type === 'rotate') drag.a0 = Math.atan2(p.raw[1] - o[1], p.raw[0] - o[0]);
    render();
    return true;
  }

  // Esc during a drag: put everything back as it was when the drag started
  function cancelDrag() {
    const d = drag;
    drag = null;
    if (d.orig) {
      Object.keys(d.orig).forEach((id) => {
        const s = findShape(Number(id));
        if (s) s.nodes = clone(d.orig[id]);
      });
    }
    if ('pivotBefore' in d) pivot = d.pivotBefore;
    render();
  }

  // Edit tool: press on a point or handle. Returns true if it handled the press.
  function editDown(p, e) {
    let grab = grabAt(p.raw);
    if (!grab) {
      // a point on a shape that isn't selected yet: select the shape along with the point
      const hit = nodeOnAnyShape(p.raw);
      if (!hit) return false;
      state.selection = e.shiftKey ? state.selection.concat(hit.id) : [hit.id];
      if (!e.shiftKey) state.nodeSel = [];
      syncStyleControls();
      grab = hit;
    }
    const shape = findShape(grab.id);
    const n = shape.nodes[grab.i];

    if (grab.kind === 'handle') { startHandleDrag(grab, p, e); return true; }

    if (e.altKey) { removeNode(shape, grab.i); return true; }
    // Shift-click toggles the point; a deselected point is not dragged
    const keep = pickNode(grab.id, grab.i, e.shiftKey);
    render();
    if (!keep) return true;
    // drag every selected point and handle by the same amount as the grabbed one
    startNodesDrag(p, n.p, false);
    return true;
  }

  canvasEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const p = readPointer(e);
    pointer = p;
    e.preventDefault(); // also stops focus moving, so move it to the drafter by hand
    root.focus({ preventScroll: true });

    // a handle of a selected shape can be grabbed with any tool
    if (state.tool === 'transform' && !state.current && transformDown(p, e)) return;

    const handle = !state.current && state.tool !== 'transform' && handleAt(p.raw);
    if (handle) { startHandleDrag(handle, p, e); return; }
    const g = grabAt(p.raw);
    const onSelectedNode = g && g.kind === 'node' && isNodeSel(g.id, g.i);
    if (state.handleSel.length && !e.shiftKey && !onSelectedNode) {
      state.handleSel = [];
      renderOverlay(); renderStatus(); renderButtons();
    }

    if (state.tool === 'draw') { penDown(p, e); return; }

    if (state.tool === 'edit') {
      if (editDown(p, e)) return;
      const edge = edgeAt(p.raw);
      if (edge && e.altKey) { curveSegment(findShape(edge.id), edge.i); return; }
      // anywhere else, even on a shape or an edge, dragging selects points with
      // a box. A click without dragging acts on release: on a shape it selects
      // the shape, on an edge it changes nothing (double-click adds a point).
      drag = { type: 'marquee', startRaw: p.raw, moved: false, additive: e.shiftKey, click: edge ? 'keep' : shapeIdAt(e) };
      return;
    }

    const id = shapeIdAt(e);
    if (id === null) {
      // empty space: drag a selection box; a plain click clears the selection
      drag = { type: 'marquee', startRaw: p.raw, moved: false, additive: e.shiftKey };
      return;
    }

    if (e.shiftKey) {
      toggleShape(id);
      if (!isSelected(id)) return;
    } else if (!isSelected(id)) {
      setSelection([id], []);
    }
    // move and transform tools: drag every selected shape (a placed origin point comes along)
    const orig = {};
    selectedShapes().forEach((s) => { orig[s.id] = clone(s.nodes); });
    drag = { type: 'shapes', startRaw: p.raw, moved: false, origin: p.pos, target: p.pos, orig, pivotBefore: pivot && pivot.slice() };
  });

  // ---------------------------------------------------------------- pointer: dragging

  function applyDrag(p) {
    pointer = p;
    // Alt breaks the mirrored handles; once broken it stays broken for this drag
    if (p.alt) drag.alt = true;
    if (!drag.moved) {
      if (dist(p.raw, drag.startRaw) < DRAG_THRESHOLD) return;
      drag.moved = true;
      if (!drag.historyDone && drag.type !== 'marquee') {
        // A cancelled drag must leave both history stacks intact.
        if (drag.orig) drag.before = snapshot();
        else pushHistory();
      }
    }

    if (drag.type === 'marquee') {
      renderOverlay();
      renderStatus();
      return;
    }

    if (drag.type === 'pen') {
      const n = state.current.nodes[drag.index];
      let v = sub(p.pos, n.p);
      if (p.shift) v = lockAngle(v);
      drag.target = add(n.p, v);
      const none = len(v) < 1;
      if (drag.closing) {
        // closing curve: drag direction is the direction of travel through the first node
        n.in = none ? null : neg(v);
        if (!drag.alt && n.out && n.in) n.out = lockLength(n.out, n.in);
        if (drag.alt) n.smooth = false;
        else n.smooth = !!n.out && !none;
      } else if (drag.outOnly) {
        n.out = none ? null : v;
        n.smooth = false;
      } else {
        // with Alt the incoming half stays where it is and only the outgoing half follows
        n.out = none ? null : v;
        if (!drag.alt) n.in = none ? null : neg(v);
        n.smooth = !drag.alt && !none;
      }
      renderOverlay();
      renderStatus();
      renderButtons();
      return;
    }

    if (drag.type === 'pivot') {
      pivot = pivotTarget(p, drag.box);
      renderOverlay();
      renderStatus();
      return;
    }

    if (drag.type === 'scale' || drag.type === 'rotate') {
      applyTransformDrag(p);
      renderShapes();
      renderOverlay();
      renderDetails();
      renderStatus();
      renderButtons();
      return;
    }

    if (drag.type === 'handle') {
      const shape = findShape(drag.id);
      const n = shape.nodes[drag.index];
      let v = sub(p.pos, n.p);
      if (p.shift) v = lockAngle(v);
      drag.target = add(n.p, v);
      n[drag.side] = v;
      if (drag.alt) n.smooth = false;
      const other = drag.side === 'in' ? 'out' : 'in';
      if (n.smooth && n[other] && len(v) > 0) n[other] = lockLength(n[other], v);
    } else {
      // 'shapes' or 'nodes': Shift locks the drag to the row or column of where it started
      drag.target = p.shift ? lockAxis(drag.origin, p.pos) : p.pos;
      const dx = drag.target[0] - drag.origin[0], dy = drag.target[1] - drag.origin[1];
      if (drag.type === 'shapes') {
        Object.keys(drag.orig).forEach((id) => {
          const s = findShape(Number(id));
          if (s) s.nodes = translateNodes(drag.orig[id], dx, dy);
        });
        if (drag.pivotBefore) pivot = [drag.pivotBefore[0] + dx, drag.pivotBefore[1] + dy];
      } else {
        state.nodeSel.forEach((k) => {
          const s = findShape(k.id), o = drag.orig[k.id][k.i];
          s.nodes[k.i].p = [o.p[0] + dx, o.p[1] + dy];
        });
        // selected handles move by the same amount (unless their point already
        // carried them); on a smooth point an unselected opposite handle mirrors
        state.handleSel.forEach((h) => {
          if (isNodeSel(h.id, h.i)) return;
          const n = findShape(h.id).nodes[h.i], o = drag.orig[h.id][h.i];
          const v = sub(add(add(o.p, o[h.side]), [dx, dy]), n.p).map(round);
          n[h.side] = v;
          const other = otherSide(h.side);
          if (n.smooth && o[other] && len(v) > 0) {
            if (isHandleSel(h.id, h.i, other)) n.smooth = false;
            else n[other] = lockLength(o[other], v);
          }
        });
      }
    }
    renderShapes();
    renderOverlay();
    renderDetails();
    renderStatus();
    renderButtons();
  }

  // resize or rotate the selection from where the drag started
  function applyTransformDrag(p) {
    const b = drag.box;
    if (drag.type === 'rotate') {
      const c = drag.pivot0;
      let a = Math.atan2(p.raw[1] - c[1], p.raw[0] - c[0]) - drag.a0;
      if (p.shift) a = Math.round(a / ROTATE_SNAP) * ROTATE_SNAP;
      const cos = Math.cos(a), sin = Math.sin(a);
      drag.map = applyLinear(drag.orig, [cos, -sin, sin, cos], c);
      let deg = Math.round(a * 180 / Math.PI * 10) / 10;
      deg = ((deg + 540) % 360) - 180;
      drag.readout = 'rotate ' + deg + '°';
      return;
    }
    const { hx, hy } = drag;
    // Cmd/Ctrl (or Alt) resizes around the origin point, else around the opposite side
    drag.fromOrigin = p.mod || p.alt;
    const h0 = boxPoint(b, hx, hy);
    const anchor = drag.fromOrigin ? drag.pivot0 : boxPoint(b, -hx, -hy);
    const factor = (k) => {
      const span = h0[k] - anchor[k];
      return Math.abs(span) < 0.5 ? 1 : (p.pos[k] - anchor[k]) / span;
    };
    let sx = hx ? factor(0) : 1, sy = hy ? factor(1) : 1;
    if (p.shift) {
      // keep proportions: a corner follows the axis that grew most, an edge scales both
      if (hx && hy) {
        const k = Math.max(Math.abs(sx), Math.abs(sy));
        sx = (sx < 0 ? -1 : 1) * k;
        sy = (sy < 0 ? -1 : 1) * k;
      } else if (hx) sy = Math.abs(sx);
      else sx = Math.abs(sy);
    }
    drag.target = p.pos;
    drag.map = applyLinear(drag.orig, [sx, 0, 0, sy], anchor);
    const w = (b.x1 - b.x0) * Math.abs(sx), h = (b.y1 - b.y0) * Math.abs(sy);
    drag.readout = `w ${round(w)}  h ${round(h)}  (${Math.round(sx * 100)}% × ${Math.round(sy * 100)}%)`;
  }

  function onWindowMove(e) {
    if (drag) applyDrag(readPointer(e));
  }

  function onWindowUp() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.before) pushHistory(d.before);
    if (d.type === 'pen' && d.closing) {
      finish({ noHistory: d.moved });
      return;
    }
    if (d.type === 'handle' && d.alt && !d.moved) {
      removeHandle(findShape(d.id), d.index, d.side);
      return;
    }
    if (d.type === 'marquee') {
      if (d.moved) selectInRect(rectOf(d.startRaw, pointer.raw), d.additive);
      else if (d.click === 'keep') render();
      else if (d.click != null) clickShapeInEdit(d.click, d.additive);
      else if (!d.additive) setSelection([], []);
      else render();
      return;
    }
    render();
  }

  // Edit tool, a click on a shape's fill: select it (Shift: add or remove it)
  // and drop the point selection
  function clickShapeInEdit(id, shift) {
    if (shift) { toggleShape(id); return; }
    state.nodeSel = [];
    state.handleSel = [];
    if (!isSelected(id)) setSelection([id], []);
    else render();
  }

  // pressing or releasing Shift, Alt or Cmd/Ctrl updates the drag or the
  // Shift lock without moving the mouse
  function setModifiers(e) {
    if (!pointer) return;
    const shift = e.shiftKey, alt = e.altKey, mod = e.metaKey || e.ctrlKey;
    if (pointer.shift === shift && pointer.alt === alt && pointer.mod === mod) return;
    Object.assign(pointer, { shift, alt, mod });
    if (drag && drag.moved) {
      applyDrag(pointer);
    } else {
      renderOverlay();
      renderStatus();
    }
  }
  const MODIFIER_KEYS = ['Shift', 'Alt', 'Meta', 'Control'];
  root.addEventListener('keyup', (e) => { if (MODIFIER_KEYS.includes(e.key)) setModifiers(e); });
  const onWindowBlur = () => setModifiers({ shiftKey: false, altKey: false, metaKey: false, ctrlKey: false });

  // ---------------------------------------------------------------- pointer: hovering

  canvasEl.addEventListener('mousemove', (e) => {
    if (drag) return; // the window handler takes care of it
    pointer = readPointer(e);
    hover = state.tool === 'edit' ? grabAt(pointer.raw) || nodeOnAnyShape(pointer.raw)
      : state.tool === 'draw' && !state.current ? grabAt(pointer.raw)
      : state.tool === 'transform' ? null
      : handleAt(pointer.raw);
    xfHover = xformAt(pointer.raw);
    renderOverlay();
    renderStatus();
    renderButtons();
  });

  canvasEl.addEventListener('mouseleave', () => {
    if (drag) return;
    pointer = null;
    hover = null;
    xfHover = null;
    renderOverlay();
    renderStatus();
    renderButtons();
  });

  canvasEl.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (state.tool === 'draw') {
      if (state.current && canClose(state.current.nodes)) finish();
    } else if (state.tool === 'transform') {
      const hit = xformAt(readPointer(e).raw);
      if (hit && hit.type === 'pivot' && pivot) { pivot = null; render(); flash('Origin point back at the center.'); }
    } else if (state.tool === 'edit' && !e.altKey) { // Alt-clicks curve edges, they don't insert points
      const p = readPointer(e);
      const grab = grabAt(p.raw);
      if (grab && grab.kind === 'node') { toggleSmooth(findShape(grab.id), grab.i); return; }
      if (grab) return;
      const edge = edgeAt(p.raw);
      if (edge) insertNode(findShape(edge.id), edge.i, edge.t);
    }
  });

  // ---------------------------------------------------------------- keyboard

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function deleteSelection() {
    if (state.current) removeLastNode();
    else if (state.handleSel.length || (state.tool !== 'move' && state.nodeSel.length)) deleteSelectedNodes();
    else deleteShapes(state.selection.slice());
  }

  root.addEventListener('keydown', (e) => {
    if (MODIFIER_KEYS.includes(e.key)) { setModifiers(e); return; }
    if (e.key === 'Escape' && drag && (drag.orig || drag.type === 'pivot')) { e.preventDefault(); cancelDrag(); return; }
    // only text fields keep their keys; sliders, color pickers and buttons don't block shortcuts
    const t = e.target;
    if (t.closest && t.closest('textarea, select, input:not([type=checkbox]):not([type=range]):not([type=color])')) {
      if (e.key !== 'Escape') return;
      t.blur();
    }
    if (t.type === 'range' && ARROWS[e.key]) return; // arrows still adjust a focused slider
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey) {
      if (key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (key === 'y' && e.ctrlKey && !e.shiftKey) { e.preventDefault(); redo(); }
      if (drag) return;
      // copy and cut only take over when shapes are selected, so text can still be copied
      if (key === 'c' && copySelection(false)) e.preventDefault();
      if (key === 'x' && copySelection(true)) e.preventDefault();
      if (key === 'v' && clipboard) { e.preventDefault(); paste(); }
      if (key === 'a') { e.preventDefault(); selectAll(); }
      return;
    }
    if (e.altKey || drag) return;

    const tool = Object.keys(TOOLS).find((t) => TOOLS[t].key === key);
    if (e.shiftKey && (key === 'h' || key === 'v') && state.selection.length) {
      e.preventDefault();
      flipSelection(key === 'h');
    } else if (tool) {
      setTool(tool);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      finish();
    } else if (e.key === 'Escape') {
      cancel();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelection();
    } else if (ARROWS[e.key] && state.tool !== 'draw') {
      e.preventDefault();
      const step = e.shiftKey ? GRID : 1;
      nudge(ARROWS[e.key][0] * step, ARROWS[e.key][1] * step);
    }
  });

  // ---------------------------------------------------------------- toolbar

  root.querySelectorAll('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool));
  });
  $('btn-finish').addEventListener('click', () => finish());
  $('btn-cancel').addEventListener('click', cancel);
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  $('btn-delete').addEventListener('click', deleteSelection);
  $('btn-copy').addEventListener('click', () => copySelection(false));
  $('btn-paste').addEventListener('click', paste);
  $('btn-curve').addEventListener('click', curveSelectedNodes);
  $('btn-straighten').addEventListener('click', straightenSelectedNodes);
  $('btn-clear').addEventListener('click', clearAll);
  $('btn-export').addEventListener('click', exportSvg);
  $('snap').addEventListener('change', renderButtons);

  // initial shapes from the host
  if (Array.isArray(options.shapes)) loadShapes(options.shapes);

  window.addEventListener('mousemove', onWindowMove);
  window.addEventListener('mouseup', onWindowUp);
  window.addEventListener('blur', onWindowBlur);

  function loadShapes(shapes) {
    state.shapes = clone(shapes);
    state.nextId = state.shapes.reduce((m, s) => Math.max(m, s.id), 0) + 1;
    state.selection = [];
    state.nodeSel = [];
    state.handleSel = [];
    state.current = null;
    lastShapesJson = JSON.stringify(state.shapes);
  }

  syncStyleControls();
  render();

  return {
    /** The current shapes, as plain data (safe to store and pass back to setShapes). */
    getShapes: () => clone(state.shapes),
    /** Replace the drawing. Undoable. */
    setShapes(shapes) {
      pushHistory();
      loadShapes(shapes);
      syncStyleControls();
      render();
    },
    /** The drawing as an SVG document string. */
    toSvg: () => svgMarkup(state.shapes),
    /** Download the drawing as an SVG file. */
    exportSvg,
    /** Remove the editor and all its listeners. */
    destroy() {
      window.removeEventListener('mousemove', onWindowMove);
      window.removeEventListener('mouseup', onWindowUp);
      window.removeEventListener('blur', onWindowBlur);
      clearTimeout(flashTimer);
      root.innerHTML = '';
      root.classList.remove('web-drafter');
    }
  };
}
