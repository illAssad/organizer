const fs = require('fs');
const { createCanvas } = require('canvas');

// Create a simple icon
const canvas = createCanvas(256, 256);
const ctx = canvas.getContext('2d');

// Background
ctx.fillStyle = '#1890ff';
ctx.fillRect(0, 0, 256, 256);

// Checkmark
ctx.strokeStyle = '#ffffff';
ctx.lineWidth = 20;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
ctx.beginPath();
ctx.moveTo(60, 130);
ctx.lineTo(110, 180);
ctx.lineTo(200, 80);
ctx.stroke();

// Save
const buffer = canvas.toBuffer('image/png');
fs.writeFileSync('icon.png', buffer);
console.log('Icon created!');
