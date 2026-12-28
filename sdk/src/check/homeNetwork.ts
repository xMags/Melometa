import { BlockList, isIP } from 'node:net'

const homeAddresses = new BlockList()
homeAddresses.addSubnet('127.0.0.0', 8)
homeAddresses.addSubnet('10.0.0.0', 8)
homeAddresses.addSubnet('172.16.0.0', 12)
homeAddresses.addSubnet('192.168.0.0', 16)
homeAddresses.addSubnet('169.254.0.0', 16)
homeAddresses.addSubnet('100.64.0.0', 10)
homeAddresses.addAddress('::1', 'ipv6')
homeAddresses.addSubnet('fc00::', 7, 'ipv6')
homeAddresses.addSubnet('fe80::', 10, 'ipv6')

// Names that only a home or company network gives out.
const HOME_ENDINGS = ['.local', '.lan', '.home.arpa', '.internal']

/** Whether a host is this PC or in the home network, where the app accepts plain http. */
export function isInHomeNetwork(hostName: string): boolean {
  const host = hostName.replace(/^\[|\]$/g, '').toLowerCase()

  const version = isIP(host)
  if (version !== 0) return homeAddresses.check(host, version === 6 ? 'ipv6' : 'ipv4')

  const isSingleName = !host.includes('.')
  return isSingleName || HOME_ENDINGS.some((ending) => host.endsWith(ending))
}
