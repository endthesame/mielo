const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fitPhoto, selectionFromDrag, startCropDrag, updateCropDrag } = require('../src/vocabulary/import/photo/photo-geometry.ts');

test('portrait and landscape previews fit explicit bounds without letterboxing the selection frame', () => {
  assert.deepEqual(fitPhoto({ width: 900, height: 1950 }, { width: 360, height: 260 }),
    { width: 120, height: 260 });
  assert.deepEqual(fitPhoto({ width: 1600, height: 800 }, { width: 360, height: 260 }),
    { width: 360, height: 180 });
});

test('the same region in the editor and thumbnail maps to the same image coordinates', () => {
  const photo = { width: 900, height: 1950 };
  const editor = fitPhoto(photo, { width: 360, height: 650 });
  const thumbnail = fitPhoto(photo, { width: 360, height: 260 });
  const drag = size => selectionFromDrag(
    { x: size.width / 2, y: size.height / 2 },
    { x: size.width / 4, y: size.height / 4 },
    size,
  );
  assert.deepEqual(drag(editor), drag(thumbnail));
  assert.deepEqual(drag(editor), { x: 0.25, y: 0.25, width: 0.25, height: 0.25 });
});

test('drags are clamped to the photo and taps leave the selection unchanged', () => {
  const size = { width: 180, height: 260 };
  assert.deepEqual(selectionFromDrag({ x: 250, y: -25 }, { x: -50, y: 330 }, size),
    { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(selectionFromDrag({ x: 40, y: 50 }, { x: 44, y: 52 }, size), null);
});

test('moving an existing crop keeps its size and stops at the image edges', () => {
  const size = { width: 400, height: 600 };
  const region = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const drag = startCropDrag({ x: 200, y: 300 }, size, region);
  assert.deepEqual(updateCropDrag(drag, { x: 500, y: 0 }, size),
    { x: 0.5, y: 0, width: 0.5, height: 0.5 });
});

test('dragging a crop handle resizes the frame around the opposite corner', () => {
  const size = { width: 400, height: 600 };
  const region = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const drag = startCropDrag({ x: 100, y: 150 }, size, region);
  assert.deepEqual(updateCropDrag(drag, { x: 200, y: 300 }, size),
    { x: 0.5, y: 0.5, width: 0.25, height: 0.25 });
});
