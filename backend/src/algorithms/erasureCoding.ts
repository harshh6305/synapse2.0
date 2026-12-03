/**
 * Genuine GF(2^8) Reed-Solomon Erasure Coding Implementation (primitive polynomial 0x11D).
 * Supports configurable (k data shards + m parity shards), e.g., RS(2+2) across 4 storage nodes,
 * enabling exact byte-for-byte reconstruction after losing up to m fragments.
 */

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)

;(function initGaloisTables() {
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]
  }
})()

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error('GF(2^8) division by zero')
  if (a === 0) return 0
  return GF_EXP[(GF_LOG[a] + 255 - GF_LOG[b]) % 255]
}

function buildEncodingMatrix(k: number, m: number): number[][] {
  const total = k + m
  const matrix: number[][] = []
  for (let r = 0; r < k; r++) {
    const row = new Array<number>(k).fill(0)
    row[r] = 1
    matrix.push(row)
  }
  // Cauchy-like parity rows: 1 / (x_i ^ y_j) guarantees every k x k submatrix is invertible
  for (let r = k; r < total; r++) {
    const row = new Array<number>(k)
    for (let c = 0; c < k; c++) {
      row[c] = gfDiv(1, r ^ c)
    }
    matrix.push(row)
  }
  return matrix
}

function invertMatrix(mat: number[][]): number[][] {
  const n = mat.length
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ])

  for (let col = 0; col < n; col++) {
    let pivotRow = col
    while (pivotRow < n && aug[pivotRow][col] === 0) pivotRow++
    if (pivotRow === n) throw new Error('Singular matrix in Reed-Solomon decode')
    if (pivotRow !== col) {
      ;[aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]]
    }

    const pivotVal = aug[col][col]
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] = gfDiv(aug[col][j], pivotVal)
    }

    for (let r = 0; r < n; r++) {
      if (r === col || aug[r][col] === 0) continue
      const factor = aug[r][col]
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] ^= gfMul(factor, aug[col][j])
      }
    }
  }

  return aug.map((row) => row.slice(n))
}

export function encodeReedSolomon(
  data: Buffer,
  dataShards = 2,
  parityShards = 2
): { shards: Buffer[]; originalLength: number; shardSize: number } {
  const shardSize = Math.ceil(data.length / dataShards)
  const padded = Buffer.alloc(shardSize * dataShards)
  data.copy(padded)

  const shards: Buffer[] = []
  for (let i = 0; i < dataShards; i++) {
    shards.push(Buffer.from(padded.subarray(i * shardSize, (i + 1) * shardSize)))
  }

  const matrix = buildEncodingMatrix(dataShards, parityShards)
  for (let p = 0; p < parityShards; p++) {
    const row = matrix[dataShards + p]
    const parityBuf = Buffer.alloc(shardSize)
    for (let byteIdx = 0; byteIdx < shardSize; byteIdx++) {
      let acc = 0
      for (let d = 0; d < dataShards; d++) {
        acc ^= gfMul(row[d], shards[d][byteIdx])
      }
      parityBuf[byteIdx] = acc
    }
    shards.push(parityBuf)
  }

  return { shards, originalLength: data.length, shardSize }
}

export function decodeReedSolomon(
  availableShards: (Buffer | null)[],
  originalLength: number,
  dataShards = 2,
  parityShards = 2
): Buffer {
  const presentIndices: number[] = []
  for (let i = 0; i < dataShards + parityShards && presentIndices.length < dataShards; i++) {
    if (availableShards[i]) presentIndices.push(i)
  }
  if (presentIndices.length < dataShards) {
    throw new Error(`Insufficient shards for RS(${dataShards}+${parityShards}): need ${dataShards}, got ${presentIndices.length}`)
  }

  const shardSize = availableShards[presentIndices[0]]!.length
  const encMatrix = buildEncodingMatrix(dataShards, parityShards)
  const subMatrix = presentIndices.map((idx) => encMatrix[idx])
  const inv = invertMatrix(subMatrix)

  const recoveredData = Buffer.alloc(shardSize * dataShards)
  for (let d = 0; d < dataShards; d++) {
    const outShard = Buffer.alloc(shardSize)
    for (let byteIdx = 0; byteIdx < shardSize; byteIdx++) {
      let acc = 0
      for (let j = 0; j < dataShards; j++) {
        const shardBuf = availableShards[presentIndices[j]]!
        acc ^= gfMul(inv[d][j], shardBuf[byteIdx])
      }
      outShard[byteIdx] = acc
    }
    outShard.copy(recoveredData, d * shardSize)
  }

  return recoveredData.subarray(0, originalLength)
}
