const test = require("node:test");
const assert = require("node:assert");
const II = require("../../web/iteminfo.js");

test("descriptions lose game markup but keep line breaks", () => {
  assert.equal(II.clean('Fits <a href=showinfo:587>Rifter</a>.<br><br>Use &amp; enjoy<font color="#ff0">!</font>'), "Fits Rifter.\n\nUse & enjoy!");
});

test("attribute units", () => {
  assert.equal(II.fmtAttr(5000, 101), "5 s");
  assert.equal(II.fmtAttr(0.75, 108), "25 %");
  assert.equal(II.fmtAttr(1.1, 109), "10 %");
  assert.equal(II.fmtAttr(3, 117), "Large");
  assert.equal(II.fmtAttr(587, 116, { t587: "Rifter" }), "Rifter");
  assert.equal(II.fmtAttr(1, 137), "Yes");
});

test("sections and skills", () => {
  assert.equal(II.section("CPU usage"), "Fitting");
  assert.equal(II.section("Shield Capacity"), "Shield");
  assert.equal(II.section("Maximum Velocity"), "Propulsion");
  assert.deepEqual(II.skillsOf([{ attribute_id: 182, value: 3300 }, { attribute_id: 277, value: 4 }, { attribute_id: 183, value: 0 }]), [[3300, 4]]);
});
