export type BeaconStatus = 'online' | 'offline' | 'sos'

export type Beacon = {
  id: string
  short: string
  name: string
  serial: string
  kind: string
  status: BeaconStatus
  battery: number
  voltage: string
  signal: string
  snr: string
  location: string
  coordinates: string
  lastSeen: string
  hardware: string
  role: string
  tone: 'mint' | 'cyan' | 'amber'
}

export const beacons: Beacon[] = [
  {
    id: 'base', short: 'BASE', name: 'Nodo Madre', serial: '1520aee97', kind: 'Estación institucional',
    status: 'online', battery: 100, voltage: '4,26 V', signal: 'Óptimo', snr: '+6,5 dB',
    location: 'Puesto de Mando C2', coordinates: '-35.42477, -71.62638', lastSeen: 'hace 24 s',
    hardware: 'RAK4631 · SX1262', role: 'Coordinación y retransmisión', tone: 'cyan',
  },
  {
    id: 'na', short: 'NA', name: 'Nodo Alfa', serial: '149a8096e', kind: 'Beacon operativo',
    status: 'online', battery: 78, voltage: '3,98 V', signal: 'Estable', snr: '+5,8 dB',
    location: 'Punto de control norte', coordinates: '-35.42090, -71.62080', lastSeen: 'hace 36 s',
    hardware: 'RAK4631 · LoRa 915 MHz', role: 'Unidad móvil de terreno', tone: 'mint',
  },
  {
    id: 'nb', short: 'NB', name: 'Nodo Bravo', serial: '188b0cd4d', kind: 'Repetidor territorial',
    status: 'online', battery: 65, voltage: '3,85 V', signal: 'Estable', snr: '+4,9 dB',
    location: 'Cota alta · Sector sur', coordinates: '-35.42920, -71.63240', lastSeen: 'hace 52 s',
    hardware: 'RAK4631 · SX1262', role: 'Extensión de malla y enlace', tone: 'mint',
  },
  {
    id: 'nc', short: 'NC', name: 'Nodo Charlie', serial: '17f75eee9', kind: 'Beacon operativo',
    status: 'online', battery: 42, voltage: '3,71 V', signal: 'Regular', snr: '+3,7 dB',
    location: 'Perímetro occidental', coordinates: '-35.41820, -71.63850', lastSeen: 'hace 1 min',
    hardware: 'RAK4631 · LoRa 915 MHz', role: 'Unidad móvil de terreno', tone: 'amber',
  },
]

export type ChatMessage = {
  id: number
  sender: string
  time: string
  text: string
  own?: boolean
  priority?: boolean
}

export const initialMessages: ChatMessage[] = [
  { id: 1, sender: 'Nodo Bravo · Broadcast', time: '11:46:12', text: 'Equipo Bravo en punto de control sur. Batería al 65 %; visibilidad despejada.' },
  { id: 2, sender: 'Nodo Charlie · Broadcast', time: '11:46:12', text: 'Repetidor C operativo en cota alta. Retransmitiendo malla sin pérdida de paquetes.' },
  { id: 3, sender: 'Puesto de Mando · Nodo Alfa', time: '11:46:12', text: 'SITREP — Confirmar coordenadas exactas y nivel de batería de unidad.', own: true },
  { id: 4, sender: 'Nodo Alfa · Base', time: '11:46:12', text: 'Recibido Base. Posición -35.42090, -71.62080; batería 78 % (3,98 V).' },
]
