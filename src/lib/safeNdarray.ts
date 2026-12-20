/**
 * A small stand-in for the `ndarray` package, which builds its classes from strings and so cannot run
 * under our content security policy. It covers what the background remover uses: a flat array with a shape.
 */
type Flat = Uint8Array | Uint8ClampedArray | Float32Array | number[];

class Grid {
  readonly stride: number[];
  readonly offset = 0;
  constructor(
    readonly data: Flat,
    readonly shape: number[],
  ) {
    this.stride = shape.map((_, i) => shape.slice(i + 1).reduce((a, b) => a * b, 1));
  }
  get size(): number {
    return this.shape.reduce((a, b) => a * b, 1);
  }
  get dimension(): number {
    return this.shape.length;
  }
  index(...at: number[]): number {
    let i = 0;
    for (let d = 0; d < at.length; d++) i += at[d]! * this.stride[d]!;
    return i;
  }
  get(...at: number[]): number {
    return this.data[this.index(...at)]!;
  }
  set(...args: number[]): number {
    const value = args.pop()!;
    return (this.data[this.index(...args)] = value);
  }
}
export default function ndarray(data: Flat, shape: number[] = [data.length]): Grid {
  return new Grid(data, shape);
}
