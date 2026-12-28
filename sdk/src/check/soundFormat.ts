export type SoundFormat = 'MP3' | 'AAC' | 'MP4' | 'FLAC' | 'Ogg' | 'WebM' | 'WAV'

interface Box {
  type: string
  start: number
  end: number
}

const signatures: [SoundFormat, number, string][] = [
  ['MP4', 4, 'ftyp'],
  ['FLAC', 0, 'fLaC'],
  ['Ogg', 0, 'OggS'],
  ['WebM', 0, '\x1a\x45\xdf\xa3'],
  ['WAV', 8, 'WAVE'],
  ['MP3', 0, 'ID3'],
]

const MP3_BITRATES_VERSION_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const MP3_BITRATES_VERSION_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const MP3_SAMPLE_RATES = [44100, 48000, 32000]
const BOX_HEADER_SIZE = 8
const LONG_BOX_HEADER_SIZE = 16

/** Tells from the first bytes what kind of sound it is, whatever the addon calls it. */
export function detectSound(bytes: Uint8Array): SoundFormat | undefined {
  const data = Buffer.from(bytes)
  const signature = signatures.find(([, offset, text]) => readText(data, offset, text.length) === text)
  return signature?.[0] ?? detectFrames(data)
}

/** Windows ends an MP4 as soon as it starts when it is fragmented: cut into parts with an index each. */
export function isFragmentedMp4(bytes: Uint8Array): boolean {
  const data = Buffer.from(bytes)

  return listBoxes(data, 0, data.length).some(({ type, start, end }) => {
    if (type === 'moof') return true
    return type === 'moov' && listBoxes(data, start, end).some((child) => child.type === 'mvex')
  })
}

/** Looks for two frames in a row, because live radio may start in the middle of one. */
function detectFrames(data: Buffer): SoundFormat | undefined {
  for (let offset = 0; offset < data.length - 1; offset += 1) {
    if (data[offset] !== 0xff) continue

    const mp3Length = readMp3FrameLength(data, offset)
    if (mp3Length && readMp3FrameLength(data, offset + mp3Length)) return 'MP3'

    const aacLength = readAacFrameLength(data, offset)
    if (aacLength && readAacFrameLength(data, offset + aacLength)) return 'AAC'
  }

  return undefined
}

function readMp3FrameLength(data: Buffer, offset: number): number | undefined {
  if (offset + 4 > data.length) return undefined

  const header = data.readUInt32BE(offset)
  const version = (header >>> 19) & 0b11
  const layer = (header >>> 17) & 0b11
  const hasSync = header >>> 21 === 0b111_1111_1111
  if (!hasSync || version === 0b01 || layer !== 0b01) return undefined

  const isVersion1 = version === 0b11
  const bitrate = (isVersion1 ? MP3_BITRATES_VERSION_1 : MP3_BITRATES_VERSION_2)[(header >>> 12) & 0b1111]
  const baseRate = MP3_SAMPLE_RATES[(header >>> 10) & 0b11]
  if (!bitrate || !baseRate) return undefined

  const slowdown = isVersion1 ? 1 : version === 0b10 ? 2 : 4
  const padding = (header >>> 9) & 1
  return Math.floor(((isVersion1 ? 144 : 72) * bitrate * 1000 * slowdown) / baseRate) + padding
}

function readAacFrameLength(data: Buffer, offset: number): number | undefined {
  if (offset + 7 > data.length) return undefined

  const hasSync = (data.readUInt16BE(offset) & 0xfff6) === 0xfff0
  const length = (data.readUInt32BE(offset + 2) >>> 5) & 0x1fff
  return hasSync && length > 7 ? length : undefined
}

function listBoxes(data: Buffer, from: number, to: number): Box[] {
  const boxes: Box[] = []
  let offset = from

  while (offset + BOX_HEADER_SIZE <= Math.min(to, data.length)) {
    const shortSize = data.readUInt32BE(offset)
    const isLong = shortSize === 1 && offset + LONG_BOX_HEADER_SIZE <= data.length
    const headerSize = isLong ? LONG_BOX_HEADER_SIZE : BOX_HEADER_SIZE
    const size = isLong ? Number(data.readBigUInt64BE(offset + BOX_HEADER_SIZE)) : shortSize

    // Size 0 means "up to the end of the file".
    const end = size === 0 ? to : offset + size
    boxes.push({ type: readText(data, offset + 4, 4), start: offset + headerSize, end })

    if (end < offset + headerSize) break
    offset = end
  }

  return boxes
}

function readText(data: Buffer, offset: number, length: number): string {
  return data.toString('latin1', offset, offset + length)
}
