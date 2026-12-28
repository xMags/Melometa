const MP3_FRAME_HEADER = [0xff, 0xfb, 0x90, 0x00]
const MP3_FRAME_SIZE = 417
const AAC_FRAME_HEADER = [0xff, 0xf1, 0x50, 0x80, 0x0d, 0x1f, 0xfc]
const AAC_FRAME_SIZE = 104

/** Silent MP3 frames. Each has its number inside, so that a wrong range shows. */
export function makeMp3(frameCount: number): Buffer {
  return Buffer.concat(
    Array.from({ length: frameCount }, (_, index) => {
      const frame = Buffer.alloc(MP3_FRAME_SIZE, index % 200)
      frame.set(MP3_FRAME_HEADER)
      return frame
    }),
  )
}

export function makeAac(frameCount: number): Buffer {
  const frame = Buffer.alloc(AAC_FRAME_SIZE)
  frame.set(AAC_FRAME_HEADER)
  return Buffer.concat(Array.from({ length: frameCount }, () => frame))
}

export function makeWav(sampleBytes: number): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'latin1')
  header.writeUInt32LE(36 + sampleBytes, 4)
  header.write('WAVEfmt ', 8, 'latin1')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(8000, 24)
  header.writeUInt32LE(16000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'latin1')
  header.writeUInt32LE(sampleBytes, 40)
  return Buffer.concat([header, Buffer.alloc(sampleBytes)])
}

export function makeMp4(): Buffer {
  const movie = makeBox('moov', makeBox('mvhd', Buffer.alloc(100)))
  return Buffer.concat([makeFileType(), movie, makeBox('mdat', Buffer.alloc(4000, 7))])
}

export function makeFragmentedMp4(): Buffer {
  const movie = makeBox('moov', makeBox('mvhd', Buffer.alloc(100)), makeBox('mvex', Buffer.alloc(32)))
  const fragment = makeBox('moof', Buffer.alloc(60))
  return Buffer.concat([makeFileType(), movie, fragment, makeBox('mdat', Buffer.alloc(4000, 7))])
}

export function makeBox(type: string, ...contents: Buffer[]): Buffer {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + contents.reduce((size, content) => size + content.length, 0))
  header.write(type, 4, 'latin1')
  return Buffer.concat([header, ...contents])
}

function makeFileType(): Buffer {
  return makeBox('ftyp', Buffer.from('M4A \0\0\0\0M4A isom', 'latin1'))
}
