import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectSound, isFragmentedMp4 } from '../../src/check/soundFormat.ts'
import { makeAac, makeBox, makeFragmentedMp4, makeMp3, makeMp4, makeWav } from './sounds.ts'

test('the kinds of sound are told apart by their first bytes', () => {
  assert.equal(detectSound(makeMp3(3)), 'MP3')
  assert.equal(detectSound(Buffer.from('ID3\x04rest', 'latin1')), 'MP3')
  assert.equal(detectSound(makeAac(3)), 'AAC')
  assert.equal(detectSound(makeMp4()), 'MP4')
  assert.equal(detectSound(makeWav(10)), 'WAV')
  assert.equal(detectSound(Buffer.from('fLaCrest', 'latin1')), 'FLAC')
  assert.equal(detectSound(Buffer.from('OggSrest', 'latin1')), 'Ogg')
  assert.equal(detectSound(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0])), 'WebM')
})

test('live radio is recognised from the middle of a frame', () => {
  assert.equal(detectSound(makeMp3(4).subarray(100)), 'MP3')
  assert.equal(detectSound(makeAac(4).subarray(30)), 'AAC')
})

test('other bytes are no sound', () => {
  assert.equal(detectSound(Buffer.from('<!doctype html><title>Oops</title>')), undefined)
  assert.equal(detectSound(Buffer.alloc(1000, 0xff)), undefined)
  assert.equal(detectSound(Buffer.alloc(0)), undefined)
})

test('a fragmented MP4 is recognised by either of its signs', () => {
  assert.equal(isFragmentedMp4(makeMp4()), false)
  assert.equal(isFragmentedMp4(makeFragmentedMp4()), true)
  assert.equal(isFragmentedMp4(makeBox('moov', makeBox('mvex'))), true)
  assert.equal(isFragmentedMp4(makeBox('moof')), true)
})
