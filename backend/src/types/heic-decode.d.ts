// Décodeur HEIC/HEIF (photos d'iPhone) en WebAssembly : la version de sharp utilisée ne lit pas le HEVC.
declare module 'heic-decode' {
  type Decoded = { width: number; height: number; data: Uint8ClampedArray };
  function decode(opts: { buffer: ArrayBufferLike | Uint8Array }): Promise<Decoded>;
  export default decode;
}
