// データ一式のハッシュ

/** オブジェクトのキーを並べ替えて直列化する。書いた順番の違いで結果を変えないため。 */
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, child]) => child !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
};

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

/**
 * FNV-1a(64ビット)の16進16桁。
 * ブラウザと Node.js の両方で、同期の関数として使えるようにするため、標準の暗号の API を使わない。
 */
export const hashData = (data: unknown): string => {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(canonicalJson(data))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * FNV_PRIME);
  }
  return hash.toString(16).padStart(16, '0');
};
