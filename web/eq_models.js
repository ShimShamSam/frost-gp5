// Each adapter preserves its effect's filter design and wire parameter layout.
import { createParametricEqModel, prepareSection, sectionDb } from './parametric_eq.js?v=1.21.24';
const FS = 48000;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const warp = hz => Math.tan(Math.PI * hz / FS);
function graphicModel(effect) {
  const frequencies = effect.eq_bands.map(([hz]) => hz);
  const levelIndex = effect.eq_level ?? 0;
  const indices = frequencies.map((_, i) => i < levelIndex ? i : i + 1);
  const levelDb = values => values[levelIndex] / effect.params[levelIndex].scale;
  return {
    plotOffset: levelDb, responseRange: effect.eq_range,
    fixedFrequencies: true, name: effect.name, defaults: effect.params.map(p => p.initial), count: frequencies.length,
    help: 'Drag vertically: band gain · ↑ ↓: 0.5 dB · Shift: larger steps · Home: 0 dB · Frequencies and bandwidths are fixed.' + ' LEVEL shifts the whole response.',
    indices: band => [indices[band]],
    quantize(index, value) {
      const p = effect.params[index];
      return clamp(p.min + Math.round((value - p.min) / p.step) * p.step, p.min, p.max);
    },
    point(values, band) {
      const p = effect.params[indices[band]];
      const shelf = effect.eq_bands[band][2] === 2;
      return {hz: frequencies[band], gain: values[indices[band]] / p.scale, type: shelf ? 'High Shelf' : 'Fixed band',
        detail: shelf ? 'High Shelf' : undefined, min: p.min / p.scale, max: p.max / p.scale};
    },
    move(values, band, {gain, reset}) { return gain !== undefined || reset ? {[indices[band]]: reset ? 0 : gain * effect.params[indices[band]].scale} : {}; },
    prepare(values) {
      const sections = effect.eq_bands.map(([hz, q, shape = 0], i) =>
        prepareSection(shape, hz, q, values[indices[i]] / effect.params[indices[i]].scale));
      const level = levelDb(values);
      return frequency => {
        const warped = warp(frequency);
        return sections.reduce((sum, section) => sum + sectionDb(section, warped), level);
      };
    }
  };
}
function shelfModel(effect) {
  return {
    name: effect.name, defaults: effect.params.map(p => p.initial), count: 2,
    help: 'Drag: frequency / gain · Scroll: slope · ← →: 10 Hz · ↑ ↓: 0.1 dB · Alt + ↑ ↓: slope · Home: 0 dB',
    indices: band => [3 * band, 3 * band + 2],
    quantize(index, value) {
      const p = effect.params[index];
      return clamp(Math.round(value / p.step) * p.step, p.min, p.max);
    },
    point(values, band) {
      const i = 3 * band;
      const off = values[i + 1] === 0;
      const type = band ? 'High Shelf' : 'Low Shelf';
      const slope = off ? 'Off' : `Slope ${(values[i + 1] / 10).toFixed(1)}`;
      return {hz: values[i], gain: values[i + 2] / 10, type,
        off, detail: `${type} · ${slope}`,
        min: -18, max: 18, frequencyStep: 10, gainStep: .1, shape: true};
    },
    move(values, band, {hz, gain, shape, reset}) {
      const i = 3 * band, edits = {};
      if (hz !== undefined) edits[i] = hz;
      if (shape !== undefined) edits[i + 1] = values[i + 1] + shape;
      if (gain !== undefined || reset) edits[i + 2] = reset ? 0 : gain * 10;
      return edits;
    },
    prepare(values) {
      const sections = [0, 1].map(band => {
        const i = 3 * band, db = values[i + 2] / 10, slope = values[i + 1] / 10;
        if (!slope || !db) return null;
        const A = 10 ** (db / 40);
        const q = 1 / Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
        return prepareSection(band + 1, values[i], q, db);
      });
      return frequency => {
        const warped = warp(frequency);
        return sectionDb(sections[0], warped) + sectionDb(sections[1], warped);
      };
    }
  };
}
// HLPF cascades identical two-pole sections and adds a one-pole stage for odd orders.
function passDb(ratio, q, order, high) {
  const ratio2 = ratio * ratio;
  const first = (high ? ratio : 1) / Math.hypot(1, ratio);
  const second = (high ? ratio2 : 1) / Math.hypot(1 - ratio2, ratio / q);
  const stages = Math.floor(order / 2);
  return 20 * ((order % 2 ? Math.log10(first) : 0) + (stages ? stages * Math.log10(second) : 0));
}
function passModel(effect) {
  const cutoffIndices = [0, 2], slopes = [2, 4, 0, 1, 3];
  const section = (values, band) => {
    const i = cutoffIndices[band], high = band === 0;
    const [hz, rawQ] = values.slice(i, i + 2);
    const order = slopes[values[4 + band]] || 0;
    // The cutoff endpoints also bypass their respective DSP sections.
    const off = !order || (high ? hz <= 20.5 : hz >= 17999);
    return {hz, q: rawQ / effect.params[i + 1].scale, order, high, off};
  };
  return {
    name: effect.name, defaults: effect.params.map(p => p.initial), count: 2, frequencyOnly: true,
    responseAxis: {min: -60, max: 30, step: 12},
    help: 'Drag horizontally: cutoff · ← →: 10 Hz · Scroll or Alt + ↑ ↓: slope · Home: turn section off',
    indices: band => [cutoffIndices[band]],
    quantize(index, value, values) {
      const {min, max, step} = effect.params[index];
      if (value <= min || value >= max) return clamp(Math.round(value), min, max);
      const current = values[index];
      return clamp(current + Math.round((value - current) / step) * step, min, max);
    },
    point(values, band) {
      const {hz, q, order, high, off} = section(values, band);
      const {min, max, step} = effect.params[cutoffIndices[band]];
      const type = high ? 'High Pass' : 'Low Pass';
      const detail = off ? 'Off' : `${order * 6} dB/oct${order >= 2 ? ` · Q ${q.toFixed(2)}` : ''}`;
      return {hz, gain: off ? 0 : passDb(1, q, order, high), type, off, detail: `${type} · ${detail}`,
        min, max, frequencyStep: step, shape: true};
    },
    move(values, band, {hz, shape, reset}) {
      const i = cutoffIndices[band], slope = 4 + band;
      if (reset) return {[slope]: 2};
      if (shape !== undefined) return {[slope]: slopes.indexOf(clamp(slopes[values[slope]] + shape, 0, 4))};
      return hz === undefined ? {} : {[i]: hz};
    },
    prepare(values) {
      const active = [section(values, 0), section(values, 1)]
        .filter(band => !band.off).map(band => ({...band, cutoff: warp(band.hz)}));
      return frequency => {
        const warped = warp(frequency);
        return active.reduce((db, {cutoff, q, order, high}) => db + passDb(warped / cutoff, q, order, high), 0);
      };
    }
  };
}
export function eqModel(effect) {
  if (effect?.peq_bands) return createParametricEqModel(effect.params.map(p => p.initial), effect.name);
  if (effect?.short === 'LHSHELF') return shelfModel(effect);
  if (effect?.short === 'HLPF' && effect.params[4]?.labels?.includes('OFF')) return passModel(effect);
  return effect?.eq_bands ? graphicModel(effect) : null;
}
