/**
 * Nodata handling for grayscale RGBA weather tiles.
 *
 * The server encodes nodata as gray 0 with alpha 0. Gray 0 is also a real
 * value (the bottom of the scale), so the alpha channel is the only thing that
 * says "missing". Interpolating gray and alpha independently mixes the nodata
 * gray into real values at coverage edges (a falsely cold rim on TMP); every
 * resampler must weight by validity instead.
 */

/**
 * Minimum share of the interpolation footprint that must be valid for an
 * output pixel to be valid. 0.5 keeps the coverage edge where the nearest
 * source pixel puts it (it neither grows nor shrinks).
 */
export const MIN_VALID_COVERAGE = 0.5;

/** True when the RGBA pixel starting at `idx` is nodata (alpha 0). */
export function isNodataPixel(data: ArrayLike<number>, idx: number): boolean {
  return data[idx + 3] === 0;
}

/**
 * Validity-weighted (premultiplied-alpha) bilinear interpolation of one RGBA
 * pixel.
 *
 * Each of the four source pixels contributes with weight
 * `bilinear weight x alpha`, so nodata pixels contribute nothing to the value.
 * The result is written to `dst` at `dstIdx` with alpha 255 when at least
 * MIN_VALID_COVERAGE of the footprint is valid; otherwise `dst` is left
 * untouched (the caller's buffer keeps whatever it had there - nodata for a
 * fresh buffer) and false is returned.
 *
 * @param src   source RGBA data
 * @param i00   index of the top-left source pixel (already multiplied by 4)
 * @param i01   index of the top-right source pixel
 * @param i10   index of the bottom-left source pixel
 * @param i11   index of the bottom-right source pixel
 * @param xFrac horizontal position between left and right, 0..1
 * @param yFrac vertical position between top and bottom, 0..1
 * @returns true when a valid pixel was written
 */
export function blendValidBilinear(
  src: ArrayLike<number>,
  i00: number,
  i01: number,
  i10: number,
  i11: number,
  xFrac: number,
  yFrac: number,
  dst: Uint8ClampedArray,
  dstIdx: number
): boolean {
  const w00 = (1 - xFrac) * (1 - yFrac) * (src[i00 + 3] / 255);
  const w01 = xFrac * (1 - yFrac) * (src[i01 + 3] / 255);
  const w10 = (1 - xFrac) * yFrac * (src[i10 + 3] / 255);
  const w11 = xFrac * yFrac * (src[i11 + 3] / 255);

  const coverage = w00 + w01 + w10 + w11;
  if (!(coverage >= MIN_VALID_COVERAGE)) {
    return false;
  }

  for (let c = 0; c < 3; c++) {
    const v =
      (src[i00 + c] * w00 + src[i01 + c] * w01 + src[i10 + c] * w10 + src[i11 + c] * w11) / coverage;
    dst[dstIdx + c] = Math.round(v);
  }
  dst[dstIdx + 3] = 255;
  return true;
}

/**
 * Make every pixel that is nodata in `source` fully transparent in `colored`
 * (in place), so a colormap does not paint missing data with the colour of the
 * scale minimum. Both arrays are RGBA of the same size.
 */
export function maskNodata(colored: Uint8ClampedArray, source: ArrayLike<number>): Uint8ClampedArray {
  const n = Math.min(colored.length, source.length);
  for (let i = 0; i < n; i += 4) {
    if (source[i + 3] === 0) {
      colored[i + 3] = 0;
    }
  }
  return colored;
}
