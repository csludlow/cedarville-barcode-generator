"use strict";

const EAN_PATTERNS = {
  L: ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"],
  G: ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"],
  R: ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"],
};

const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const OUTPUT_WIDTH = 600;
const OUTPUT_HEIGHT = 375;
const DPI = 300;

const form = document.querySelector("#barcode-form");
const input = document.querySelector("#isbn");
const message = document.querySelector("#isbn-message");
const canvas = document.querySelector("#barcode-canvas");
const emptyState = document.querySelector("#empty-state");
const downloadButton = document.querySelector("#download-button");
const fileName = document.querySelector("#file-name");
let currentIsbn = "";

function cleanIsbn(value) {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

function checksum13(firstTwelve) {
  const sum = [...firstTwelve].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}

function checksum10(firstNine) {
  const sum = [...firstNine].reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const remainder = (11 - (sum % 11)) % 11;
  return remainder === 10 ? "X" : String(remainder);
}

function normalizeIsbn(value) {
  const cleaned = cleanIsbn(value);

  if (/^\d{13}$/.test(cleaned)) {
    if (checksum13(cleaned.slice(0, 12)) !== cleaned.at(-1)) {
      throw new Error("That 13-digit EAN check digit is not valid. Check the number and try again.");
    }
    return cleaned;
  }

  if (/^\d{9}[\dX]$/.test(cleaned)) {
    if (checksum10(cleaned.slice(0, 9)) !== cleaned.at(-1)) {
      throw new Error("That ISBN-10 check digit is not valid. Check the number and try again.");
    }
    const firstTwelve = `978${cleaned.slice(0, 9)}`;
    return firstTwelve + checksum13(firstTwelve);
  }

  throw new Error("Enter a valid 13-digit EAN or 10-digit ISBN.");
}

function encodeEan13(isbn) {
  const first = Number(isbn[0]);
  let bits = "101";
  for (let index = 1; index <= 6; index += 1) {
    const family = PARITY[first][index - 1];
    bits += EAN_PATTERNS[family][Number(isbn[index])];
  }
  bits += "01010";
  for (let index = 7; index <= 12; index += 1) bits += EAN_PATTERNS.R[Number(isbn[index])];
  return bits + "101";
}

function drawBarcode(isbn) {
  const context = canvas.getContext("2d");
  const bits = encodeEan13(isbn);
  const moduleWidth = 5;
  const symbolWidth = bits.length * moduleWidth;
  const leftQuiet = 62;
  const top = 45;
  const normalHeight = 230;
  const guardHeight = 252;

  context.imageSmoothingEnabled = false;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  context.fillStyle = "#000000";

  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.font = "bold 18px Arial, sans-serif";
  context.fillText("Cedarville University Campus Store", OUTPUT_WIDTH / 2, 27);

  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] !== "1") continue;
    const isGuard = index < 3 || (index >= 45 && index < 50) || index >= 92;
    context.fillRect(leftQuiet + index * moduleWidth, top, moduleWidth, isGuard ? guardHeight : normalHeight);
  }

  context.font = "30px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(isbn[0], 28, 322);
  context.textAlign = "center";
  context.fillText(isbn.slice(1, 7), leftQuiet + 24 * moduleWidth, 322);
  context.fillText(isbn.slice(7), leftQuiet + 71 * moduleWidth, 322);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function addPngResolution(pngBytes, dpi) {
  const pixelsPerMeter = Math.round(dpi / 0.0254);
  const chunkData = new Uint8Array(9);
  const dataView = new DataView(chunkData.buffer);
  dataView.setUint32(0, pixelsPerMeter);
  dataView.setUint32(4, pixelsPerMeter);
  chunkData[8] = 1;

  const type = new TextEncoder().encode("pHYs");
  const crcInput = new Uint8Array(type.length + chunkData.length);
  crcInput.set(type);
  crcInput.set(chunkData, type.length);

  const chunk = new Uint8Array(4 + 4 + chunkData.length + 4);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, chunkData.length);
  chunk.set(type, 4);
  chunk.set(chunkData, 8);
  chunkView.setUint32(8 + chunkData.length, crc32(crcInput));

  // Browsers may write their own 96-DPI pHYs chunk. Remove it before adding
  // the print resolution so image editors see one unambiguous 300-DPI value.
  const signatureAndHeader = pngBytes.slice(0, 33);
  const retainedChunks = [];
  let offset = 33;
  while (offset < pngBytes.length) {
    const view = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset);
    const length = view.getUint32(0);
    const end = offset + 12 + length;
    const typeName = new TextDecoder().decode(pngBytes.slice(offset + 4, offset + 8));
    if (typeName !== "pHYs") retainedChunks.push(pngBytes.slice(offset, end));
    offset = end;
  }

  const totalLength = signatureAndHeader.length + chunk.length + retainedChunks.reduce((sum, bytes) => sum + bytes.length, 0);
  const output = new Uint8Array(totalLength);
  output.set(signatureAndHeader);
  output.set(chunk, signatureAndHeader.length);
  let writeAt = signatureAndHeader.length + chunk.length;
  for (const retained of retainedChunks) {
    output.set(retained, writeAt);
    writeAt += retained.length;
  }
  return output;
}

async function downloadPng() {
  const dataUrl = canvas.toDataURL("image/png");
  const rawBytes = new Uint8Array(await (await fetch(dataUrl)).arrayBuffer());
  const pngBytes = addPngResolution(rawBytes, DPI);
  const url = URL.createObjectURL(new Blob([pngBytes], { type: "image/png" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `Barcode_${currentIsbn}_2in_300dpi.png`;
  link.click();
  URL.revokeObjectURL(url);
}

function generate(value) {
  try {
    currentIsbn = normalizeIsbn(value);
    drawBarcode(currentIsbn);
    input.value = currentIsbn;
    input.setAttribute("aria-invalid", "false");
    message.textContent = cleanIsbn(value).length === 10 ? `Converted to ISBN-13: ${currentIsbn}` : "Barcode ready to download.";
    message.className = "message success";
    canvas.style.display = "block";
    emptyState.hidden = true;
    downloadButton.disabled = false;
    fileName.textContent = `Barcode_${currentIsbn}_2in_300dpi.png`;
  } catch (error) {
    currentIsbn = "";
    input.setAttribute("aria-invalid", "true");
    message.textContent = error.message;
    message.className = "message";
    canvas.style.display = "none";
    emptyState.hidden = false;
    downloadButton.disabled = true;
    fileName.textContent = "barcode.png";
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  generate(input.value);
});

input.addEventListener("input", () => {
  input.removeAttribute("aria-invalid");
  message.textContent = "";
});

downloadButton.addEventListener("click", downloadPng);

window.ISBNBarcode = { normalizeIsbn, encodeEan13, checksum13, checksum10 };
