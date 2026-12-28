import { readFile } from 'node:fs/promises'
import { serve } from 'last-music-addon'

const stations = JSON.parse(await readFile(new URL('./stations.json', import.meta.url), 'utf8'))

serve({
  name: 'Kitchen radio',
  logo: new URL('./logo.svg', import.meta.url),

  stations: ({ country, q }) => findStations({ country, q }).map(withoutAddress),

  stream: ({ id }) => {
    const station = stations.find((candidate) => candidate.id === id)
    return station && { url: station.url }
  },
})

function findStations({ country, q }) {
  // A name is looked for everywhere, whatever the listener's country is.
  if (q) return stations.filter(({ name }) => name.toLowerCase().includes(q.toLowerCase()))
  if (country) return stations.filter((station) => station.country === country.toUpperCase())

  return stations
}

function withoutAddress({ url, ...station }) {
  return station
}
