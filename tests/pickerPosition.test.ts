import { it } from 'node:test';
import assert from 'node:assert/strict';
import { pickerPosition } from '../src/ui/pickerPosition.ts';

const viewport = { left: 0, top: 0, right: 1920, bottom: 1080 };

void it('places a picker just below the control even in a wide desktop window', () => {
 assert.deepEqual(pickerPosition({ left: 380, top: 200, right: 424, bottom: 244 }, viewport, 348, 365), { x: 380, y: 250 });
});

void it('flips above and clamps at the right edge', () => {
 assert.deepEqual(pickerPosition({ left: 1830, top: 900, right: 1874, bottom: 944 }, viewport, 348, 365), { x: 1564, y: 529 });
});

void it('clamps inside an offset viewport when neither side fits', () => {
 const offset = { left: 50, top: 60, right: 450, bottom: 460 };
 assert.deepEqual(pickerPosition({ left: 45, top: 235, right: 89, bottom: 279 }, offset, 348, 365), { x: 8, y: 27 });
});
