(function () {
  'use strict';

  const GRID = 10;          // snap size in px
  const CLOSE_RADIUS = 10;  // how close to the first point a click must be to close the polygon
  const HANDLE_RADIUS = 8;  // how close the pointer must be to grab a vertex in the edit tool
  const EDGE_RADIUS = 6;    // how close a double-click must be to an edge to insert a vertex
  const HISTORY_LIMIT = 200;

  const TOOLS = {
    move: { key: 'v', label: 'Move' },
    draw: { key: 'p', label: 'Draw' },
    edit: { key: 'a', label: 'Edit' }
  };

  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- state

  const state = {
    tool: 'draw',
    shapes: [],        // finished polygons: { id, name, points: [[x, y]], style }
    current: null,     // polygon being drawn: { points, style }
    selectedId: null,
    nextId: 1,
    style: { fill: '#ffcc00', fillOpacity: 0.5, stroke: '#cc00cc', strokeOpacity: 1, strokeWidth: 2 }
  };
  const history = [];  // snapshots for undo
  let pointer = null;  // { raw, pos } while the mouse is over the canvas
  let drag = null;     // active drag in the move or edit tool
  let hoverVertex = -1; // vertex of the selected shape under the pointer (edit tool)
  let flashTimer = null;

  const canvasEl = $('canvas');
  const draw = SVG('canvas').size('100%', '100%');
  const shapesLayer = draw.group();
  const overlayLayer = draw.group().attr('pointer-events', 'none');

  const controls = {
    fill: $('fill'),
    fillOpacity: $('fill-opacity'),
    stroke: $('stroke'),
    strokeOpacity: $('stroke-opacity'),
    strokeWidth: $('stroke-width')
  };

  // ---------------------------------------------------------------- helpers

  const copyStyle = (s) => Object.assign({}, s);
  const findShape = (id) => state.shapes.find((s) => s.id === id) || null;
  const selectedShape = () => findShape(state.selectedId);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const snapOn = () => $('snap').checked;
  const snap = (v) => (snapOn() ? Math.round(v / GRID) * GRID : Math.round(v));

  function readPointer(e) {
    const r = canvasEl.getBoundingClientRect();
    const raw = [e.clientX - r.left, e.clientY - r.top];
    return { raw, pos: raw.map(snap), shift: e.shiftKey };
  }

  // Shift lock: keep pos on the horizontal or vertical line through `from`,
  // whichever is closer to where the pointer is
  function lockAxis(from, pos) {
    return Math.abs(pos[0] - from[0]) >= Math.abs(pos[1] - from[1])
      ? [pos[0], from[1]]
      : [from[0], pos[1]];
  }

  // where a draw-tool click at p would put the next point
  function drawPos(p) {
    const c = state.current;
    return c && p.shift ? lockAxis(c.points[c.points.length - 1], p.pos) : p.pos;
  }

  // the point the Shift lock is anchored to right now, or null
  function lockOrigin() {
    if (!pointer || !pointer.shift) return null;
    if (drag) return drag.moved ? drag.origin : null;
    const c = state.current;
    if (state.tool === 'draw' && c && !nearFirstPoint(pointer)) return c.points[c.points.length - 1];
    return null;
  }

  function shapeIdAt(e) {
    const id = e.target.getAttribute && e.target.getAttribute('data-id');
    return id ? Number(id) : null;
  }

  function nearFirstPoint(p) {
    const c = state.current;
    return !!c && c.points.length >= 3 && dist(p.raw, c.points[0]) <= CLOSE_RADIUS;
  }

  function vertexAt(shape, raw) {
    if (!shape) return -1;
    let best = -1, bestD = HANDLE_RADIUS;
    shape.points.forEach((p, i) => {
      const d = dist(p, raw);
      if (d <= bestD) { best = i; bestD = d; }
    });
    return best;
  }

  // index of the edge (from point i to i+1) nearest to raw, or -1
  function edgeAt(shape, raw) {
    if (!shape) return -1;
    let best = -1, bestD = EDGE_RADIUS;
    const pts = shape.points;
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((raw[0] - a[0]) * dx + (raw[1] - a[1]) * dy) / len2));
      const d = dist(raw, [a[0] + t * dx, a[1] + t * dy]);
      if (d <= bestD) { best = i; bestD = d; }
    });
    return best;
  }

  function pushHistory() {
    history.push(JSON.stringify({
      shapes: state.shapes, current: state.current, selectedId: state.selectedId, nextId: state.nextId
    }));
    if (history.length > HISTORY_LIMIT) history.shift();
  }

  function flash(msg) {
    $('hint').textContent = msg;
    $('hint').classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashTimer = null; renderStatus(); }, 2500);
  }

  // ---------------------------------------------------------------- actions

  function setTool(tool) {
    if (tool === state.tool) return;
    // leaving the draw tool: keep a polygon that can be finished, drop one that can't
    if (state.current) {
      if (state.current.points.length >= 3) finish();
      else cancel();
    }
    if (tool === 'draw') state.selectedId = null;
    state.tool = tool;
    hoverVertex = -1;
    syncStyleControls();
    render();
  }

  function addPoint(p) {
    if (!state.current) {
      pushHistory();
      state.selectedId = null;
      state.current = { points: [p.pos], style: copyStyle(state.style) };
      syncStyleControls();
      render();
      return;
    }
    if (nearFirstPoint(p)) { finish(); return; }
    const pts = state.current.points;
    const pos = drawPos(p);
    if (dist(pts[pts.length - 1], pos) < 3) return; // ignore double clicks on the same spot
    pushHistory();
    pts.push(pos);
    render();
  }

  function removeLastPoint() {
    if (!state.current) return;
    pushHistory();
    state.current.points.pop();
    if (!state.current.points.length) state.current = null;
    syncStyleControls();
    render();
  }

  function finish() {
    const c = state.current;
    if (!c) return;
    if (c.points.length < 3) { flash('A polygon needs at least 3 points.'); return; }
    pushHistory();
    const id = state.nextId++;
    state.shapes.push({ id, name: 'Polygon ' + id, points: c.points, style: c.style });
    state.current = null;
    syncStyleControls();
    render();
  }

  function cancel() {
    if (state.current) {
      pushHistory();
      state.current = null;
      syncStyleControls();
      render();
    } else if (state.selectedId !== null) {
      select(null);
    }
  }

  function select(id) {
    if (id !== null && state.tool === 'draw') {
      if (state.current) return; // don't interrupt a polygon in progress
      state.tool = 'move';       // selecting from the list switches to a tool that can act on it
    }
    state.selectedId = id;
    hoverVertex = -1;
    syncStyleControls();
    render();
  }

  function deleteShape(id) {
    pushHistory();
    const shape = findShape(id);
    state.shapes = state.shapes.filter((s) => s.id !== id);
    if (state.selectedId === id) state.selectedId = null;
    syncStyleControls();
    render();
    flash('Deleted ' + shape.name + '. Undo with ⌘/Ctrl+Z.');
  }

  function removeVertex(shape, i) {
    if (shape.points.length <= 3) { flash('A polygon needs at least 3 points.'); return; }
    pushHistory();
    shape.points.splice(i, 1);
    hoverVertex = -1;
    render();
  }

  function insertVertex(shape, edge, pos) {
    pushHistory();
    shape.points.splice(edge + 1, 0, pos);
    hoverVertex = edge + 1;
    render();
  }

  function nudge(dx, dy) {
    const sel = selectedShape();
    if (!sel) return;
    pushHistory();
    sel.points = sel.points.map((p) => [p[0] + dx, p[1] + dy]);
    render();
  }

  function clearAll() {
    if (!state.shapes.length && !state.current) return;
    pushHistory();
    state.shapes = [];
    state.current = null;
    state.selectedId = null;
    syncStyleControls();
    render();
    flash('Cleared. Undo with ⌘/Ctrl+Z.');
  }

  function undo() {
    if (!history.length) return;
    const snap = JSON.parse(history.pop());
    Object.assign(state, snap);
    hoverVertex = -1;
    clearTimeout(flashTimer);
    flashTimer = null;
    syncStyleControls();
    render();
  }

  function exportSvg() {
    if (!state.shapes.length) return;
    const r = canvasEl.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    const polys = state.shapes.map((s) =>
      `  <polygon id="${s.name.replace(/\s+/g, '-').toLowerCase()}"` +
      ` points="${s.points.map((p) => p.join(',')).join(' ')}"` +
      ` fill="${s.style.fill}" fill-opacity="${s.style.fillOpacity}"` +
      ` stroke="${s.style.stroke}" stroke-opacity="${s.style.strokeOpacity}"` +
      ` stroke-width="${s.style.strokeWidth}" stroke-linejoin="round"/>`
    ).join('\n');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${polys}\n</svg>\n`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'drawing.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------------------------------------------------------- style panel

  function styleTarget() {
    const sel = selectedShape();
    if (sel) return sel.style;
    if (state.current) return state.current.style;
    return state.style;
  }

  function updateOutputs() {
    document.querySelectorAll('output').forEach((o) => {
      const input = $(o.htmlFor.value);
      o.textContent = input.id === 'stroke-width' ? input.value + 'px' : Math.round(input.value * 100) + '%';
    });
  }

  function syncStyleControls() {
    const s = styleTarget();
    Object.keys(controls).forEach((k) => { controls[k].value = s[k]; });
    const sel = selectedShape();
    $('style-target').textContent = sel ? 'Editing ' + sel.name
      : state.current ? 'Editing the polygon being drawn'
      : 'Used for new polygons';
    updateOutputs();
  }

  let styleEditing = false;
  Object.keys(controls).forEach((k) => {
    const input = controls[k];
    input.addEventListener('input', () => {
      const sel = selectedShape();
      if (!styleEditing && (sel || state.current)) { pushHistory(); styleEditing = true; }
      const v = input.type === 'color' ? input.value : parseFloat(input.value);
      state.style[k] = v; // last used style becomes the default for new polygons
      if (sel) sel.style[k] = v;
      if (state.current) state.current.style[k] = v;
      updateOutputs();
      render();
    });
    input.addEventListener('change', () => { styleEditing = false; });
  });

  // ---------------------------------------------------------------- rendering

  function applyStyle(el, s) {
    return el
      .fill({ color: s.fill, opacity: s.fillOpacity })
      .stroke({ color: s.stroke, opacity: s.strokeOpacity, width: s.strokeWidth, linejoin: 'round', linecap: 'round' });
  }

  function renderShapes() {
    shapesLayer.clear();
    state.shapes.forEach((s) => {
      applyStyle(shapesLayer.polygon(s.points), s.style).attr('data-id', s.id).addClass('shape');
    });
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

    const sel = selectedShape();
    if (sel) {
      overlayLayer.polygon(sel.points).fill('none').stroke({ color: '#000', width: 1, dasharray: '4 3' });
      if (state.tool === 'edit') {
        sel.points.forEach((p, i) => {
          const hot = i === hoverVertex || (drag && drag.type === 'vertex' && drag.index === i);
          overlayLayer.rect(hot ? 12 : 9, hot ? 12 : 9).center(p[0], p[1])
            .fill(hot ? '#2d6cdf' : '#fff').stroke({ color: '#000', width: 1 });
        });
      }
    }

    const c = state.current;
    if (c) {
      const closing = pointer && nearFirstPoint(pointer);
      const pts = c.points.slice();
      if (pointer) pts.push(closing ? c.points[0] : drawPos(pointer));
      if (pts.length >= 3) {
        overlayLayer.polygon(pts).fill({ color: c.style.fill, opacity: c.style.fillOpacity }).stroke('none');
      }
      overlayLayer.polyline(pts).fill('none')
        .stroke({ color: c.style.stroke, opacity: c.style.strokeOpacity, width: c.style.strokeWidth, linejoin: 'round', linecap: 'round' });
      c.points.forEach((p, i) => {
        if (i === 0 && c.points.length >= 3) {
          overlayLayer.circle(closing ? 16 : 12).center(p[0], p[1])
            .fill(closing ? '#2ecc71' : '#fff').stroke({ color: '#000', width: 1 });
        } else {
          overlayLayer.circle(6).center(p[0], p[1]).fill('#fff').stroke({ color: '#000', width: 1 });
        }
      });
    } else if (pointer && state.tool === 'draw') {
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
      if (s.id === state.selectedId) li.className = 'selected';

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = s.style.fill;
      swatch.style.borderColor = s.style.stroke;

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = s.name;

      const count = document.createElement('span');
      count.className = 'muted';
      count.textContent = s.points.length + ' pts';

      const remove = document.createElement('button');
      remove.className = 'remove';
      remove.title = 'Delete ' + s.name;
      remove.textContent = '×';
      remove.addEventListener('click', (e) => { e.stopPropagation(); deleteShape(s.id); });

      li.append(swatch, name, count, remove);
      li.addEventListener('click', () => select(s.id === state.selectedId ? null : s.id));
      list.appendChild(li);
    });
  }

  function renderDetails() {
    const sel = selectedShape();
    $('details').hidden = !sel;
    if (!sel) return;
    $('details-title').textContent = sel.name + ' points';
    $('details-points').innerHTML = sel.points.map((p) => `<li>x ${p[0]}, y ${p[1]}</li>`).join('');
  }

  function toolHint() {
    const c = state.current;
    switch (state.tool) {
      case 'move':
        return selectedShape()
          ? 'Drag a polygon to move it (Shift locks horizontal/vertical). Arrow keys nudge the selected one (Shift for 10×).'
          : 'Click a polygon to select it, or drag it to move it.';
      case 'edit':
        return selectedShape()
          ? 'Drag a vertex to move it (Shift locks horizontal/vertical). Double-click an edge to add a vertex, Alt-click a vertex to remove it.'
          : 'Click a polygon to edit its vertices.';
      default:
        if (!c) return 'Click on the canvas to place the first point of a polygon.';
        if (c.points.length < 3) return `Click to add points (${c.points.length} so far). Hold Shift to lock horizontal/vertical. Backspace removes the last one, Esc cancels.`;
        return 'Click the first point, press Enter or double-click to finish. Hold Shift to lock horizontal/vertical.';
    }
  }

  function renderStatus() {
    if (!flashTimer) {
      $('hint').classList.remove('flash');
      $('hint').textContent = toolHint();
    }
    let pos = pointer && pointer.pos;
    if (drag && drag.moved) pos = drag.target;
    else if (pointer && state.tool === 'draw') pos = drawPos(pointer);
    $('coords').textContent = pos ? `x ${pos[0]}  y ${pos[1]}` + (lockOrigin() ? '  (locked)' : '') : '';
  }

  function renderButtons() {
    const c = state.current;
    $('btn-finish').disabled = !c || c.points.length < 3;
    $('btn-cancel').disabled = !c;
    $('btn-undo').disabled = !history.length;
    $('btn-delete').disabled = state.selectedId === null;
    $('btn-clear').disabled = !state.shapes.length && !c;
    $('btn-export').disabled = !state.shapes.length;
    document.querySelectorAll('[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === state.tool);
      b.setAttribute('aria-pressed', b.dataset.tool === state.tool);
    });
    canvasEl.className = (snapOn() ? 'grid ' : '') + 'tool-' + state.tool +
      (hoverVertex >= 0 ? ' on-handle' : '') + (drag && drag.moved ? ' dragging' : '');
  }

  function render() {
    renderShapes();
    renderOverlay();
    renderList();
    renderDetails();
    renderStatus();
    renderButtons();
  }

  // ---------------------------------------------------------------- pointer events

  canvasEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || state.tool === 'draw') return;
    const p = readPointer(e);
    const sel = selectedShape();

    if (state.tool === 'edit' && sel) {
      const v = vertexAt(sel, p.raw);
      if (v >= 0) {
        e.preventDefault();
        if (e.altKey) { removeVertex(sel, v); return; }
        drag = { type: 'vertex', id: sel.id, index: v, origin: sel.points[v].slice(), moved: false };
        drag.target = drag.origin;
        return;
      }
      if (edgeAt(sel, p.raw) >= 0) return; // leave edge clicks for double-click insert
    }

    const id = shapeIdAt(e);
    if (id === null) { select(null); return; }
    e.preventDefault();
    if (id !== state.selectedId) select(id);
    if (state.tool === 'move') {
      const shape = findShape(id);
      drag = { type: 'shape', id, origin: p.pos, target: p.pos, orig: shape.points.map((q) => q.slice()), moved: false };
    }
  });

  function applyDrag(p) {
    const shape = findShape(drag.id);
    if (!shape) { drag = null; return; }
    if (!drag.moved) { pushHistory(); drag.moved = true; }
    // Shift locks the drag to the row or column of where it started
    drag.target = p.shift ? lockAxis(drag.origin, p.pos) : p.pos;
    if (drag.type === 'shape') {
      const dx = drag.target[0] - drag.origin[0], dy = drag.target[1] - drag.origin[1];
      shape.points = drag.orig.map((q) => [q[0] + dx, q[1] + dy]);
    } else {
      shape.points[drag.index] = drag.target;
    }
    pointer = p;
    renderShapes();
    renderOverlay();
    renderDetails();
    renderStatus();
    renderButtons();
  }

  window.addEventListener('mousemove', (e) => {
    if (drag) applyDrag(readPointer(e));
  });

  // pressing or releasing Shift updates the lock without moving the mouse
  function setShift(on) {
    if (!pointer || pointer.shift === on) return;
    pointer.shift = on;
    if (drag && drag.moved) {
      applyDrag(pointer);
    } else {
      renderOverlay();
      renderStatus();
    }
  }
  document.addEventListener('keyup', (e) => { if (e.key === 'Shift') setShift(false); });
  window.addEventListener('blur', () => setShift(false));

  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = null;
    render();
  });

  canvasEl.addEventListener('mousemove', (e) => {
    pointer = readPointer(e);
    if (drag) return; // the window handler takes care of it
    if (state.tool === 'edit') hoverVertex = vertexAt(selectedShape(), pointer.raw);
    renderOverlay();
    renderStatus();
    renderButtons();
  });

  canvasEl.addEventListener('mouseleave', () => {
    pointer = null;
    if (!drag) hoverVertex = -1;
    renderOverlay();
    renderStatus();
    renderButtons();
  });

  canvasEl.addEventListener('click', (e) => {
    if (state.tool === 'draw') addPoint(readPointer(e));
  });

  canvasEl.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (state.tool === 'draw') {
      if (state.current && state.current.points.length >= 3) finish();
    } else if (state.tool === 'edit') {
      const sel = selectedShape();
      if (!sel) return;
      const p = readPointer(e);
      if (vertexAt(sel, p.raw) >= 0) return;
      const edge = edgeAt(sel, p.raw);
      if (edge >= 0) insertVertex(sel, edge, p.pos);
    }
  });

  // ---------------------------------------------------------------- keyboard

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Shift') { setShift(true); return; }
    if (e.target.closest && e.target.closest('input:not([type=checkbox]), textarea, select')) {
      if (e.key !== 'Escape') return;
      e.target.blur();
    }
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
      return;
    }
    if (mod || e.altKey) return;

    const tool = Object.keys(TOOLS).find((t) => TOOLS[t].key === key);
    if (tool && !drag) {
      setTool(tool);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      finish();
    } else if (e.key === 'Escape') {
      cancel();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (state.current) removeLastPoint();
      else if (state.selectedId !== null) deleteShape(state.selectedId);
    } else if (ARROWS[e.key] && state.tool !== 'draw' && selectedShape()) {
      e.preventDefault();
      const step = e.shiftKey ? GRID : 1;
      nudge(ARROWS[e.key][0] * step, ARROWS[e.key][1] * step);
    }
  });

  // ---------------------------------------------------------------- toolbar

  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool));
  });
  $('btn-finish').addEventListener('click', finish);
  $('btn-cancel').addEventListener('click', cancel);
  $('btn-undo').addEventListener('click', undo);
  $('btn-delete').addEventListener('click', () => { if (state.selectedId !== null) deleteShape(state.selectedId); });
  $('btn-clear').addEventListener('click', clearAll);
  $('btn-export').addEventListener('click', exportSvg);
  $('snap').addEventListener('change', renderButtons);

  syncStyleControls();
  render();
})();
