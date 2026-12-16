function drawCheckInQr(canvas, url) {
  // QR Version 5-L, byte mode, mask 0. The Python helper uses the same format.
  const payload = new TextEncoder().encode(url);
  if (payload.length > 106) throw new Error('The check-in link is too long for a QR code.');
  const multiply = (left, right) => {
    let value = 0;
    while (right) {
      if (right & 1) value ^= left;
      right >>= 1;
      left <<= 1;
      if (left & 256) left ^= 0x11d;
    }
    return value;
  };
  const byteBits = (value) => value.toString(2).padStart(8, '0');
  const bits = `0100${byteBits(payload.length)}${Array.from(payload, byteBits).join('')}0000`;
  const codewords = bits.match(/.{8}/g).map((byte) => parseInt(byte, 2));
  const padStart = codewords.length;
  for (let i = padStart; i < 108; i++) codewords.push((i - padStart) % 2 ? 0x11 : 0xec);

  const divisor = Array(26).fill(0);
  divisor[25] = 1;
  let root = 1;
  for (let i = 0; i < divisor.length; i++) {
    for (let j = 0; j < divisor.length; j++) {
      divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] || 0);
    }
    root = multiply(root, 2);
  }
  const remainder = Array(divisor.length).fill(0);
  for (const byte of codewords) {
    const factor = byte ^ remainder.shift();
    remainder.push(0);
    divisor.forEach((coefficient, index) => { remainder[index] ^= multiply(coefficient, factor); });
  }
  const data = [...codewords, ...remainder].map(byteBits).join('') + '0000000';
  const size = 37;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const place = (x, y, value) => {
    if (x >= 0 && x < size && y >= 0 && y < size) grid[y][x] = Boolean(value);
  };
  for (let i = 0; i < size; i++) {
    place(6, i, i % 2 === 0);
    place(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        place(x + dx, y + dy, distance !== 2 && distance !== 4);
      }
    }
  }
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      place(30 + dx, 30 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const formatBit = (index) => 0x77c4 >> index & 1;
  for (let i = 0; i < 6; i++) place(8, i, formatBit(i));
  place(8, 7, formatBit(6));
  place(8, 8, formatBit(7));
  place(7, 8, formatBit(8));
  for (let i = 9; i < 15; i++) place(14 - i, 8, formatBit(i));
  for (let i = 0; i < 8; i++) place(size - 1 - i, 8, formatBit(i));
  for (let i = 8; i < 15; i++) place(8, size - 15 + i, formatBit(i));
  place(8, size - 8, true);

  let index = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    const upward = ((right + 1) & 2) === 0;
    for (let row = 0; row < size; row++) {
      const y = upward ? size - 1 - row : row;
      for (let x = right; x >= right - 1; x--) {
        if (grid[y][x] === null) place(x, y, (data[index++] === '1') !== ((x + y) % 2 === 0));
      }
    }
  }
  const scale = 6;
  canvas.width = canvas.height = (size + 8) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  grid.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) context.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }));
}
