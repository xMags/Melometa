import { readdir, readFile } from 'node:fs/promises'

export const samplesFolder = new URL('../../../protocol/samples/', import.meta.url)
export const protocolText = new URL('../../../protocol/README.md', import.meta.url)

/** Every sample by its name, such as `search`. */
export async function loadSamples(): Promise<Map<string, unknown>> {
  const fileNames = await readdir(samplesFolder)
  return new Map(await Promise.all(fileNames.map(loadSample)))
}

async function loadSample(fileName: string): Promise<[string, unknown]> {
  const value: unknown = JSON.parse(await readFile(new URL(fileName, samplesFolder), 'utf8'))
  return [fileName.replace('.json', ''), value]
}
