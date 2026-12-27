/**
 * zip을 통째로 메모리에 올리지 않고 읽는다(#135). 쓰는 곳: health-export.ts.
 * 파일 끝의 목록(central directory)에서 항목 위치를 찾고, 필요한 항목만 잘라 브라우저의 DecompressionStream으로 푼다.
 * 주의: zip64(4GB 이상)와 암호가 걸린 zip은 읽지 않는다.
 */

export interface ZipEntry {
  name: string;
  /** 압축을 푼 크기(바이트) */
  size: number;
  /** 압축을 푼 내용을 조각으로 내보낸다 */
  chunks(): AsyncGenerator<Uint8Array>;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const ZIP64 = 0xffffffff;

export class ExportError extends Error {}

const broken = () => new ExportError('zip 파일이 아니거나 손상됐어요. 건강 앱에서 내보낸 export.zip을 골라 주세요');

const view = async (blob: Blob, start: number, end: number): Promise<DataView> => new DataView(await blob.slice(start, end).arrayBuffer());

async function* read(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } catch {
    throw broken();
  }
}

/** zip 안의 파일 목록을 읽는다. zip이 아니면 ExportError. */
export async function readZip(blob: Blob): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, blob.size - 65_557); // EOCD 22바이트 + 주석 최대 65535바이트
  const tail = await view(blob, tailStart, blob.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== EOCD) at--;
  if (at < 0) throw broken();
  const count = tail.getUint16(at + 10, true);
  const dirSize = tail.getUint32(at + 12, true);
  const dirStart = tail.getUint32(at + 16, true);
  if (dirStart === ZIP64 || dirStart + dirSize > blob.size) throw broken();

  const dir = await view(blob, dirStart, dirStart + dirSize);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== CENTRAL) throw broken();
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const size = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const skip = dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    const offset = dir.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    p += 46 + nameLen + skip;
    entries.push({
      name,
      size,
      async *chunks() {
        const head = await view(blob, offset, offset + 30);
        if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw broken();
        const start = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const body = blob.slice(start, start + packed);
        if (method === 0) yield* read(body.stream());
        else if (method === 8) yield* read(body.stream().pipeThrough(new DecompressionStream('deflate-raw')));
        else throw broken();
      },
    });
  }
  return entries;
}
