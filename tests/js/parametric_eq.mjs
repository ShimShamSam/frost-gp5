import assert from 'node:assert/strict';
import { ParametricEqView, responseDb, bandResponseDb, frequencyPosition, positionFrequency, DEFAULTS, bandType, peqParameter, peqValue } from '../../web/parametric_eq.js';
const defaults = [...DEFAULTS];
for (const hz of [20,250,1000,10000,18000]) assert.ok(Math.abs(positionFrequency(frequencyPosition(hz))-hz)<1e-8);
for (const frequency of [20,1000,18000]) assert.equal(responseDb(defaults,frequency),0);
for (const gain of [-180,-60,60,180]) for (let band=0;band<3;band++) {
  const v=[...defaults];v[band*3+2]=1000;v[band*3+3]=gain;
  assert.ok(Math.abs(responseDb(v,1000)-gain/10)<1e-9);
}
for (let shelves=0;shelves<4;shelves++) {
  const v=[...defaults];v[0]=shelves;
  const mask=[[0,0,0],[1,0,0],[1,0,1],[1,1,1]][shelves];
  assert.deepEqual([0,1,2].map(b=>Number(bandType(v,b)!==0)),mask);
  for (let band=0;band<3;band++) for (const side of [0,1]) {
    const boost=[...v];boost[band*3+1]=mask[band]?side:71;boost[band*3+2]=1000;boost[band*3+3]=120;
    const cut=[...boost];cut[band*3+3]=-120;
    for (const hz of [20,100,1000,3000,18000]) assert.ok(Math.abs(responseDb(boost,hz)+responseDb(cut,hz))<1e-9);
  }
}
const low=[1,0,1000,120,71,1000,0,71,4000,0],high=[...low];high[1]=1;
assert.ok(responseDb(low,20)>11.9 && Math.abs(responseDb(low,18000))<.01);
assert.ok(responseDb(high,18000)>11.9 && Math.abs(responseDb(high,20))<.01);
const all=[0,71,1000,60,71,1000,60,71,1000,60];
assert.ok(Math.abs(responseDb(all,1000)-18)<1e-9);
for (let band=0;band<3;band++) for (const hz of [20,18000]) for (const q of [25,1000]) {
  const v=[...defaults];v[band*3+1]=q;v[band*3+2]=hz;v[band*3+3]=180;
  for (let i=0;i<100;i++) assert.ok(Number.isFinite(bandResponseDb(v,band,positionFrequency(i/99))));
}
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.listeners = {}; this.dataset = {}; this.rect = {width: 900, height: 300}; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key]; }
  addEventListener(key, fn) { this.listeners[key] = fn; }
  getBoundingClientRect() { return this.rect; }
  focus() { document.activeElement = this; }
  setPointerCapture(pointer) { this.pointer = pointer; }
}
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (ns, tag) => new Element(tag) };
let observed, disconnected = 0;
globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(element) { observed = element; } disconnect() { disconnected++; } };
const edits = []; let begin = 0, end = 0, canEdit = true;
const graph = new ParametricEqView({values: defaults, change: edit => edits.push(edit), canEdit: () => canEdit, begin: () => begin++, end: () => end++});
assert.equal(edits.length, 0, 'rendering never writes to the pedal');
assert.equal(observed, graph.svg);
for (const gain of [-180, 180]) {
  graph.update([0, 71, 1000, gain, 71, 1000, gain, 71, 1000, gain]);
  const curveY = graph.curve.getAttribute('d').slice(1).split(' L').map(point => Number(point.split(',')[1]));
  assert.ok(Math.min(...curveY) > graph.y(graph.axis.max));
  assert.ok(Math.max(...curveY) < graph.y(graph.axis.min));
  assert.equal(graph.model.point(graph.values, 0).max, 18, 'the wider plot preserves the gain control limits');
}
graph.update(defaults);
const [one, two] = graph.nodes.map(n => n.node);
const event = extra => ({button: 0, pointerId: 1, clientX: 300, clientY: 120, preventDefault() {}, stopPropagation() {}, ...extra});
one.listeners.keydown(event({key: 'ArrowRight'})); assert.equal(graph.values[2], 260);
one.listeners.keydown(event({key: 'ArrowUp'})); assert.equal(graph.values[3], 1);
one.listeners.keydown(event({key: 'ArrowLeft', shiftKey: true})); assert.equal(graph.values[2], 160);
one.listeners.keydown(event({key: 'ArrowUp', altKey: true})); assert.equal(graph.values[1], 76);
one.listeners.wheel(event({deltaY: -1})); assert.equal(graph.values[1], 81);
one.listeners.wheel(event({deltaY: -1, shiftKey: true})); assert.equal(graph.values[1], 131);
const beforeZoom = edits.length; one.listeners.wheel(event({deltaY: -1, ctrlKey: true})); assert.equal(edits.length, beforeZoom);
one.listeners.keydown(event({key: 'Home'})); assert.equal(graph.values[3], 0);
one.listeners.pointerdown(event());
one.listeners.pointermove(event({clientX: 340, clientY: 100, pointerId: 2})); assert.equal(graph.values[2], 160, 'other pointers cannot drag');
one.listeners.pointermove(event({clientX: 340, clientY: 100}));
assert.ok(graph.values[2] > 160); assert.equal(graph.values[2] % 10, 0); assert.ok(graph.values[3] > 0);
one.listeners.pointerup(event()); assert.equal(begin, 1); assert.equal(end, 1);
assert.equal(graph.drag, null);
assert.equal(graph.values[5], 1000, 'band one does not change band two');
two.listeners.keydown(event({key: 'ArrowDown'})); assert.equal(graph.values[6], -1);
graph.setParameter(2, 18000); one.listeners.keydown(event({key: 'ArrowRight'})); assert.equal(graph.values[2], 18000);
graph.setParameter(1, 1000); one.listeners.wheel(event({deltaY: -1})); assert.equal(graph.values[1], 1000);
assert.ok(!graph.curve.getAttribute('d').includes('NaN'));
graph.draw();
assert.ok(one.getAttribute('aria-valuetext').includes('18.00 kHz'));
assert.ok(one.getAttribute('aria-valuetext').includes('Q 10.00'));
const noWrites = edits.length;
canEdit = false; one.listeners.keydown(event({key: 'ArrowDown'})); one.listeners.wheel(event({deltaY: 1})); one.listeners.pointerdown(event());
assert.equal(edits.length, noWrites);
graph.update(defaults, {enabled: false, editable: false});
assert.equal(graph.element.dataset.bypassed, 'true'); assert.equal(one.getAttribute('tabindex'), '-1');
assert.ok(graph.status.textContent.includes('Bypassed'));
canEdit = true; graph.update([...defaults], {enabled: true, editable: true});
assert.equal(one.getAttribute('data-off'), 'true'); assert.equal(responseDb(graph.values, 1000), 0);
graph.svg.rect = {width: 360, height: 250}; graph.layout();
assert.equal(graph.width, 360); assert.ok(!graph.curve.getAttribute('d').includes('NaN'));
one.listeners.pointerdown(event()); graph.destroy();
assert.equal(begin, end); assert.equal(disconnected, 1);
console.log('PEQ response, drag, Q scroll, keyboard, limits, disabled/off/bypass states and cleanup passed');

// Deterministic drag timing: smooth preview stays local while device writes are paced.
function clock() {
  let time = 0, id = 0;
  const frames = new Map(), timers = new Map();
  return {
    scheduler: {
      now: () => time,
      frame: fn => { frames.set(++id, fn); return id; }, cancelFrame: n => frames.delete(n),
      timer: (fn, delay) => { timers.set(++id, {fn, due: time + delay}); return id; }, cancelTimer: n => timers.delete(n)
    },
    frames, timers,
    paint() { const ready = [...frames.values()]; frames.clear(); ready.forEach(fn => fn()); },
    advance(ms) {
      const until = time + ms;
      for (;;) {
        const next = [...timers].filter(([, t]) => t.due <= until).sort((a, b) => a[1].due - b[1].due)[0];
        if (!next) break;
        time = next[1].due; timers.delete(next[0]); next[1].fn();
      }
      time = until;
    }
  };
}
const time = clock(), published = [], previews = [];
const paced = new ParametricEqView({values: defaults, scheduler: time.scheduler, previewChange: (index, value) => previews.push([index,value]), change: edit => {
  published.push({...edit});
  // The normal knob-mirroring path must not repaint/snap the preview on its echo.
  for (const [index, value] of Object.entries(edit)) paced.setParameter(Number(index), value);
}});
let paints = 0, reads = 0;
const paint = paced.draw.bind(paced); paced.draw = () => { paints++; paint(); };
const geometry = paced.svg.getBoundingClientRect.bind(paced.svg);
paced.svg.getBoundingClientRect = () => { reads++; return geometry(); };
const marker = paced.nodes[0].node;
marker.listeners.pointerdown(event());
const originalTransform = marker.getAttribute('transform');
marker.listeners.pointermove(event({clientX: 300.1, clientY: 119.95}));
assert.equal(paced.values[2], 250); assert.equal(paced.values[3], 0);
assert.equal(published.length, 0, 'sub-step movement sends no parameter edits');
time.advance(16); time.paint();
assert.notEqual(marker.getAttribute('transform'), originalTransform, 'sub-step movement still moves the visual marker');
assert.equal(paints, 1);
for (let i = 1; i <= 40; i++) marker.listeners.pointermove(event({clientX: 300 + i, clientY: 120 - i / 4}));
assert.equal(reads, 1, 'dragging reads geometry only at pointer-down');
assert.equal(time.frames.size, 1, 'many moves share the next animation frame');
assert.equal(published.length, 1, 'only the leading device update is sent immediately');
assert.equal(paints, 1, 'device/knob echoes do not cause immediate redraws');
const desired = paced.values.slice(), preview = {...paced.preview};
paced.setParameter(2, 20); paced.setParameter(3, -180);
paced.update([0, 90, 20, -180, 71, 1000, 0, 71, 4000, 0]);
assert.equal(paced.values[2], desired[2]); assert.equal(paced.values[3], desired[3]);
assert.deepEqual(paced.preview, preview, 'stale snapshots do not displace the captured point');
assert.equal(paced.values[1], 90, 'updates to other controls remain visible');
time.advance(16); time.paint(); assert.equal(paints, 2);
assert.deepEqual(previews.at(-2), [2, desired[2]], 'knobs receive the latest frequency on the paint frame');
assert.deepEqual(previews.at(-1), [3, desired[3]], 'knobs receive the latest gain on the paint frame');
time.advance(183); assert.equal(published.length, 1);
time.advance(1); assert.equal(published.length, 2);
assert.equal(published.at(-1)[2], desired[2]); assert.equal(published.at(-1)[3], desired[3]);
marker.listeners.pointermove(event({clientX: 349, clientY: 104}));
const final = paced.values.slice();
marker.listeners.pointerup(event());
assert.equal(published.length, 3, 'release immediately flushes the trailing value');
assert.equal(published.at(-1)[2], final[2]); assert.equal(published.at(-1)[3], final[3]);
assert.equal(paced.preview, null); assert.equal(time.frames.size, 0); assert.equal(time.timers.size, 0);
time.advance(500); assert.equal(published.length, 3, 'no delayed stale edits follow release');
marker.listeners.pointerdown(event());
marker.listeners.pointermove(event({clientX: 330, clientY: 110}));
marker.listeners.pointermove(event({clientX: 350, clientY: 100}));
const sentBeforeDestroy = published.length;
paced.destroy(); time.advance(500); time.paint();
assert.equal(published.length, sentBeforeDestroy, 'discard unsent edits when the graph is removed');
assert.equal(time.frames.size, 0); assert.equal(time.timers.size, 0);
const cadence = clock(), sent = [];
const frameGraph = new ParametricEqView({values: defaults, scheduler: cadence.scheduler, change: edits => sent.push(edits)});
const handle = frameGraph.nodes[0].node;
handle.listeners.pointerdown(event());
let transforms = new Set();
for (let frame = 0; frame < 60; frame++) {
  for (let move = 0; move < 4; move++)
    handle.listeners.pointermove(event({clientX: 300 + frame * 2 + move / 4, clientY: 120 - frame}));
  cadence.advance(1000 / 60); cadence.paint();
  transforms.add(handle.getAttribute('transform'));
}
assert.equal(transforms.size, 60, 'continuous movement paints on every available 60 Hz frame');
assert.equal(sent.length, 5, 'device publishing remains independently capped at 5 Hz');
handle.listeners.pointerup(event()); assert.equal(sent.length, 6, 'final value is published on release');
frameGraph.destroy();
console.log('PEQ animation frames, 5 Hz device pacing, stale-feedback isolation, trailing flush and cleanup passed');

// Idle polling does no rendering, and bypass does not recalculate an unchanged curve.
const idleTime = clock();
let idleAllowed = true;
const idle = new ParametricEqView({values: defaults, scheduler: idleTime.scheduler, canEdit: () => idleAllowed, change() {}});
let redraws = 0, curveWrites = 0;
const idleDraw = idle.draw.bind(idle); idle.draw = () => { redraws++; idleDraw(); };
const setCurve = idle.curve.setAttribute.bind(idle.curve);
idle.curve.setAttribute = (...args) => { curveWrites++; setCurve(...args); };
for (let i = 0; i < 200; i++) idle.update([...defaults]);
assert.equal(redraws, 0, 'identical pedal snapshots do not redraw');
assert.equal(curveWrites, 0); assert.equal(idleTime.frames.size, 0); assert.equal(idleTime.timers.size, 0);
idleAllowed = false; idle.update([...defaults]);
assert.equal(idle.nodes[0].node.getAttribute('tabindex'), '-1');
idleAllowed = true; idle.update([...defaults]);
assert.equal(idle.nodes[0].node.getAttribute('tabindex'), '0', 'editing resumes after backpressure without changing parameter values');
idle.setEnabled(false);
assert.equal(curveWrites, 0, 'bypass reuses the same curve geometry');
redraws = 0;
for (let i = 0; i < 100; i++) idle.nodes[0].node.listeners.wheel(event({deltaY: -1}));
assert.equal(redraws, 0, 'fast Q scrolling does not render on every event');
idleTime.advance(16); idleTime.paint(); assert.equal(redraws, 1);
assert.equal(curveWrites, 0, 'Q changes on a flat band reuse the flat response');
redraws = 0; idle.setParameter(3, 120);
for (let i = 0; i < 20; i++) idle.nodes[0].node.listeners.wheel(event({deltaY: -1}));
idleTime.advance(16); idleTime.paint();
assert.equal(redraws, 1); assert.equal(curveWrites, 1, 'a burst on an active band produces one curve update');
idle.destroy(); assert.equal(idleTime.timers.size, 0); assert.equal(idleTime.frames.size, 0);
console.log('PEQ idle snapshots, cached curve geometry and rate-limited Q redraws passed');

const roles = new ParametricEqView({values: defaults, change() {}});
assert.equal(roles.nodes.length,3);
roles.setParameter(0,2);roles.draw();
assert.ok(roles.nodes[0].node.getAttribute('aria-valuetext').includes('250 Hz'));
assert.ok(roles.nodes[0].node.getAttribute('aria-valuetext').includes('Low Shelf'));
assert.equal(roles.nodes[0].readout.textContent, '250 Hz · 0.0 dB');
assert.ok(Number(roles.nodes[0].readout.getAttribute('y')) < 0);
assert.equal(roles.nodes[0].detailLabel.textContent, 'Low Shelf');
assert.ok(Number(roles.nodes[0].detailLabel.getAttribute('y')) > 0);
assert.ok(roles.nodes[1].node.getAttribute('aria-valuetext').includes('Q 0.71'));
assert.equal(roles.nodes[1].detailLabel.textContent, 'Q 0.71');
roles.nodes[2].node.listeners.wheel(event({deltaY:-1}));
assert.equal(roles.values[7],1);roles.draw();
assert.ok(roles.nodes[2].node.getAttribute('aria-valuetext').includes('High Shelf'));
assert.equal(roles.nodes[2].detailLabel.textContent, 'High Shelf');
roles.nodes[2].node.listeners.keydown(event({key:'ArrowDown',altKey:true}));assert.equal(roles.values[7],0);
roles.setParameter(0,0);roles.draw();
assert.ok(roles.nodes[2].node.getAttribute('aria-valuetext').includes('Q 0.71'));
roles.destroy();
console.log('Three-band shelf mapping, Shelf controls and third-band interaction passed');
